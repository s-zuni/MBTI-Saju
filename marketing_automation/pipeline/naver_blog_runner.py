"""네이버 블로그 SEO 원고 자동 생성기 (게시는 사람이 직접).

- 검색 키워드 은행(일간×성별 특징, MBTI 연애, 천간 궁합, 재물·이직, 시즌)에서 아직 안 쓴 키워드를 하나 고른다.
- 사주 사실은 `saju_knowledge`가 주고 LLM은 해석·문장만 쓴다(사주 환각 방지, threads/carousel과 같은 원칙).
- 결과물: 스마트에디터에 붙여넣을 HTML(브라우저로 열어 전체 복사), 순수 텍스트, 대표 이미지(1080x1080), 태그.
- 게시는 하지 않는다. 네이버는 자동·대량 발행 계정을 저품질/제재 대상으로 보므로 사람이 에디터에서 확인 후 올린다.
- 결과를 Google Drive `네이버블로그_원고` 폴더에 올리고 텔레그램으로 알린다.

사용법:
    python -m pipeline.naver_blog_runner                 # 다음 키워드 1편 생성 + Drive 업로드 + 텔레그램
    python -m pipeline.naver_blog_runner --count 3 --no-upload
    python -m pipeline.naver_blog_runner --keyword "을목 여자 특징"
    python -m pipeline.naver_blog_runner --list          # 남은 키워드 보기
"""
from __future__ import annotations

import argparse
import datetime
import html
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv()

from pipeline.cta import KAKAO_CHAT_URL, SERVICE_LINKS, SITE_BASE, classify_service  # noqa: E402
from pipeline.saju_knowledge import STEMS, detect_stem, general_brief, stem_brief  # noqa: E402

LOG_PATH = PROJECT_ROOT / "data" / "naver_blog_log.json"
OUT_ROOT = PROJECT_ROOT / "assets" / "output" / "naver_blog"
DRIVE_FOLDER_NAME = os.getenv("NAVER_BLOG_DRIVE_FOLDER", "네이버블로그_원고")
UTM_SOURCE = "naver_blog"

# CLAUDE.md §6 금지 표현 + 점술 과장·단정 표현 (네이버 저품질·소비자 오인 방지)
BANNED = [
    "1,000만", "1000만", "만 건 데이터", "100%", "무조건", "반드시 이루어", "적중률", "소름 돋게 맞",
    "크레딧 충전", "가입 필수", "회원가입", "부적", "액땜", "개운법 판매", "최저가",
]
URL_RE = re.compile(r"https?://\S+|www\.\S+")
MBTIS = ["INTJ", "INTP", "ENTJ", "ENTP", "INFJ", "INFP", "ENFJ", "ENFP",
         "ISTJ", "ISFJ", "ESTJ", "ESFJ", "ISTP", "ISFP", "ESTP", "ESFP"]
_PAIRS = [("갑목", "기토"), ("을목", "경금"), ("병화", "신금"), ("정화", "임수"), ("무토", "계수"),
          ("갑목", "경금"), ("을목", "신금"), ("병화", "임수"), ("정화", "계수")]


