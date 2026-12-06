"""
Threads 상위 성과 글 -> 인스타 캐러셀(복셀 캐릭터) 자동 제작/게시.

  python -m pipeline.carousel_runner --dry-run --no-render          # 후보/대본/캡션만 확인
  python -m pipeline.carousel_runner --dry-run                      # + 슬라이드 렌더(게시 안 함)
  python -m pipeline.carousel_runner --publish [--force]            # 실제 게시
  python -m pipeline.carousel_runner --source-file data/sample_threads_post.json --dry-run --no-render

중복 방지: data/carousel_log.json (Threads post id / 날짜 / IG media id).
GitHub Actions 러너는 휘발성이라 workflow 에서 actions/cache 로 이 파일을 복원/저장하고,
추가로 인스타 최근 캡션(fetch_account_media)에 같은 소스 글 핵심 문구가 있으면 건너뜁니다.
"""
import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests
from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
load_dotenv()

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

from pydantic import BaseModel, Field  # noqa: E402

from pipeline.cta import classify_service  # noqa: E402
from pipeline.text_utils import sanitize_title  # noqa: E402

MOTION_ROOT = PROJECT_ROOT / "motion_reels"
LOG_PATH = PROJECT_ROOT / "data" / "carousel_log.json"
KST = datetime.timezone(datetime.timedelta(hours=9))

MIN_VIEWS = int(os.getenv("CAROUSEL_MIN_VIEWS", "300"))
MIN_MAIN_CHARS = 60
COMPOSITION = "VoxelCarouselSlide"

# 서비스 key -> 인스타에 쓰는 한글 서비스명 (URL/가격 금지)
SERVICE_NAMES = {
    "crush": "짝사랑 사주", "couple": "연인 궁합", "marriage": "결혼 궁합", "married": "부부 궁합",
    "reunion": "재회 사주", "mate": "말랑 사주 메이트", "wealth": "재물 사주", "business": "창업 사주",
    "job": "취업 사주", "jobchange": "이직 사주", "jamidusu": "자미두수", "tarot": "타로",
    "today": "오늘의 운세", "trip": "여행 궁합", "premium": "3년 사주 리포트", "saju": "무료 만세력 사주",
    "consult": "1:1 사주 상담",
}
PAIR_SERVICES = {"crush", "couple", "marriage", "married", "reunion", "mate"}
BACKDROP_BY_SERVICE = {
    "crush": "cafe", "couple": "sunset", "marriage": "garden", "married": "garden", "reunion": "sunset",
    "mate": "mint", "wealth": "office", "business": "office", "job": "office", "jobchange": "office",
    "jamidusu": "ocean", "tarot": "ocean", "today": "mint", "trip": "ocean", "premium": "sunset",
    "saju": "garden", "consult": "cafe",
}
ELEM_PALETTE = {"목": "wood", "화": "fire", "토": "earth", "금": "metal", "수": "water"}
CONTRAST = {"wood": "metal", "fire": "water", "earth": "wood", "metal": "fire", "water": "earth"}
ACTIONS_BODY = ["think", "point", "nod", "sway", "shrug", "lean"]
EFFECTS_BODY = ["question", "none", "spark", "dots", "exclaim", "none"]


# ---------------------------------------------------------------- 로그 / 중복
def load_log() -> List[Dict[str, Any]]:
    try:
        return json.loads(LOG_PATH.read_text(encoding="utf-8"))
    except Exception:
        return []


def append_log(entry: Dict[str, Any]) -> None:
    log = load_log()
    log.append(entry)
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    LOG_PATH.write_text(json.dumps(log, ensure_ascii=False, indent=1), encoding="utf-8")


def _fingerprint(text: str) -> str:
    return re.sub(r"\s+", "", text or "")[:18]


def recent_ig_captions(limit: int = 30) -> List[str]:
    try:
        from pipeline.insights import fetch_account_media
        return [m.get("caption", "") or "" for m in fetch_account_media(limit=limit)]
    except Exception:
        return []


# ---------------------------------------------------------------- 소스 수집
def _threads_get(path: str, **params) -> Dict[str, Any]:
    from pipeline.threads_publisher import _url
    from pipeline.threads_insights import _token
    r = requests.get(_url(path), params={**params, "access_token": _token()}, timeout=20)
    if not r.ok:
        raise RuntimeError(f"HTTP {r.status_code} {r.text[:150]}")
    return r.json()


def fetch_replies(post_id: str) -> List[str]:
    try:
        data = _threads_get(f"{post_id}/replies", fields="text,username")
        return [d.get("text", "") for d in data.get("data", []) if d.get("text")]
    except Exception as e:
        print(f"[CAROUSEL][WARN] 답글 조회 실패({post_id}): {e}")
        return []


def _eng(p: Dict[str, Any]) -> float:
    return (p.get("likes", 0) + 3 * p.get("replies", 0) + 4 * p.get("reposts", 0)
            + 4 * p.get("quotes", 0) + 2 * p.get("shares", 0))


def score_post(p: Dict[str, Any]) -> float:
    return _eng(p) / max(p.get("views", 0), 1)


def collect_posts(days: int) -> List[Dict[str, Any]]:
    from pipeline.threads_insights import fetch_threads, fetch_insights
    out = []
    for p in fetch_threads(days=days):
        text = p.get("text") or ""
        if not text:
            continue
        try:
            ins = fetch_insights(p["id"])
        except RuntimeError as e:
            print(f"[CAROUSEL][WARN] {e}")
            continue
        out.append({"id": p["id"], "text": text, "ts": p.get("timestamp", ""), "permalink": p.get("permalink", ""), **ins})
    return out


def _is_cta_only(text: str) -> bool:
    t = text.strip()
    return bool(re.search(r"https?://|mbtiju\.com|프로필 링크", t)) and len(re.sub(r"https?://\S+", "", t).strip()) < 80


def rank_candidates(posts: List[Dict[str, Any]], used_ids: set, used_fps: set, ig_caps: List[str]) -> List[Dict[str, Any]]:
    cands = []
    for p in posts:
        p["score"] = score_post(p)
        if p["id"] in used_ids:
            continue
        if len(p["text"].strip()) < MIN_MAIN_CHARS or _is_cta_only(p["text"]):
            continue
        fp = _fingerprint(p["text"])
        if fp in used_fps or any(fp and fp in re.sub(r"\s+", "", c) for c in ig_caps):
            continue
        cands.append(p)
    qualified = [p for p in cands if p.get("views", 0) >= MIN_VIEWS]
    if not qualified and cands:  # 기준 미달이면 상위 30%
        by_views = sorted(cands, key=lambda p: p.get("views", 0), reverse=True)
        qualified = by_views[: max(1, int(len(by_views) * 0.3))]
    now = datetime.datetime.now(datetime.timezone.utc)

    def recency(p):
        try:
            ts = datetime.datetime.fromisoformat(p["ts"].replace("+0000", "+00:00"))
            return 1.0 if (now - ts).days <= 30 else 0.7
        except Exception:
            return 1.0

    for p in qualified:
        # 소표본 과대평가 방지: 조회수에 평활 상수(300)를 더한 참여율
        p["rank"] = _eng(p) / (p.get("views", 0) + 300) * recency(p)
    return sorted(qualified, key=lambda p: p["rank"], reverse=True)


# ---------------------------------------------------------------- 대본
class CSlide(BaseModel):
    headline: str = Field(..., description="슬라이드 핵심 문장, 한 줄, 22자 이내(반드시 완결된 문장)")
    body: str = Field("", description="원문에 있는 근거만 풀어쓴 1~2문장, 70자 이내")


class CarouselDraft(BaseModel):
    cover_headline: str = Field(..., description="표지 훅. 호기심 유발, 22자 이내, 결론은 숨김")
    body_slides: List[CSlide] = Field(..., description="본문 슬라이드 4~6장, 각 장은 원문의 구체적 포인트 하나")
    caption_summary: str = Field(..., description="캡션 본문 요약 2~3문장")
    chip: str = Field("", description="표지 칩 태그(예: #INFP, #을목). 8자 이내, 원문에 없으면 빈 문자열")