# ─────────────────────────────────────────────────────────────
# 키워드 은행: 네이버에서 실제로 검색되는 '정보형' 질의 위주. 순서 = 우선순위(시즌 → 정체성 → 연애 → 돈).
# ─────────────────────────────────────────────────────────────
def keyword_bank(today: Optional[datetime.date] = None) -> List[Dict[str, str]]:
    today = today or datetime.date.today()
    bank: List[Dict[str, str]] = []
    # 시즌: 11월~2월은 신년운세 검색량이 최고. 입춘 전까지 '내년' = 다음 간지 해.
    if today.month in (11, 12, 1, 2):
        ny = today.year + 1 if today.month >= 11 else today.year
        gz = _ganzhi_year(ny)
        bank += [
            {"keyword": f"{ny} {gz}년 운세", "angle": f"{gz}년이 어떤 해인지(천간·지지의 오행 상징)와 일간별로 달라지는 흐름. 단정 금지, '흐름' 톤", "service": "premium"},
            {"keyword": f"{gz}년 띠별 운세", "angle": f"{gz}년 지지와 12띠의 합·충 관계를 표로 정리하고 띠별 한 줄 조언", "service": "premium"},
            {"keyword": f"{ny} 신년운세 무료 보는 법", "angle": "생년월일시로 신년 흐름을 스스로 읽는 법(대운·세운 개념)을 쉽게 설명, 무료로 오늘의 운세·만세력을 확인하는 방법 안내", "service": "today"},
            {"keyword": f"{gz}년 재물운 좋은 일간", "angle": f"{gz}년 오행이 재성으로 들어오는 일간을 오행 상극 규칙으로 설명", "service": "wealth"},
        ]
    for stem in STEMS:
        bank.append({"keyword": f"{stem} 여자 특징", "angle": "성격·연애·일 스타일, 잘 맞는 기운과 조심할 기운", "service": "saju"})
        bank.append({"keyword": f"{stem} 남자 특징", "angle": "성격·연애·일 스타일, 잘 맞는 기운과 조심할 기운", "service": "saju"})
    for m in MBTIS:
        bank.append({"keyword": f"{m} 연애 스타일", "angle": f"{m}의 연애 패턴을 사주 오행 성향과 겹쳐 보는 MBTI×사주 관점", "service": "couple"})
    for a, b in _PAIRS:
        bank.append({"keyword": f"{a} {b} 궁합", "angle": "천간합·충 관계로 본 두 사람의 끌림과 갈등 포인트, 현실 조언", "service": "couple"})
    for stem in STEMS:
        bank.append({"keyword": f"{stem} 재물운", "angle": "재성(내가 극하는 오행)으로 보는 돈 버는 방식과 새는 습관", "service": "wealth"})
        bank.append({"keyword": f"{stem} 직업 적성", "angle": "일간 성향과 십신으로 보는 잘 맞는 일의 방식(특정 직업 단정 대신 일하는 환경 위주)", "service": "job"})
    return bank


_STEM_HAN = "갑을병정무기경신임계"
_BRANCH_HAN = "자축인묘진사오미신유술해"


def _ganzhi_year(year: int) -> str:
    return _STEM_HAN[(year - 4) % 10] + _BRANCH_HAN[(year - 4) % 12]


def load_log() -> List[Dict[str, Any]]:
    try:
        return json.loads(LOG_PATH.read_text(encoding="utf-8"))
    except Exception:
        return []


def save_log(entries: List[Dict[str, Any]]) -> None:
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    LOG_PATH.write_text(json.dumps(entries[-500:], ensure_ascii=False, indent=1), encoding="utf-8")