PERSONA = """당신은 사주/MBTI 인스타 캐러셀 작가입니다. 아래 Threads 원문(본문+답글)을 6~8장 카드뉴스로 재구성합니다.
규칙:
- 원문에 없는 주장, 숫자, 사주/MBTI 사실을 절대 지어내지 않는다. 원문의 포인트를 쪼개 재배열만 한다.
- 표지 훅은 22자 이내, 호기심을 만들되 결론을 숨긴다. 본문 4~6장은 한 장에 포인트 하나.
- 한자, 이모지, 긴 줄표(em dash), URL, 가격, 해시태그를 쓰지 않는다. MZ 구어체, 짧게.
- 마지막 CTA 장은 코드가 붙이므로 만들지 않는다."""

_HANJA = re.compile(r"[一-鿿]")
_URL = re.compile(r"https?://\S+|www\.\S+")


def clean_text(s: str) -> str:
    s = sanitize_title(s or "")
    s = _URL.sub("", s)
    s = re.sub(r"[—–]", ", ", s)
    s = _HANJA.sub("", s)
    s = re.sub(r"[​-‏⁠﻿]", "", s)
    return re.sub(r"\s{2,}", " ", s).strip()


def clip(s: str, n: int) -> str:
    """단어 경계에서 자르기(글자 중간 절단 방지)."""
    s = s.strip()
    if len(s) <= n:
        return s
    cut = s[:n]
    if " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(",.~ ")


def josa_eun(word: str) -> str:
    last = word[-1]
    if "가" <= last <= "힣":
        return "은" if (ord(last) - 0xAC00) % 28 else "는"
    return "은"


def _heuristic_draft(text: str) -> CarouselDraft:
    lines = [l.strip() for l in re.split(r"\n+", text) if l.strip()]
    lines = [l for l in lines if not _URL.search(l)]
    hook = lines[0][:22] if lines else "이거 모르면 손해"
    body = [CSlide(headline=l[:22], body=l[22:90]) for l in lines[1:7]] or [CSlide(headline=hook, body="")]
    return CarouselDraft(cover_headline=hook, body_slides=body[:6], caption_summary=" ".join(lines[:3])[:160], chip="")


def make_draft(source: Dict[str, Any]) -> CarouselDraft:
    replies = [r for r in source.get("reply_texts", []) if not _is_cta_only(r)][:5]
    user = "[원문 본문]\n" + source["text"] + ("\n\n[답글]\n" + "\n".join(f"- {r}" for r in replies) if replies else "")
    try:
        from pipeline.script_gen import generate_json
        d = None
        for attempt in range(3):
            note = "" if attempt == 0 else "\n\n[주의] 이전 결과의 표지 훅이 22자를 넘었다. 공백 포함 22자 이하의 완결된 문장으로 다시 써라."
            d = generate_json(PERSONA, user + note, CarouselDraft, temperature=0.6)
            if len(d.body_slides) < 3:
                raise ValueError("본문 슬라이드가 3장 미만")
            if len(clean_text(d.cover_headline)) <= 22:
                break
        return d
    except Exception as e:
        print(f"[CAROUSEL][WARN] LLM 대본 실패, 휴리스틱 사용: {e}")
        return _heuristic_draft(source["text"])


# ---------------------------------------------------------------- 비주얼 파라미터
def pick_palette(text: str, seed: int) -> str:
    from pipeline.saju_knowledge import detect_stem, STEMS
    stem = detect_stem(text)
    if stem:
        return ELEM_PALETTE[STEMS[stem]["el"]]
    m = re.search(r"\b([EI][NS][FT][JP])\b", text.upper())
    if m:
        t = m.group(1)
        if t[1] == "N":
            return "water" if t[2] == "F" else "metal"
        return "earth" if t[3] == "J" else "fire"
    return list(ELEM_PALETTE.values())[seed % 5]


def detect_chip(text: str) -> Optional[str]:
    m = re.search(r"\b([EI][NS][FT][JP])\b", text.upper())
    if m:
        return "#" + m.group(1)
    from pipeline.saju_knowledge import detect_stem
    stem = detect_stem(text)
    return f"#{stem}" if stem else None


def build_slides(source: Dict[str, Any], draft: CarouselDraft, service: str) -> Dict[str, Any]:
    text = source["text"]
    seed = sum(ord(c) for c in source["id"])
    palette = pick_palette(text, seed)
    partner = CONTRAST[palette] if service in PAIR_SERVICES else None
    backdrop = BACKDROP_BY_SERVICE.get(service, "mint")
    alt = {"cafe": "garden", "office": "mint", "garden": "cafe", "sunset": "garden", "mint": "ocean", "ocean": "sunset"}[backdrop]
    chip = (clean_text(draft.chip).lstrip("#") and "#" + clean_text(draft.chip).lstrip("#")) or detect_chip(text) or ""
    chip = chip[:8] or None
    name = SERVICE_NAMES.get(service, "무료 만세력 사주")

    slides = [{
        "kind": "cover", "headline": clip(clean_text(draft.cover_headline), 22), "body": "", "chip": chip,
        "palette": palette, "partnerPalette": partner, "backdrop": backdrop, "action": "cheer",
        "effect": "spark",
    }]
    for i, s in enumerate(draft.body_slides[:6]):
        slides.append({
            "kind": "body", "headline": clip(clean_text(s.headline), 26), "body": clip(clean_text(s.body), 90), "chip": None,
            "palette": palette, "partnerPalette": partner, "backdrop": backdrop if i % 2 == 0 else alt,
            "action": ACTIONS_BODY[i % len(ACTIONS_BODY)], "effect": EFFECTS_BODY[i % len(EFFECTS_BODY)],
        })
    slides.append({
        "kind": "cta", "headline": f"{name}, 프로필 링크에서", "body": "내 경우는 어떤지 직접 확인해 보세요. 저장해 두면 다시 꺼내 볼 수 있어요.",
        "chip": None, "palette": palette, "partnerPalette": partner, "backdrop": backdrop, "action": "cheer",
        "effect": "heart" if partner else "spark",
    })
    return {"id": f"carousel_{source['id']}", "brand": "MBTIJU", "slides": slides}


def build_caption(draft: CarouselDraft, service: str, cover: str, text: str) -> str:
    name = SERVICE_NAMES.get(service, "무료 만세력 사주")
    tags = ["#MBTI", "#사주"]
    tags.insert(1, {"crush": "#짝사랑", "couple": "#궁합", "marriage": "#궁합", "married": "#궁합", "reunion": "#재회",
                    "wealth": "#재물운", "business": "#창업", "jamidusu": "#자미두수", "tarot": "#타로"}.get(service, "#운세"))
    chip = detect_chip(text)
    if chip and chip not in tags:
        tags[0] = chip
    summary = clean_text(draft.caption_summary)
    cap = (f"{cover}\n\n{summary}\n\n저장해 두고 필요할 때 꺼내 보세요. 같이 보면 좋은 사람에게 보내주세요.\n"
           f"{name}{josa_eun(name)} 프로필 링크에서 바로 볼 수 있어요.\n\n{' '.join(tags[:3])}")
    return clean_text_keep_lines(cap)


def clean_text_keep_lines(s: str) -> str:
    return "\n".join(clean_text(l) if l.strip() else "" for l in s.split("\n"))


# ---------------------------------------------------------------- 렌더
def _npx_bin() -> str:
    from pipeline.voxel_3d_runner import _npx_bin as f
    return f()