def pick_keywords(count: int, log: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    used = {e.get("keyword") for e in log}
    return [k for k in keyword_bank() if k["keyword"] not in used][:count]


def merge_logs(*logs: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """여러 로그를 (keyword, date) 기준으로 합친다. 캐시 유실·동시 실행에도 중복 발행을 막는다."""
    seen, out = set(), []
    for lg in logs:
        for e in lg or []:
            key = (e.get("keyword"), e.get("date"))
            if key not in seen:
                seen.add(key)
                out.append(e)
    return sorted(out, key=lambda e: str(e.get("date") or ""))


_DRIVE_LOG_NAME = "naver_blog_log.json"


def _drive_parent(service) -> str:
    from pipeline.gdrive_uploader import find_or_create_folder

    root = (os.getenv("GDRIVE_FOLDER_ID", "").split("?")[0].strip().rstrip("/").split("/")[-1]) or None
    return find_or_create_folder(service, DRIVE_FOLDER_NAME, root)


def drive_log_pull() -> List[Dict[str, Any]]:
    """Drive에 저장된 사용 로그를 읽는다. 실패하면 빈 리스트(로컬 로그만 사용)."""
    try:
        import io
        from googleapiclient.http import MediaIoBaseDownload
        from pipeline.gdrive_uploader import get_drive_service

        service = get_drive_service()
        parent = _drive_parent(service)
        res = service.files().list(
            q=f"name = '{_DRIVE_LOG_NAME}' and '{parent}' in parents and trashed = false",
            fields="files(id)").execute()
        files = res.get("files", [])
        if not files:
            return []
        buf = io.BytesIO()
        dl = MediaIoBaseDownload(buf, service.files().get_media(fileId=files[0]["id"]))
        done = False
        while not done:
            _, done = dl.next_chunk()
        return json.loads(buf.getvalue().decode("utf-8"))
    except Exception as e:  # noqa: BLE001
        print(f"[WARN] Drive 로그 읽기 실패(로컬 로그 사용): {e}")
        return []


def drive_log_push(entries: List[Dict[str, Any]]) -> None:
    try:
        import io
        from googleapiclient.http import MediaIoBaseUpload
        from pipeline.gdrive_uploader import get_drive_service

        service = get_drive_service()
        parent = _drive_parent(service)
        media = MediaIoBaseUpload(
            io.BytesIO(json.dumps(entries[-500:], ensure_ascii=False, indent=1).encode("utf-8")),
            mimetype="application/json")
        res = service.files().list(
            q=f"name = '{_DRIVE_LOG_NAME}' and '{parent}' in parents and trashed = false",
            fields="files(id)").execute()
        files = res.get("files", [])
        if files:
            service.files().update(fileId=files[0]["id"], media_body=media).execute()
        else:
            service.files().create(body={"name": _DRIVE_LOG_NAME, "parents": [parent]},
                                   media_body=media, fields="id").execute()
        print("  ☁️ 사용 로그 Drive 동기화")
    except Exception as e:  # noqa: BLE001
        print(f"[WARN] Drive 로그 저장 실패: {e}")


def replenish_keywords(count: int, log: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    """키워드 은행이 소진되면 LLM으로 새 정보형 검색 키워드를 만든다(이미 쓴 것은 제외)."""
    from pipeline.script_gen import generate_json

    used = [e.get("keyword") for e in log if e.get("keyword")][-150:]
    prompt = (
        f"네이버에서 실제로 검색될 사주·MBTI 정보형 검색 키워드 {max(count, 3) * 2}개를 제안하세요. "
        "일간(갑목~계수)·MBTI·오행·십신·궁합·재물·직업·연애·시즌 이슈 중 다양하게. "
        f"이미 쓴 키워드는 제외: {used}\n"
        '출력은 JSON 배열만: [{"keyword": "...", "angle": "글의 방향 한 줄", '
        '"service": "saju|couple|wealth|job|today|premium 중 하나"}]')
    try:
        data = generate_json(None, prompt, temperature=0.9)
    except Exception as e:  # noqa: BLE001
        print(f"[WARN] 키워드 자동 보충 실패: {e}")
        return []
    if isinstance(data, dict):
        data = data.get("keywords") or data.get("items") or []
    out, seen = [], set(used)
    for k in data if isinstance(data, list) else []:
        kw = str((k or {}).get("keyword") or "").strip()
        if not kw or kw in seen or any(b in kw for b in BANNED):
            continue
        seen.add(kw)
        out.append({"keyword": kw, "angle": str(k.get("angle") or "검색 의도에 맞는 정보형 글"),
                    "service": str(k.get("service") or classify_service(kw))})
    return out[:count]


# ─────────────────────────────────────────────────────────────
# 원고 생성
# ─────────────────────────────────────────────────────────────
SYSTEM_PROMPT = """당신은 네이버 블로그에서 사주·MBTI 정보글을 쓰는 20대 후반 여성 블로거입니다.
검색해서 들어온 2030 여성이 '저장하고 싶다'고 느끼는 정보형 글을 씁니다.

[네이버 검색 최적화 규칙]
- 제목: 핵심 키워드를 맨 앞에 그대로 넣고 25~35자. 낚시·과장 금지, 궁금증은 남기기.
- 도입 3~4문장 안에 검색 의도에 대한 핵심 답을 먼저 준다(두괄식). 키워드를 도입 첫 문장에 자연스럽게 1회.
- 본문 전체에서 핵심 키워드 원형은 4~7회만(과다 반복은 저품질). 나머지는 유사어로.
- 소제목 5~6개. 각 소제목 아래 2~4개 짧은 문단(문단당 2~3문장, 모바일 가독성).
- 리스트가 어울리는 곳은 bullets로(최대 2개 섹션).
- 마지막 섹션 앞에 FAQ 3개(실제 검색할 법한 질문).
- 본문 총 2,000~2,800자(공백 제외 아님, 공백 포함).

[내용 규칙]
- 주어진 [사실] 범위의 명리 내용만 사용. 없는 간지·합충·통계 수치를 만들지 말 것.
- 단정 금지: "~한 경향", "~하기 쉬워요"처럼 쓰고, 사주는 자기이해·재미 참고용임을 한 번 언급.
- 말투: 친근한 해요체, 이모지는 소제목에 쓰지 말고 본문 전체 3개 이하.
- URL, 가격, '링크 클릭', 회원가입·크레딧 표현 금지(링크는 시스템이 붙임).
- MBTI는 영문 대문자 표기.
- '2030 여성분들' 같은 독자 타깃 언급, '오늘은 ~알아보았어요' 같은 상투적 마무리 금지.

[출력 JSON]
{"title": "...", "intro": "...", "sections": [{"heading": "...", "paragraphs": ["..."], "bullets": ["..."], "image_prompt": "영어 일러스트 장면 묘사(글자·문자·로고 제외, 따뜻한 수채화풍 감성 그림)"}],
 "faq": [{"q": "...", "a": "..."}], "outro": "...", "tags": ["태그 10개, # 없이"], "thumbnail_text": "대표 이미지 문구 12자 이내", "thumbnail_prompt": "글 전체 주제를 상징하는 영어 일러스트 장면 묘사(글자·문자·로고 제외, 정사각형 구도)"}"""


def _facts_for(keyword: str) -> str:
    stems = [s for s in STEMS if s in keyword]
    if stems:
        return "\n\n".join(stem_brief(s) for s in stems)
    one = detect_stem(keyword)
    return stem_brief(one) if one else general_brief()


def _user_prompt(kw: Dict[str, str]) -> str:
    visual = (kw.get("visual_concept") or "").strip()
    visual_line = f"[대표그림 참고 컨셉] {visual}\n" if visual else ""
    return (f"[핵심 키워드] {kw['keyword']}\n[글의 방향] {kw['angle']}\n{visual_line}"
            f"[사실 — 이 범위 안에서만 해석]\n{_facts_for(kw['keyword'])}\n\n"
            "위 규칙대로 네이버 블로그 원고를 JSON으로 작성하세요. "
            "thumbnail_prompt와 각 section의 image_prompt는 반드시 글자 없는 그림 장면 영문 묘사로 적으세요.")


def _all_text(post: Dict[str, Any]) -> str:
    parts = [post.get("title", ""), post.get("intro", ""), post.get("outro", "")]
    for s in post.get("sections") or []:
        parts += [s.get("heading", "")] + list(s.get("paragraphs") or []) + list(s.get("bullets") or [])
    for f in post.get("faq") or []:
        parts += [f.get("q", ""), f.get("a", "")]
    return "\n".join(str(p) for p in parts)


def problems(post: Any, keyword: str) -> List[str]:
    if not isinstance(post, dict) or not isinstance(post.get("sections"), list):
        return ["JSON 형식 오류"]
    probs: List[str] = []
    title = str(post.get("title") or "")
    if not title.startswith(keyword.split()[0]) or keyword.replace(" ", "") not in title.replace(" ", ""):
        probs.append("제목에 키워드 없음")
    if not 18 <= len(title) <= 40:
        probs.append(f"제목 길이 {len(title)}")
    body = _all_text(post)
    n = len(body)
    if not 1700 <= n <= 3400:
        probs.append(f"본문 길이 {n}")
    hits = body.replace(" ", "").count(keyword.replace(" ", ""))
    if not 3 <= hits <= 9:
        probs.append(f"키워드 반복 {hits}회")
    if not 4 <= len(post["sections"]) <= 7:
        probs.append(f"소제목 {len(post['sections'])}개")
    if len(post.get("faq") or []) < 2:
        probs.append("FAQ 부족")
    bad = [w for w in BANNED if w in body]
    if bad:
        probs.append("금지어 " + ",".join(bad))
    if URL_RE.search(body):
        probs.append("URL 포함")
    return probs


REVIEW_PROMPT = """당신은 네이버 블로그 편집장입니다. 아래 사주·MBTI 블로그 원고를 검수하세요.
검사 항목: (1) 사주 용어·오행 상생상극 사실 오류 (2) 운명 단정·공포 조장·의학/투자 단정 표현
(3) 광고성·과장(적중률, 100% 등) (4) 부자연스러운 AI 말투·반복 문장 (5) 제목과 본문의 불일치.
문제가 없으면 {"ok": true, "issues": []}, 있으면 {"ok": false, "issues": ["구체적 문제 짧게", ...]} 만 JSON으로 출력."""


def review_post(post: Dict[str, Any], keyword: str) -> List[str]:
    """LLM 2차 검수. 실패·비활성 시 빈 리스트(fail-open). NAVER_BLOG_LLM_REVIEW=0 으로 끈다."""
    if os.getenv("NAVER_BLOG_LLM_REVIEW", "1") == "0":
        return []
    try:
        from pipeline.script_gen import generate_json

        res = generate_json(REVIEW_PROMPT, f"키워드: {keyword}\n\n제목: {post.get('title')}\n\n{_all_text(post)}",
                            temperature=0.2)
    except Exception as e:  # noqa: BLE001
        print(f"  [WARN] LLM 검수 건너뜀: {e}")
        return []
    if isinstance(res, dict) and res.get("ok") is False:
        return ["검수: " + str(i)[:60] for i in (res.get("issues") or [])[:4]] or ["검수 미통과"]
    return []


def generate_post(kw: Dict[str, str], attempts: int = 3) -> Dict[str, Any]:
    from pipeline.script_gen import generate_json

    best, best_n = None, 99
    for i in range(attempts):
        try:
            post = generate_json(SYSTEM_PROMPT, _user_prompt(kw), temperature=0.8)
        except Exception as e:  # noqa: BLE001
            print(f"  [WARN] 원고 생성 실패 ({i + 1}/{attempts}): {e}")
            continue
        probs = problems(post, kw["keyword"])
        if not probs:
            probs = review_post(post, kw["keyword"])
        if not probs:
            return post
        print(f"  [WARN] 원고 검사 미통과 ({i + 1}/{attempts}): {', '.join(probs)}")
        if isinstance(post, dict) and isinstance(post.get("sections"), list) and len(probs) < best_n:
            best, best_n = post, len(probs)
    if best is None:
        raise RuntimeError(f"원고 생성 실패: {kw['keyword']}")
    return best


def scrub(post: Dict[str, Any]) -> Dict[str, Any]:
    """검사를 못 통과한 원고라도 URL·금지어는 반드시 지운다."""
    def clean(t: Any) -> str:
        t = URL_RE.sub("", str(t or ""))
        for w in BANNED:
            t = t.replace(w, "")
        return re.sub(r"[ \t]{2,}", " ", t).strip()

    post["title"], post["intro"], post["outro"] = clean(post.get("title")), clean(post.get("intro")), clean(post.get("outro"))
    for s in post.get("sections") or []:
        s["heading"] = clean(s.get("heading"))
        s["paragraphs"] = [clean(p) for p in s.get("paragraphs") or [] if clean(p)]
        s["bullets"] = [clean(b) for b in s.get("bullets") or [] if clean(b)]
    post["faq"] = [{"q": clean(f.get("q")), "a": clean(f.get("a"))} for f in post.get("faq") or [] if isinstance(f, dict)]
    post["tags"] = [re.sub(r"[#\s]", "", str(t)) for t in post.get("tags") or [] if str(t).strip()][:10]
    return post


# ─────────────────────────────────────────────────────────────
# 링크 / 렌더링
# ─────────────────────────────────────────────────────────────
def blog_url(service: str) -> str:
    path, query = SERVICE_LINKS.get(service) or SERVICE_LINKS["saju"]
    key = service if service in SERVICE_LINKS else "saju"
    params = list(query.items()) + [("utm_source", UTM_SOURCE), ("utm_medium", "blog"), ("utm_campaign", f"blog_{key}")]
    return f"{SITE_BASE}{path}?" + "&".join(f"{k}={v}" for k, v in params)


_CTA_COPY = {
    "premium": "앞으로 3년 흐름을 월별로 자세히 보고 싶다면 MBTIJU 3년 심층 사주 리포트를 참고해 보세요.",
    "couple": "두 사람 생년월일로 직접 궁합을 확인해 보고 싶다면 MBTIJU 궁합 분석을 이용해 보세요.",
    "wealth": "내 사주의 재물 흐름이 궁금하다면 MBTIJU 재물운 분석에서 확인할 수 있어요.",
    "job": "내 일간에 맞는 일의 방식이 궁금하다면 MBTIJU 직업·커리어 분석을 참고해 보세요.",
    "today": "오늘의 운세와 만세력은 MBTIJU에서 가입 없이 무료로 볼 수 있어요.",
    "saju": "내 일간이 뭔지 모르겠다면 MBTIJU에서 생년월일만 넣고 무료 만세력부터 확인해 보세요.",
}


def cta_lines(service: str) -> List[Tuple[str, str]]:
    service = service if service in _CTA_COPY else "saju"
    return [(_CTA_COPY[service], blog_url(service)),
            ("혼자 보기 어렵다면 카카오톡 채널 1:1 상담도 열려 있어요.", KAKAO_CHAT_URL)]


DISCLAIMER = "※ 이 글은 명리학 이론을 바탕으로 한 자기이해·재미 참고용 콘텐츠이며, 개인의 미래를 단정하지 않습니다."


def render_html(post: Dict[str, Any], service: str, image_name: str, section_images: Optional[List[str]] = None) -> str:
    e = html.escape
    sec_imgs = section_images or []
    out = [f"<h2>{e(post['title'])}</h2>", f'<p><img src="{e(image_name)}" alt="{e(post["title"])}" width="540"></p>',
           f"<p>{e(post.get('intro', ''))}</p>"]
    for idx, s in enumerate(post.get("sections") or []):
        out.append(f"<h3>{e(s.get('heading', ''))}</h3>")
        if idx < len(sec_imgs) and sec_imgs[idx]:
            out.append(f'<p><img src="{e(sec_imgs[idx])}" alt="{e(s.get("heading", ""))}" width="540"></p>')
        out += [f"<p>{e(p)}</p>" for p in s.get("paragraphs") or []]
        if s.get("bullets"):
            out.append("<ul>" + "".join(f"<li>{e(b)}</li>" for b in s["bullets"]) + "</ul>")
    if post.get("faq"):
        out.append("<h3>자주 묻는 질문</h3>")
        for f in post["faq"]:
            out.append(f"<p><b>Q. {e(f['q'])}</b><br>A. {e(f['a'])}</p>")
    out.append(f"<p>{e(post.get('outro', ''))}</p>")
    for text, url in cta_lines(service):
        out.append(f'<p>👉 {e(text)}<br><a href="{e(url)}">{e(url)}</a></p>')
    out.append(f"<p><small>{e(DISCLAIMER)}</small></p>")
    out.append("<p>" + " ".join(f"#{e(t)}" for t in post.get("tags") or []) + "</p>")
    return ("<!DOCTYPE html><html lang=\"ko\"><head><meta charset=\"utf-8\"><title>"
            + e(post["title"]) + "</title><style>body{max-width:720px;margin:40px auto;font-family:sans-serif;"
            "line-height:1.8;font-size:16px}h3{margin-top:36px}</style></head><body>\n"
            "<!-- 이 페이지를 브라우저로 열고 제목 아래부터 전체 선택·복사 → 스마트에디터에 붙여넣기 -->\n"
            + "\n".join(out) + "\n</body></html>\n")


def render_text(post: Dict[str, Any], service: str) -> str:
    lines = [f"[제목] {post['title']}", "", post.get("intro", ""), ""]
    for s in post.get("sections") or []:
        lines += [f"■ {s.get('heading', '')}", ""] + [p + "\n" for p in s.get("paragraphs") or []]
        lines += [f"· {b}" for b in s.get("bullets") or []] + ([""] if s.get("bullets") else [])
    if post.get("faq"):
        lines += ["■ 자주 묻는 질문", ""] + [f"Q. {f['q']}\nA. {f['a']}\n" for f in post["faq"]]
    lines += [post.get("outro", ""), ""]
    for text, url in cta_lines(service):
        lines += [f"👉 {text}", url, ""]
    lines += [DISCLAIMER, "", " ".join("#" + t for t in post.get("tags") or [])]
    return "\n".join(lines).strip() + "\n"


def render_thumbnail(text: str, keyword: str, path: Path) -> None:
    from PIL import Image, ImageDraw

    from pipeline.carousel_composer import ACCENT, SOFT, WHITE, _fit_lines, _font

    size = 1080
    img = Image.new("RGB", (size, size), (17, 18, 28))
    d = ImageDraw.Draw(img)
    for y in range(size):
        t = y / size
        d.line([(0, y), (size, y)], fill=(int(17 - 9 * t), int(18 - 10 * t), int(28 - 15 * t)))
    main = (text or keyword).strip()[:16]
    font, lines, lh = _fit_lines(main, size - 180, 420, 120, 64, 1.25)
    y = (size - len(lines) * lh) // 2 - 40
    for ln in lines:
        d.text((size // 2, y), ln, font=font, fill=WHITE, anchor="ma")
        y += lh
    d.rectangle([size // 2 - 60, y + 30, size // 2 + 60, y + 38], fill=ACCENT)
    d.text((size // 2, y + 70), keyword, font=_font(44), fill=SOFT, anchor="ma")
    d.text((size // 2, size - 90), "MBTIJU · 사주×MBTI", font=_font(34), fill=ACCENT, anchor="ma")
    img.save(path, quality=92)


def render_section_card(heading: str, keyword: str, idx: int, total: int, path: Path) -> None:
    """소제목별 1080x1080 카드(본문 중간 삽입용)."""
    from PIL import Image, ImageDraw

    from pipeline.carousel_composer import ACCENT, SOFT, WHITE, _fit_lines, _font

    size = 1080
    img = Image.new("RGB", (size, size), (24, 25, 40))
    d = ImageDraw.Draw(img)
    d.text((size // 2, 190), f"{idx:02d}", font=_font(150), fill=ACCENT, anchor="ma")
    font, lines, lh = _fit_lines(heading.strip()[:30], size - 200, 460, 96, 56, 1.3)
    y = (size - len(lines) * lh) // 2 + 20
    for ln in lines:
        d.text((size // 2, y), ln, font=font, fill=WHITE, anchor="ma")
        y += lh
    d.text((size // 2, size - 150), keyword, font=_font(38), fill=SOFT, anchor="ma")
    d.text((size // 2, size - 90), f"MBTIJU · {idx}/{total}", font=_font(32), fill=ACCENT, anchor="ma")
    img.save(path, quality=92)


# ─────────────────────────────────────────────────────────────
# 실행
# ─────────────────────────────────────────────────────────────
def _slug(text: str) -> str:
    return re.sub(r"[^0-9A-Za-z가-힣]+", "_", text).strip("_")[:40]


def build_one(
    kw: Dict[str, str],
    day: str,
    legacy_cards: bool = False,
    generate_images: bool = True,
) -> Dict[str, Any]:
    print(f"\n=== {kw['keyword']} ===")
    post = scrub(generate_post(kw))
    service = kw.get("service") or classify_service(kw["keyword"])
    out_dir = OUT_ROOT / f"{day}_{_slug(kw['keyword'])}"
    out_dir.mkdir(parents=True, exist_ok=True)
    thumb = out_dir / "thumbnail.jpg"
    cards: List[Path] = []
    secs = post.get("sections") or []
    img_engines: List[str] = []

    if legacy_cards:
        render_thumbnail(str(post.get("thumbnail_text") or ""), kw["keyword"], thumb)
        for i, s in enumerate(secs, 1):
            try:
                cp = out_dir / f"section_{i}.jpg"
                render_section_card(str(s.get("heading") or ""), kw["keyword"], i, len(secs), cp)
                cards.append(cp)
            except Exception as e:  # noqa: BLE001
                print(f"  [WARN] 소제목 카드 {i} 생성 실패: {e}")
    elif generate_images:
        from pipeline.naver_blog_images import generate_blog_illustration

        print("  🎨 대표·소제목 일러스트 생성 중...")
        eng = generate_blog_illustration(
            keyword=kw["keyword"],
            output_path=thumb,
            heading=str(post.get("title") or ""),
            llm_prompt=str(post.get("thumbnail_prompt") or ""),
            visual_concept=str(kw.get("visual_concept") or ""),
            section_idx=0,
        )
        img_engines.append(f"thumb:{eng}")
        for i, s in enumerate(secs, 1):
            try:
                cp = out_dir / f"section_{i}.jpg"
                s_eng = generate_blog_illustration(
                    keyword=kw["keyword"],
                    output_path=cp,
                    heading=str(s.get("heading") or ""),
                    llm_prompt=str(s.get("image_prompt") or ""),
                    visual_concept=str(kw.get("visual_concept") or ""),
                    section_idx=i,
                )
                cards.append(cp)
                img_engines.append(f"s{i}:{s_eng}")
            except Exception as e:  # noqa: BLE001
                print(f"  [WARN] 소제목 일러스트 {i} 생성 실패: {e}")
        print(f"  🖼️ 그림 생성 완료: {', '.join(img_engines)}")

    html_path, txt_path = out_dir / "post.html", out_dir / "post.txt"
    sec_img_names = [p.name for p in cards]
    html_path.write_text(render_html(post, service, thumb.name, section_images=sec_img_names), encoding="utf-8")
    txt_path.write_text(render_text(post, service), encoding="utf-8")
    (out_dir / "post.json").write_text(json.dumps(post, ensure_ascii=False, indent=1), encoding="utf-8")
    left = problems(post, kw["keyword"])
    print(f"  ✅ {post['title']}  ({len(_all_text(post))}자)" + (f"  ⚠️ {', '.join(left)}" if left else ""))
    files = [txt_path, html_path, out_dir / "post.json"]
    if thumb.exists():
        files.append(thumb)
    files.extend(cards)
    return {"keyword": kw["keyword"], "title": post["title"], "service": service, "dir": out_dir,
            "files": files, "warnings": left, "image_engines": img_engines}


def upload(results: List[Dict[str, Any]]) -> Optional[str]:
    from pipeline.gdrive_uploader import find_or_create_folder, get_drive_service, upload_file_to_drive

    service = get_drive_service()
    root = (os.getenv("GDRIVE_FOLDER_ID", "").split("?")[0].strip().rstrip("/").split("/")[-1]) or None
    parent = find_or_create_folder(service, DRIVE_FOLDER_NAME, root)
    for r in results:
        sub = find_or_create_folder(service, r["dir"].name, parent)
        for f in r["files"]:
            upload_file_to_drive(f, folder_id=sub, make_public=False)
        r["folder_link"] = f"https://drive.google.com/drive/folders/{sub}"
        print(f"  ☁️ {r['dir'].name}")
    return f"https://drive.google.com/drive/folders/{parent}"


def notify(results: List[Dict[str, Any]], folder_link: Optional[str]) -> None:
    from pipeline.threads_runner import tg_notify

    lines = ["📝 <b>[네이버 블로그 원고 준비 완료]</b>", ""]
    for r in results:
        warn = f" ⚠️ {html.escape(', '.join(r['warnings']))}" if r["warnings"] else ""
        link = f"\n   📁 {r['folder_link']}" if r.get("folder_link") else ""
        lines.append(f"• <b>{html.escape(r['title'])}</b>\n   키워드: {html.escape(r['keyword'])}{warn}{link}")
    lines += ["", "게시 메모: post.html을 브라우저로 열어 복사 → 스마트에디터 붙여넣기 · 대표 이미지는 thumbnail.jpg · "
              "하루 1~2편 이내, 발행 전 한 번 읽고 말투 손보기"]
    if folder_link:
        lines.append(f"\n📂 전체 폴더: {folder_link}")
    tg_notify("\n".join(lines))


def main() -> None:
    ap = argparse.ArgumentParser(description="네이버 블로그 SEO 원고 생성 (게시 안 함)")
    ap.add_argument("--count", type=int, default=int(os.getenv("NAVER_BLOG_DAILY_COUNT", "1")))
    ap.add_argument("--keyword", default="", help="키워드 은행 대신 이 키워드로 1편 생성")
    ap.add_argument("--angle", default="", help="--keyword와 함께 쓸 글의 방향")
    ap.add_argument("--no-upload", action="store_true", help="Drive 업로드 생략")
    ap.add_argument("--no-notify", action="store_true", help="텔레그램 알림 생략")
    ap.add_argument("--list", action="store_true", help="남은 키워드 출력")
    args = ap.parse_args()

    log = load_log()
    if not args.no_upload and not args.list:
        log = merge_logs(log, drive_log_pull())
    if args.list:
        for k in pick_keywords(999, log):
            print(f"{k['keyword']:<24} [{k['service']}] {k['angle']}")
        return
    if args.keyword:
        kws = [{"keyword": args.keyword.strip(), "angle": args.angle or "검색 의도에 맞는 정보형 글",
                "service": classify_service(args.keyword)}]
    else:
        kws = pick_keywords(max(1, args.count), log)
    if not kws and not args.keyword:
        kws = replenish_keywords(max(1, args.count), log)
    if not kws:
        print("남은 키워드가 없습니다. keyword_bank()에 키워드를 추가하세요.")
        return

    day = datetime.date.today().isoformat()
    results = []
    for kw in kws:
        try:
            results.append(build_one(kw, day))
        except Exception as e:  # noqa: BLE001
            print(f"  ❌ {kw['keyword']}: {e}")
    if not results:
        sys.exit(1)

    folder_link = None
    if not args.no_upload:
        try:
            folder_link = upload(results)
        except Exception as e:  # noqa: BLE001
            print(f"[WARN] Drive 업로드 실패: {e}")
    log += [{"keyword": r["keyword"], "title": r["title"], "date": day, "service": r["service"]} for r in results]
    save_log(log)
    if not args.no_upload:
        drive_log_push(log)
    if not args.no_notify:
        notify(results, folder_link)
    print(f"\n완료: {len(results)}편 → {OUT_ROOT}")


if __name__ == "__main__":
    main()