def render_remotion(data: Dict[str, Any]) -> List[str]:
    (MOTION_ROOT / "data").mkdir(parents=True, exist_ok=True)
    (MOTION_ROOT / "data" / "active_carousel.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    root_tsx = (MOTION_ROOT / "src" / "Root.tsx").read_text(encoding="utf-8")
    if COMPOSITION not in root_tsx:
        raise RuntimeError(f"{COMPOSITION} 컴포지션이 Root.tsx 에 없습니다")
    out_dir = MOTION_ROOT / "out"
    out_dir.mkdir(parents=True, exist_ok=True)
    gl = os.getenv("REMOTION_GL", "").strip() or ("swiftshader" if (sys.platform != "win32" or os.getenv("GITHUB_ACTIONS") == "true") else "angle")
    npx = _npx_bin()
    paths = []
    for i in range(len(data["slides"])):
        out = out_dir / f"carousel_{i}.jpg"
        out.unlink(missing_ok=True)
        subprocess.run([npx, "remotion", "still", "src/index.ts", COMPOSITION, str(out),
                        f"--props={json.dumps({'slideIndex': i})}", "--image-format=jpeg", "--jpeg-quality=95", f"--gl={gl}"],
                       cwd=str(MOTION_ROOT), check=True, timeout=600)
        if not out.exists():
            raise RuntimeError(f"슬라이드 {i} 렌더 결과 없음")
        paths.append(str(out))
        print(f"  슬라이드 {i + 1}/{len(data['slides'])} 렌더 완료")
    return paths


def render_pil_fallback(data: Dict[str, Any]) -> List[str]:
    from pipeline.carousel_composer import render_carousel
    from types import SimpleNamespace
    sl = [SimpleNamespace(headline=s["headline"], body=s["body"]) for s in data["slides"]]
    return render_carousel(SimpleNamespace(slides=sl), MOTION_ROOT / "out" / "carousel_pil", tag=data["slides"][0].get("chip") or "MBTI x 사주")


def render(data: Dict[str, Any]) -> List[str]:
    try:
        return render_remotion(data)
    except Exception as e:
        print(f"[CAROUSEL][WARN] Remotion 렌더 실패, PIL 폴백: {e}")
        return render_pil_fallback(data)


# ---------------------------------------------------------------- 게시 가드 / 알림
def _allowed_windows() -> List[tuple]:
    raw = os.getenv("CAROUSEL_PUBLISH_WINDOWS_KST", "11:30-13:30,19:00-22:00")
    out = []
    for part in raw.split(","):
        try:
            a, b = part.strip().split("-")
            out.append((tuple(int(x) for x in a.split(":")), tuple(int(x) for x in b.split(":"))))
        except Exception:
            continue
    return out


def in_publish_window() -> bool:
    now = datetime.datetime.now(KST)
    cur = (now.hour, now.minute)
    return any(a <= cur <= b for a, b in _allowed_windows())


def tg_notify(text: str) -> None:
    token, chat = os.getenv("TELEGRAM_BOT_TOKEN", "").strip(), os.getenv("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat:
        print("[NOTIFY] 텔레그램 설정 없음, 생략")
        return
    try:
        requests.post(f"https://api.telegram.org/bot{token}/sendMessage",
                      json={"chat_id": chat, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True}, timeout=10)
    except Exception as e:
        print(f"[NOTIFY][WARN] {e}")


def publish(paths: List[str], caption: str) -> Dict[str, Any]:
    from pipeline import media_host
    from pipeline.insta_publisher import publish_carousel_to_instagram
    urls = []
    for p in paths:
        up = media_host.upload_public(p, kind="image", folder="carousel_voxel")
        if not up.get("url"):
            return {"error": up.get("error", "Cloudinary 업로드 실패")}
        urls.append(up["url"])
    return publish_carousel_to_instagram(image_urls=urls, caption=caption)


# ---------------------------------------------------------------- main
def main() -> int:
    ap = argparse.ArgumentParser(description="Threads 상위 글 -> 복셀 캐러셀")
    ap.add_argument("--dry-run", action="store_true", help="게시/시트/로그 기록 없음")
    ap.add_argument("--publish", action="store_true")
    ap.add_argument("--force", action="store_true", help="게시 시간대 가드 무시")
    ap.add_argument("--post-id", default="", help="Threads post id 강제 지정")
    ap.add_argument("--no-render", action="store_true")
    ap.add_argument("--days", type=int, default=30)
    ap.add_argument("--source-file", default="", help="Threads 글 JSON(id,text,reply_texts,views,likes...)으로 API 우회")
    args = ap.parse_args()
    if not args.publish:
        args.dry_run = True

    log = load_log()
    used_ids = {e.get("threads_post_id") for e in log}
    used_fps = {e.get("fp") for e in log if e.get("fp")}

    if args.source_file:
        source = json.loads(Path(args.source_file).read_text(encoding="utf-8"))
        source.setdefault("reply_texts", [])
        source["score"] = score_post(source)
        print(f"[CAROUSEL] source-file 사용: {source['id']} score={source['score']:.4f}")
    else:
        try:
            posts = collect_posts(args.days)
        except Exception as e:
            print(f"[CAROUSEL] Threads 수집 실패(토큰/권한 확인): {e}")
            return 1
        ig_caps = recent_ig_captions()
        if args.post_id:
            sel = [p for p in posts if p["id"] == args.post_id]
            if not sel:
                print(f"[CAROUSEL] post-id {args.post_id} 를 최근 {args.days}일 글에서 찾지 못함")
                return 1
            source = sel[0]
            source["score"] = score_post(source)
        else:
            cands = rank_candidates(posts, used_ids, used_fps, ig_caps)
            print(f"[CAROUSEL] 후보 {len(cands)}개 (전체 {len(posts)}, 최소 조회 {MIN_VIEWS})")
            print(f"{'rank':>4} {'score':>7} {'views':>7} {'lk':>4} {'rp':>3} {'rt':>3} {'q':>3}  text")
            for i, p in enumerate(cands[:5], 1):
                print(f"{i:>4} {p['score']:>7.4f} {p['views']:>7} {p['likes']:>4} {p['replies']:>3} {p['reposts']:>3} {p['quotes']:>3}  "
                      f"{p['text'].splitlines()[0][:40]}")
            if not cands:
                print("[CAROUSEL] 사용할 후보가 없습니다.")
                return 0
            source = cands[0]
        source["reply_texts"] = fetch_replies(source["id"])

    print(f"\n[CAROUSEL] 선택: {source['id']}\n---\n{source['text']}\n---")
    full = source["text"] + "\n" + "\n".join(source.get("reply_texts", []))
    service = classify_service(source["text"])
    print(f"[CAROUSEL] 연결 서비스: {service} ({SERVICE_NAMES.get(service)})")

    draft = make_draft(source)
    data = build_slides(source, draft, service)
    caption = build_caption(draft, service, data["slides"][0]["headline"], source["text"])
    print("\n[CAROUSEL] slides JSON:\n" + json.dumps(data, ensure_ascii=False, indent=1))
    print("\n[CAROUSEL] caption:\n" + caption)

    if args.no_render:
        return 0
    paths = render(data)
    print(f"[CAROUSEL] 렌더 {len(paths)}장: {paths}")
    if args.dry_run:
        return 0

    if not args.force and not in_publish_window():
        msg = f"[캐러셀] 게시 허용 시간대(KST {os.getenv('CAROUSEL_PUBLISH_WINDOWS_KST', '11:30-13:30,19:00-22:00')}) 밖이라 게시 건너뜀"
        print(msg)
        tg_notify(msg)
        return 0
    res = publish(paths, caption)
    mid = res.get("id")
    if not mid:
        tg_notify(f"❌ <b>[캐러셀] 게시 실패</b>\n{str(res.get('error', res))[:300]}")
        print(f"[CAROUSEL] 게시 실패: {res}")
        return 1
    from pipeline.insights import record_post
    try:
        record_post(mid, "carousel", series="threads_top", topic=data["slides"][0]["headline"], title=data["slides"][0]["headline"],
                    hook=data["slides"][0]["headline"], permalink=res.get("link", ""),
                    variant={"engine": "voxel_carousel", "service": service, "source": source["id"], "slides": len(data["slides"])})
    except Exception as e:
        print(f"[CAROUSEL][WARN] record_post 실패: {e}")
    append_log({"threads_post_id": source["id"], "fp": _fingerprint(source["text"]), "ig_media_id": mid,
                "date": datetime.datetime.now(KST).isoformat(), "service": service})
    tg_notify(f"✅ <b>[캐러셀] 게시 완료</b>\n• 훅: {data['slides'][0]['headline']}\n• 서비스: {SERVICE_NAMES.get(service)}\n"
              f"• 소스 Threads: {source['id']} (score {source['score']:.3f})\n• {res.get('link', mid)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
