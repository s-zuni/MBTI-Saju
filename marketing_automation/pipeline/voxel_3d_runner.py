"""
Self-rendered Remotion + Three.js Bright 3D Voxel Reels & Shorts Orchestrator.

Zero Google Flow dependency, zero watermarks, minimal black color (bright pastel 3D worlds),
and unified 3D voxel cover thumbnail driven by Google Sheets ('MBTIJU CONTENT' / '1개월_플랜').
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

PROJECT_ROOT = Path(__file__).resolve().parent.parent
MOTION_ROOT = PROJECT_ROOT / "motion_reels"
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

load_dotenv(PROJECT_ROOT / ".env", override=False)

from pipeline import media_host
from pipeline.cta import adapt_caption_for_youtube, detect_cta_kind, infer_cta_kind
from pipeline.gdrive_uploader import upload_reels_assets_to_drive
from pipeline.insights import classify_hook, record_post
from pipeline.insta_publisher import publish_reel_to_instagram
from pipeline.reels_sheet import ScheduledReelRow, mark_reel_row_published
from pipeline.text_utils import sanitize_narration, sanitize_title
from pipeline.youtube_publisher import upload_shorts_to_youtube
from utils.ffmpeg_check import get_ffmpeg_path

_URL_RE = re.compile(r"https?://\S+|www\.\S+|mbtiju\.com\S*", re.IGNORECASE)
_PRICE_RE = re.compile(r"\d{1,3}(?:,\d{3})*\s*원")
_DEPRECATED_RE = re.compile(r"크레딧\s*충전|가입\s*무료|회원가입\s*필수|첫\s*1회\s*무료\s*크레딧|마인크래프트|Minecraft", re.IGNORECASE)


def _ffprobe_bin(ffmpeg_bin: str) -> str:
    p = Path(ffmpeg_bin)
    cand = p.parent / ("ffprobe.exe" if sys.platform == "win32" else "ffprobe")
    if cand.is_file():
        return str(cand)
    return shutil.which("ffprobe") or "ffprobe"


def _probe_dur(ffprobe_bin: str, media_path: Path) -> float:
    return float(
        subprocess.check_output(
            [ffprobe_bin, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(media_path)],
            text=True,
        ).strip()
    )


def _clean_narration(text: str) -> str:
    t = sanitize_narration(text or "")
    t = _URL_RE.sub("", t)
    t = _PRICE_RE.sub("", t)
    t = _DEPRECATED_RE.sub("", t)
    return re.sub(r"\s{2,}", " ", t).strip()


def _clean_caption_ig(caption: str, hook_title: str) -> str:
    body = (caption or "").strip()
    # Extract hashtags (keep max 3 relevant hashtags per ig-caption skill)
    tags = re.findall(r"#[^\s#]+", body)
    body_no_tags = re.sub(r"#[^\s#]+", "", body)
    body_no_tags = _URL_RE.sub("", body_no_tags)
    body_no_tags = _PRICE_RE.sub("", body_no_tags)
    body_no_tags = _DEPRECATED_RE.sub("", body_no_tags)
    lines = [ln.strip() for ln in body_no_tags.splitlines()]
    cleaned_lines = []
    for ln in lines:
        if ln or (cleaned_lines and cleaned_lines[-1]):
            cleaned_lines.append(ln)
    cleaned = "\n".join(cleaned_lines).strip()
    if not cleaned:
        cleaned = f"{hook_title}\n\n사주와 MBTI로 풀어보면 의외로 이유가 선명해져요."
    if "프로필 링크" not in cleaned:
        cleaned += "\n\n회원가입 없이 무료 만세력 원국표와 사주·MBTI 미리보기는 프로필 링크에서 바로 확인할 수 있어요."
    uniq_tags: List[str] = []
    for t in tags:
        if t not in uniq_tags:
            uniq_tags.append(t)
    for fallback_tag in ("#사주", "#MBTI", "#MBTI사주"):
        if len(uniq_tags) < 3 and fallback_tag not in uniq_tags:
            uniq_tags.append(fallback_tag)
    return f"{cleaned}\n\n{' '.join(uniq_tags[:3])}".strip()


def _split_two_lines(text: str) -> List[str]:
    clean = sanitize_title(text or "").strip()
    if not clean:
        return ["사주와 MBTI", "진짜 이유"]
    if "/" in clean:
        parts = [p.strip() for p in clean.split("/", 1) if p.strip()]
        if len(parts) == 2:
            return parts
    if "\n" in clean:
        parts = [p.strip() for p in clean.splitlines() if p.strip()]
        if len(parts) >= 2:
            return parts[:2]
    words = clean.split()
    if len(words) <= 2 or len(clean) <= 10:
        return [clean]
    mid = len(clean) // 2
    best_idx = 1
    best_dist = 999
    acc = 0
    for i, w in enumerate(words[:-1], start=1):
        acc += len(w) + 1
        d = abs(acc - mid)
        if d < best_dist:
            best_dist = d
            best_idx = i
    return [" ".join(words[:best_idx]), " ".join(words[best_idx:])]


def _default_backdrop_for(category: str, setting: str = "") -> str:
    txt = f"{category} {setting}".lower()
    if "직장" in txt or "사무실" in txt or "회사" in txt:
        return "office"
    if "연애" in txt or "카페" in txt or "소개팅" in txt or "커플" in txt:
        return "cafe"
    if "일상" in txt or "소비" in txt or "거실" in txt or "집" in txt:
        return "mint"
    if "친구" in txt or "여행" in txt or "거리" in txt or "식당" in txt:
        return "sunset"
    return "garden"


def _build_llm_prompt(
    title: str,
    category: str,
    thumb_lines: List[str],
    setting_and_cast: str,
    scene1_dialogue: str,
    scene2_dialogue: str,
    pinned_comment: str,
) -> str:
    return f"""당신은 한국 2030 세대 타깃 숏폼(인스타 릴스·유튜브 쇼츠) MBTI × 사주 3D 복셀 애니메이션 작가입니다.
아래 기획 시트 데이터를 바탕으로, **총 7개 씬(총 35~48초 분량)**의 몰입감 있는 1인 내레이터 대본 JSON을 작성하세요.

[입력 주제]
- 카테고리: {category}
- 1줄 훅 제목: {title}
- 썸네일 제목 2줄: {" / ".join(thumb_lines)}
- 배경·인물 힌트: {setting_and_cast or "밝은 일상 공간 · 20대"}
- 상황 대사 힌트 1: {scene1_dialogue or "(없음)"}
- 상황 대사 힌트 2: {scene2_dialogue or "(없음)"}
- 댓글 유도 힌트: {pinned_comment or "친구 태그 / 의견 댓글"}

[절대 규칙]
1. 나레이션(`text`)과 `keyword`, `hookLines`에 **한자(漢字)를 절대 넣지 마세요** (모두 한글·영문 MBTI만 사용).
2. 첫 씬(씬 1)에서 특정 출생연도/띠(`98년생`, `범띠`)나 특정 MBTI 4글자(`INFP`, `ESTJ` 등)로 시작하지 말고, 누구나 공감하는 상황으로 시작하세요.
3. 중반부(`mbti_saju`, `secret`)에서 MBTI 성향과 사주 오행/일간/십성 기질을 자연스럽게 연결해 소름 돋는 이유를 설명하세요.
4. 나레이션에 URL, 가격(490원/990원 등), "크레딧", "회원가입 필수", "마인크래프트/Minecraft" 단어를 절대 쓰지 마세요.
5. 마지막 7번째 씬(`cta`) 나레이션은 반드시 "프로필 링크에서 무료로 확인해 보세요." 로 자연스럽게 마무리하세요.
6. 각 씬의 `backdrop`은 다음 6개 밝은 3D 월드 중 상황에 맞게 선택하세요: `"cafe"`, `"office"`, `"garden"`, `"sunset"`, `"mint"`, `"sky"`, `"ocean"`(물·강·바다·흐름·감정 주제에 어울림).
7. `mood`는 `"puzzled"`, `"curious"`, `"happy"`, `"tired"`, `"joy"` 중 선택, `palette`와 `partnerPalette`는 `"water"`, `"fire"`, `"wood"` 또는 `null` 중 선택하세요.
8. 씬 나레이션은 한 문장 20~35자로 짧게 끊고, 문장마다 쉼표/마침표/물음표를 정확히 찍으세요(자막·음성 싱크 품질에 직결됩니다). 숫자·영문 약어는 한글로 읽히는 표기를 우선하세요.
9. 연기 다양성(선택, 비워도 자동 배정됨): `action`은 "surprise","think","shrug","point","cheer","nod","lean","sway","facepalm" 중, `camera`는 "push","orbitL","orbitR","low","high","close","wide" 중, `effect`는 "question","exclaim","heart","spark","dots","drop","none" 중에서 **인접 씬과 겹치지 않게** 고르세요.

[출력 JSON 스키마 — 순수 JSON만 반환]
{{
  "hookLines": ["상단 훅 첫째 줄(12자 이내)", "상단 훅 둘째 줄(12자 이내)"],
  "scenes": [
    {{
      "id": "hook",
      "backdrop": "office",
      "mood": "puzzled",
      "palette": "water",
      "partnerPalette": "fire",
      "keyword": "짧은키워드",
      "keywordColor": "#ffe066",
      "text": "씬 1 나레이션 (20~35자 내외)"
    }},
    {{ "id": "empathy", "backdrop": "...", "mood": "curious", "palette": "water", "partnerPalette": "fire", "keyword": "...", "keywordColor": "#9be7ff", "text": "..." }},
    {{ "id": "secret", "backdrop": "garden", "mood": "curious", "palette": "water", "partnerPalette": null, "keyword": "MBTI × 사주", "keywordColor": "#7dffb0", "text": "..." }},
    {{ "id": "saju_deep", "backdrop": "garden", "mood": "happy", "palette": "water", "partnerPalette": "wood", "keyword": "...", "keywordColor": "#ffe066", "text": "..." }},
    {{ "id": "solution", "backdrop": "sunset", "mood": "joy", "palette": "water", "partnerPalette": null, "keyword": "...", "keywordColor": "#7dffb0", "text": "..." }},
    {{ "id": "share", "backdrop": "sky", "mood": "happy", "palette": "water", "partnerPalette": "fire", "keyword": "공감 공유", "keywordColor": "#ffb3d9", "text": "..." }},
    {{ "id": "cta", "backdrop": "sky", "mood": "joy", "palette": "water", "partnerPalette": "fire", "keyword": "내 타이밍은?", "keywordColor": "#ffe066", "text": "내 사주와 MBTI 궁합, 프로필 링크에서 무료로 확인해 보세요." }}
  ]
}}"""


def _extract_json_block(raw: str) -> Dict[str, Any]:
    txt = (raw or "").strip()
    m = re.search(r"```(?:json)?\s*(\{.*\})\s*```", txt, re.DOTALL)
    if m:
        txt = m.group(1)
    else:
        s = txt.find("{")
        e = txt.rfind("}")
        if s >= 0 and e > s:
            txt = txt[s : e + 1]
    return json.loads(txt)


def _generate_7scene_plan(
    title: str,
    category: str,
    thumb_lines: List[str],
    setting_and_cast: str = "",
    scene1_dialogue: str = "",
    scene2_dialogue: str = "",
    pinned_comment: str = "",
) -> Dict[str, Any]:
    prompt = _build_llm_prompt(
        title=title,
        category=category,
        thumb_lines=thumb_lines,
        setting_and_cast=setting_and_cast,
        scene1_dialogue=scene1_dialogue,
        scene2_dialogue=scene2_dialogue,
        pinned_comment=pinned_comment,
    )

    # 1. Try Gemini REST / SDK
    gem_key = os.getenv("GEMINI_API_KEY", "").strip()
    if gem_key:
        try:
            import requests

            url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={gem_key}"
            r = requests.post(
                url,
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"responseMimeType": "application/json", "temperature": 0.75},
                },
                timeout=45,
            )
            if r.ok:
                text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
                parsed = _extract_json_block(text)
                if isinstance(parsed.get("scenes"), list) and len(parsed["scenes"]) >= 5:
                    print("  ✅ Gemini 2.5 Flash 7씬 3D 대본 확장 완료")
                    return parsed
        except Exception as e:
            print(f"  [WARN] Gemini 대본 확장 실패(OpenAI 폴백 시도): {e}")

    # 2. Try OpenAI gpt-4o-mini
    oai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if oai_key:
        try:
            from openai import OpenAI

            client = OpenAI(api_key=oai_key)
            resp = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{"role": "user", "content": prompt}],
                response_format={"type": "json_object"},
                temperature=0.75,
            )
            parsed = _extract_json_block(resp.choices[0].message.content or "")
            if isinstance(parsed.get("scenes"), list) and len(parsed["scenes"]) >= 5:
                print("  ✅ OpenAI gpt-4o-mini 7씬 3D 대본 확장 완료")
                return parsed
        except Exception as e:
            print(f"  [WARN] OpenAI 대본 확장 실패(결정론적 폴백 사용): {e}")

    # 3. Deterministic fallback
    base_bg = _default_backdrop_for(category, setting_and_cast)
    return {
        "hookLines": thumb_lines[:2],
        "scenes": [
            {
                "id": "hook",
                "backdrop": base_bg,
                "mood": "puzzled",
                "palette": "water",
                "partnerPalette": "fire",
                "keyword": "진짜 이유",
                "keywordColor": "#ffe066",
                "text": f"{sanitize_narration(title)}, 다들 한 번쯤 겪어보셨죠?",
            },
            {
                "id": "empathy",
                "backdrop": base_bg,
                "mood": "curious",
                "palette": "water",
                "partnerPalette": "fire",
                "keyword": "말 못할 속마음",
                "keywordColor": "#9be7ff",
                "text": "겉으로는 웃고 넘겨도 속에서는 수십 번 생각이 오가곤 해요.",
            },
            {
                "id": "secret",
                "backdrop": "garden",
                "mood": "curious",
                "palette": "water",
                "partnerPalette": None,
                "keyword": "기질 차이",
                "keywordColor": "#7dffb0",
                "text": "사실 이건 성격 테스트뿐 아니라 타고난 사주 기질의 차이 때문이에요.",
            },
            {
                "id": "saju_deep",
                "backdrop": "garden",
                "mood": "happy",
                "palette": "water",
                "partnerPalette": "wood",
                "keyword": "MBTI × 사주",
                "keywordColor": "#ffe066",
                "text": "MBTI가 평소 반응 방식이라면, 사주는 마음이 흔들리는 포인트를 정확히 짚어주죠.",
            },
            {
                "id": "solution",
                "backdrop": "sunset",
                "mood": "joy",
                "palette": "water",
                "partnerPalette": None,
                "keyword": "해결 타이밍",
                "keywordColor": "#7dffb0",
                "text": "상대와 나의 기질 결을 먼저 알면 불필요한 오해도 훨씬 줄어들어요.",
            },
            {
                "id": "share",
                "backdrop": "sky",
                "mood": "happy",
                "palette": "water",
                "partnerPalette": "fire",
                "keyword": "친구 공유",
                "keywordColor": "#ffb3d9",
                "text": "딱 떠오르는 친구나 연인이 있다면 이 영상을 슬쩍 공유해 보세요.",
            },
            {
                "id": "cta",
                "backdrop": "sky",
                "mood": "joy",
                "palette": "water",
                "partnerPalette": "fire",
                "keyword": "내 타이밍은?",
                "keywordColor": "#ffe066",
                "text": "내 사주와 MBTI 궁합, 프로필 링크에서 무료로 확인해 보세요.",
            },
        ],
    }


def _norm_chars(text: str) -> str:
    return re.sub(r"[^0-9A-Za-z\uac00-\ud7a3]", "", text or "")


def _align_words_to_script(script_text: str, whisper_words: list, dur_s: float, gap: float = 0.20) -> List[Dict[str, Any]]:
    """대본 어절을 Whisper 실측 단어 타이밍에 문자 단위로 정렬한다.

    예전 구현은 어절을 글자 수 비례로 균등 분배해서 실제 발화 리듬(쉼표 휴지·강세)과 어긋났다.
    Whisper 단어의 시작/끝을 글자 단위로 펼친 뒤, 대본 글자와 SequenceMatcher로 앵커를 잡고
    매칭 안 된 구간은 선형 보간한다.
    """
    import difflib

    tokens = [tok for tok in script_text.strip().split() if tok]
    if not tokens:
        return []

    def _proportional() -> List[Dict[str, Any]]:
        if whisper_words:
            s0 = max(0.0, float(whisper_words[0].get("start", 0.0)))
            e0 = min(dur_s, float(whisper_words[-1].get("end", dur_s)))
        else:
            s0, e0 = 0.0, max(dur_s - gap, 0.5)
        span = max(e0 - s0, 0.5)
        total_chars = sum(max(len(t), 1) for t in tokens)
        out, cur = [], s0
        for tok in tokens:
            w_dur = span * (max(len(tok), 1) / total_chars)
            out.append({"w": tok, "s": round(cur, 3), "e": round(cur + w_dur, 3)})
            cur += w_dur
        return out

    # Whisper 글자 타임라인
    w_chars: List[str] = []
    w_s: List[float] = []
    w_e: List[float] = []
    for ww in whisper_words or []:
        txt = _norm_chars(str(ww.get("word", "")))
        if not txt:
            continue
        st = float(ww.get("start", 0.0))
        en = max(float(ww.get("end", st)), st + 0.02)
        step = (en - st) / len(txt)
        for k, ch in enumerate(txt):
            w_chars.append(ch)
            w_s.append(st + step * k)
            w_e.append(st + step * (k + 1))
    if len(w_chars) < 2:
        return _proportional()

    # 대본 글자 (어절별 [시작,끝) 인덱스)
    s_chars: List[str] = []
    spans: List[tuple] = []
    for tok in tokens:
        n = _norm_chars(tok)
        spans.append((len(s_chars), len(s_chars) + len(n)))
        s_chars.extend(list(n))
    if not s_chars:
        return _proportional()

    ns, nw = len(s_chars), len(w_chars)
    sm = difflib.SequenceMatcher(None, s_chars, w_chars, autojunk=False)
    anchors = {0: 0.0, ns: float(nw)}
    for blk in sm.get_matching_blocks():
        for k in range(blk.size):
            anchors[blk.a + k] = float(blk.b + k)
    keys = sorted(anchors)
    mapped = [0.0] * (ns + 1)
    ki = 0
    for i in range(ns + 1):
        while ki + 1 < len(keys) and keys[ki + 1] <= i:
            ki += 1
        k0 = keys[ki]
        k1 = keys[ki + 1] if ki + 1 < len(keys) else k0
        if i == k0 or k1 == k0:
            mapped[i] = anchors[k0]
        else:
            mapped[i] = anchors[k0] + (anchors[k1] - anchors[k0]) * (i - k0) / (k1 - k0)

    def t_at(idx_f: float, end: bool) -> float:
        i = min(max(int(idx_f), 0), nw - 1)
        return w_e[i] if end else w_s[i]

    out: List[Dict[str, Any]] = []
    prev_e = max(0.0, w_s[0])
    for tok, (i0, i1) in zip(tokens, spans):
        if i1 <= i0:  # 문장부호만 있는 토큰
            st = prev_e
            en = prev_e + 0.05
        else:
            st = t_at(mapped[i0], end=False)
            en = t_at(max(mapped[i1] - 1, mapped[i0]), end=True)
        st = max(st, prev_e)
        en = max(en, st + 0.06)
        out.append({"w": tok, "s": st, "e": en})
        prev_e = en
    # 어절 사이 작은 틈은 다음 어절 시작에 붙여 깜빡임을 없앤다(0.22s 이상 쉼은 보존)
    for i in range(len(out) - 1):
        gap_s = out[i + 1]["s"] - out[i]["e"]
        if 0 < gap_s < 0.22:
            out[i]["e"] = out[i + 1]["s"]
    end_cap = max(dur_s - 0.02, out[-1]["s"] + 0.06)
    for o in out:
        o["s"] = round(min(o["s"], end_cap), 3)
        o["e"] = round(min(max(o["e"], o["s"] + 0.05), end_cap), 3)
    return enforce_min_word_duration(out)


def enforce_min_word_duration(words: List[Dict[str, Any]], per_char: float = 0.075) -> List[Dict[str, Any]]:
    """Whisper가 짧은 어절을 0.05초대로 뭉개는 경우(자막 깜빡임/싱크 어긋남)를 이웃 어절에서 시간을 빌려 보정한다."""
    n = len(words)

    def need(i: int) -> float:
        return per_char * max(len(_norm_chars(words[i]["w"])), 1)

    for _ in range(2):
        for i in range(n):
            dur = words[i]["e"] - words[i]["s"]
            lack = need(i) - dur
            if lack <= 0:
                continue
            if i + 1 < n and abs(words[i]["e"] - words[i + 1]["s"]) < 1e-6:
                slack = (words[i + 1]["e"] - words[i + 1]["s"]) - need(i + 1)
                take = min(lack, max(slack, 0.0))
                if take > 0:
                    words[i]["e"] = round(words[i]["e"] + take, 3)
                    words[i + 1]["s"] = round(words[i + 1]["s"] + take, 3)
                    lack -= take
            if lack > 0 and i > 0 and abs(words[i]["s"] - words[i - 1]["e"]) < 1e-6:
                slack = (words[i - 1]["e"] - words[i - 1]["s"]) - need(i - 1)
                take = min(lack, max(slack, 0.0))
                if take > 0:
                    words[i]["s"] = round(words[i]["s"] - take, 3)
                    words[i - 1]["e"] = round(words[i - 1]["e"] - take, 3)
                    lack -= take
            if lack > 0:
                # 이웃이 맞닿아 있지 않다면(휴지 존재) 뒤쪽 휴지로 늘린다
                nxt = words[i + 1]["s"] if i + 1 < n else words[i]["e"] + lack
                words[i]["e"] = round(min(words[i]["e"] + lack, nxt), 3)
    return words


# ---------------------------------------------------------------------------
# 연출(카메라/동작/이펙트) 자동 배정 — 인접 씬 반복 금지, 역할(id)별 기본 연기
# ---------------------------------------------------------------------------
_ROLE_DIRECTION = {
    "hook": ("surprise", "push", "question"),
    "empathy": ("think", "orbitL", "dots"),
    "secret": ("point", "close", "spark"),
    "saju_deep": ("nod", "orbitR", "drop"),
    "solution": ("cheer", "low", "heart"),
    "share": ("lean", "wide", "heart"),
    "cta": ("cheer", "high", "spark"),
}
_ACTION_POOL = ["think", "shrug", "point", "nod", "lean", "sway", "surprise", "cheer", "facepalm"]
_CAM_POOL = ["orbitL", "orbitR", "close", "low", "wide", "push", "high"]
_EFFECT_POOL = ["question", "spark", "dots", "heart", "drop", "exclaim", "none"]
_VALID_ACTIONS = set(_ACTION_POOL) | {"idle", "walk"}
_VALID_CAMS = set(_CAM_POOL) | {"front"}
_VALID_EFFECTS = set(_EFFECT_POOL)
_ALL_BACKDROPS = ["cafe", "office", "garden", "sunset", "mint", "sky", "ocean"]


def _pick_distinct(preferred: Optional[str], pool: List[str], prev: Optional[str], used: List[str], valid: set) -> str:
    """preferred가 유효하고 직전 씬과 다르면 사용, 아니면 아직 덜 쓰인 후보를 고른다."""
    if preferred in valid and preferred != prev:
        return str(preferred)
    for cand in sorted(pool, key=lambda c: used.count(c)):
        if cand != prev:
            return cand
    return pool[0]


def _assign_direction(scenes: List[Dict[str, Any]]) -> None:
    acts: List[str] = []
    cams: List[str] = []
    effs: List[str] = []
    for i, sc in enumerate(scenes):
        role = _ROLE_DIRECTION.get(str(sc.get("id")), (None, None, None))
        want_a = sc.get("action") if sc.get("action") in _VALID_ACTIONS else role[0]
        want_c = sc.get("camera") if sc.get("camera") in _VALID_CAMS else role[1]
        want_e = sc.get("effect") if sc.get("effect") in _VALID_EFFECTS else role[2]
        sc["action"] = _pick_distinct(want_a, _ACTION_POOL, acts[-1] if acts else None, acts, _VALID_ACTIONS)
        sc["camera"] = _pick_distinct(want_c, _CAM_POOL, cams[-1] if cams else None, cams, _VALID_CAMS)
        sc["effect"] = _pick_distinct(want_e, _EFFECT_POOL, effs[-1] if effs else None, effs, _VALID_EFFECTS)
        acts.append(sc["action"])
        cams.append(sc["camera"])
        effs.append(sc["effect"])
    # 같은 배경이 3연속이면 가운데 씬 배경을 바꿔 시각 단조로움을 막는다
    for i in range(1, len(scenes) - 1):
        if scenes[i - 1]["backdrop"] == scenes[i]["backdrop"] == scenes[i + 1]["backdrop"]:
            for cand in _ALL_BACKDROPS:
                if cand != scenes[i]["backdrop"]:
                    scenes[i]["backdrop"] = cand
                    break


_GAN_LABEL = {
    "갑": "큰 나무", "을": "덩굴 꽃", "병": "태양", "정": "촛불", "무": "큰 산",
    "기": "논밭", "경": "바위 도끼", "신": "보석", "임": "큰 강물", "계": "이슬비",
}
_GAN_PALETTE = {"갑": "wood", "을": "wood", "병": "fire", "정": "fire", "임": "water", "계": "water"}


def _detect_hero(title: str) -> Dict[str, str]:
    m = re.search(r"([갑을병정무기경신임계])(?:[목화토금수])?\s*일간", title or "")
    if not m:
        return {}
    gan = m.group(1)
    elem = {"갑": "목", "을": "목", "병": "화", "정": "화", "무": "토", "기": "토", "경": "금", "신": "금", "임": "수", "계": "수"}[gan]
    return {"tag": f"{gan}{elem} 일간", "label": _GAN_LABEL.get(gan, ""), "gan": gan}


# 나레이션은 남성 목소리로 고정 (2026-12-08 사용자 요청). 바꾸려면 환경변수 NARRATOR_VOICE.
NARRATOR_VOICE = os.getenv("NARRATOR_VOICE", "").strip() or "onyx"


def _synthesize_tts_and_timeline(scenes_raw: List[Dict[str, Any]], ffmpeg_bin: str) -> tuple[Path, float, List[Dict[str, Any]]]:
    oai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not oai_key:
        raise RuntimeError("OPENAI_API_KEY가 필요합니다 (3D 복셀 한국어 TTS + Whisper 타임스탬프).")

    from openai import OpenAI

    client = OpenAI(api_key=oai_key)
    ffprobe_bin = _ffprobe_bin(ffmpeg_bin)
    tmp_dir = MOTION_ROOT / "out" / "tts_auto"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    gap = 0.20

    valid_backdrops = set(_ALL_BACKDROPS)
    valid_moods = {"happy", "puzzled", "curious", "tired", "joy"}
    valid_palettes = {"water", "fire", "wood"}

    t = 0.0
    scenes_out: List[Dict[str, Any]] = []
    parts: List[Path] = []

    for i, sc in enumerate(scenes_raw):
        text = _clean_narration(sc.get("text", ""))
        if not text:
            continue
        raw_mp3 = tmp_dir / f"{i:02d}_raw.mp3"
        wav = tmp_dir / f"{i:02d}.wav"

        with client.audio.speech.with_streaming_response.create(
            model="gpt-4o-mini-tts",
            voice=NARRATOR_VOICE,
            input=text,
            instructions=(
                "Speak as a young adult MALE narrator with a warm, friendly mid-low male voice, in natural Seoul Korean, "
                "like a guy telling a funny story to a friend in short-form video. Clear enunciation, lively pace. "
                "Always keep the same male voice; never sound female."
            ),
        ) as resp:
            resp.stream_to_file(str(raw_mp3))

        subprocess.run(
            [
                ffmpeg_bin, "-v", "error", "-y", "-i", str(raw_mp3),
                "-af",
                f"atempo=1.10,silenceremove=start_periods=1:start_threshold=-40dB,areverse,"
                f"silenceremove=start_periods=1:start_threshold=-40dB,areverse,loudnorm=I=-17:TP=-1.5:LRA=9,apad=pad_dur={gap:.2f}",
                "-ar", "48000", "-ac", "1", str(wav),
            ],
            check=True,
        )
        d = _probe_dur(ffprobe_bin, wav)

        with open(wav, "rb") as af:
            tr = client.audio.transcriptions.create(
                model="whisper-1",
                file=af,
                language="ko",
                response_format="verbose_json",
                timestamp_granularities=["word"],
            )
        wdata = tr.model_dump() if hasattr(tr, "model_dump") else dict(tr)
        rel_words = _align_words_to_script(text, wdata.get("words") or [], d, gap=gap)
        abs_words = [{"w": w["w"], "s": round(w["s"] + t, 3), "e": round(w["e"] + t, 3)} for w in rel_words]

        bd = sc.get("backdrop", "cafe")
        if bd not in valid_backdrops:
            bd = "cafe"
        md = sc.get("mood", "happy")
        if md not in valid_moods:
            md = "happy"
        pal = sc.get("palette", "water")
        if pal not in valid_palettes:
            pal = "water"
        pp = sc.get("partnerPalette")
        if pp not in valid_palettes:
            pp = None

        scenes_out.append(
            {
                "id": str(sc.get("id") or f"scene_{i+1}"),
                "backdrop": bd,
                "mood": md,
                "palette": pal,
                "partnerPalette": pp,
                "keyword": sanitize_title(str(sc.get("keyword") or "")),
                "keywordColor": str(sc.get("keywordColor") or "#ffe066"),
                "action": sc.get("action"),
                "camera": sc.get("camera"),
                "effect": sc.get("effect"),
                "text": text,
                "start": round(t, 3),
                "end": round(t + d, 3),
                "words": abs_words,
            }
        )
        parts.append(wav)
        print(f"  [TTS] {i:02d} {scenes_out[-1]['id']:11s} {t:5.2f}..{t+d:5.2f} ({d:.2f}s)")
        t += d

    if not parts:
        raise RuntimeError("TTS 생성된 씬이 없습니다.")
    _assign_direction(scenes_out)

    lst = tmp_dir / "list.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
    out_wav = MOTION_ROOT / "public" / "audio" / "voice_auto.wav"
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [ffmpeg_bin, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(out_wav)],
        check=True,
    )
    return out_wav, round(t + 0.5, 3), scenes_out


def _run_ffmpeg_qa(ffmpeg_bin: str, video_path: Path) -> Dict[str, Any]:
    bd = subprocess.run(
        [ffmpeg_bin, "-i", str(video_path), "-vf", "blackdetect=d=0.1:pix_th=0.10", "-an", "-f", "null", "NUL" if sys.platform == "win32" else "/dev/null"],
        capture_output=True, text=True,
    )
    blacks = [ln.strip() for ln in (bd.stderr or "").splitlines() if "black_start:" in ln]

    vd = subprocess.run(
        [ffmpeg_bin, "-i", str(video_path), "-af", "volumedetect", "-vn", "-f", "null", "NUL" if sys.platform == "win32" else "/dev/null"],
        capture_output=True, text=True,
    )
    mean_m = re.search(r"mean_volume:\s*([-\d.]+)\s*dB", vd.stderr or "")
    max_m = re.search(r"max_volume:\s*([-\d.]+)\s*dB", vd.stderr or "")
    return {
        "black_segments": blacks,
        "mean_volume_db": float(mean_m.group(1)) if mean_m else None,
        "max_volume_db": float(max_m.group(1)) if max_m else None,
    }


def _npx_bin() -> str:
    found = shutil.which("npx")
    if found:
        return found
    return "npx.cmd" if sys.platform == "win32" else "npx"


def run_voxel_3d_pipeline(
    sheet_row: Optional[ScheduledReelRow] = None,
    topic: str = "",
    series: str = "MBTI",
    mbti: str = "",
    title_override: str = "",
    upload_gdrive: bool = True,
    publish_insta: bool = True,
    publish_youtube: bool = True,
    youtube_schedule_kst: Optional[str] = "18:30",
    publish_gate=None,
) -> Dict[str, Any]:
    """자체 제작 밝은 3D 복셀 숏폼 + 3D 복셀 커버를 생성해 배포합니다."""
    ffmpeg_bin = get_ffmpeg_path() or "ffmpeg"

    if sheet_row is not None:
        episode_id = sheet_row.episode_id or f"ROW{sheet_row.row_number}"
        category = sheet_row.category or series or "MBTI × 사주"
        raw_title = title_override or sheet_row.hook_title or " / ".join(sheet_row.thumb_lines)
        title = sanitize_title(raw_title)
        thumb_lines = [sanitize_title(x) for x in sheet_row.thumb_lines if sanitize_title(x)] or _split_two_lines(title)
        setting_and_cast = sheet_row.setting_and_cast
        scene1_dialogue = sheet_row.scene1_dialogue
        scene2_dialogue = sheet_row.scene2_dialogue
        raw_caption = sheet_row.caption or ""
        pinned_comment = sheet_row.pinned_comment or ""
    else:
        episode_id = "AUTO"
        category = series or "MBTI × 사주"
        title = sanitize_title(title_override or topic or "성격은 그대로인데 왜 매년 운이 다를까?")
        thumb_lines = _split_two_lines(title)
        setting_and_cast = ""
        scene1_dialogue = ""
        scene2_dialogue = ""
        raw_caption = ""
        pinned_comment = ""

    print("\n" + "=" * 65)
    print(f"🧊 [3D VOXEL PIPELINE] 자체 제작 밝은 3D 복셀 엔진 시작 [{episode_id}]")
    print(f"📌 제목: {title}")
    print(f"🖼️ 썸네일 2줄: {' / '.join(thumb_lines)} (카테고리: {category})")
    print("=" * 65)

    # 1. 7씬 대본 확장
    print("\n[1/6] 🧠 7씬 3D 복셀 대본 생성 중...")
    plan = _generate_7scene_plan(
        title=title,
        category=category,
        thumb_lines=thumb_lines,
        setting_and_cast=setting_and_cast,
        scene1_dialogue=scene1_dialogue,
        scene2_dialogue=scene2_dialogue,
        pinned_comment=pinned_comment,
    )
    hook_lines = [sanitize_title(x) for x in (plan.get("hookLines") or []) if sanitize_title(x)]
    if not hook_lines:
        hook_lines = thumb_lines[:2]

    # 2. TTS + Whisper 단어 타임라인 생성
    print("\n[2/6] 🎙️ 한국어 TTS 합성 및 Whisper 단어 싱크 생성 중...")
    voice_wav, total_duration, scenes = _synthesize_tts_and_timeline(plan["scenes"], ffmpeg_bin)

    default_bg = _default_backdrop_for(category, setting_and_cast)
    cover_backdrop = scenes[0]["backdrop"] if scenes else default_bg
    cover_palette = scenes[0]["palette"] if scenes else "water"
    cover_partner = scenes[0].get("partnerPalette")
    if cover_partner is None and cover_backdrop in ("cafe", "office", "mint", "sunset"):
        cover_partner = "fire"

    hero = _detect_hero(title) or _detect_hero(" ".join(thumb_lines))
    if hero:
        gan_pal = _GAN_PALETTE.get(hero["gan"])
        if gan_pal:
            for sc in scenes:
                sc["palette"] = gan_pal
        if hero["gan"] in ("임", "계"):
            # 물 일간은 바다 배경을 핵심 씬(훅/사주 풀이)에 고정해 주제-비주얼 일관성을 맞춘다
            for sc in scenes:
                if sc["id"] in ("hook", "saju_deep"):
                    sc["backdrop"] = "ocean"
            cover_palette = gan_pal

    badge_category = re.sub(r"^\s*\[[^\]]*\]\s*", "", category) or "오늘의 주제"  # 시트 카테고리 접두사([V] 등) 제거
    spec = {
        "id": episode_id,
        "heroTag": hero.get("tag", ""),
        "heroLabel": hero.get("label", ""),
        "category": category,
        "title": title,
        "hookLines": hook_lines[:2],
        "coverBadge": f"MBTI × 사주 · {badge_category}",
        "coverTitleLines": thumb_lines[:2],
        "coverBackdrop": cover_backdrop,
        "coverPalette": cover_palette,
        "coverPartnerPalette": cover_partner,
        "audioFile": "audio/voice_auto.wav",
        "duration": total_duration,
        "scenes": scenes,
    }
    active_json = MOTION_ROOT / "data" / "active_voxel_reel.json"
    active_json.write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"  ✅ {active_json.name} 저장 완료 ({total_duration:.2f}s, {len(scenes)}씬)")

    # 3. Remotion + Three.js 썸네일 커버 & 본 영상 렌더링
    out_dir = MOTION_ROOT / "out"
    out_dir.mkdir(parents=True, exist_ok=True)
    cover_path = out_dir / "auto_voxel_cover.jpg"
    video_path = out_dir / "auto_voxel_reel.mp4"

    gl_backend = os.getenv("REMOTION_GL", "").strip()
    if not gl_backend:
        gl_backend = "swiftshader" if (sys.platform != "win32" or os.getenv("GITHUB_ACTIONS") == "true") else "angle"
    concurrency = os.getenv("REMOTION_CONCURRENCY", "").strip() or ("2" if os.getenv("GITHUB_ACTIONS") == "true" else "4")
    npx = _npx_bin()

    print(f"\n[3/6] 🎨 3D 복셀 썸네일 커버 및 본 영상 렌더링 중 (--gl={gl_backend}, concurrency={concurrency})...")
    subprocess.run(
        [
            npx, "remotion", "still", "src/index.ts", "DynamicThreeVoxelCover",
            str(cover_path), "--image-format=jpeg", "--jpeg-quality=95", f"--gl={gl_backend}",
        ],
        cwd=str(MOTION_ROOT),
        check=True,
    )
    print(f"  ✅ 3D 썸네일 커버 생성: {cover_path}")

    subprocess.run(
        [
            npx, "remotion", "render", "src/index.ts", "DynamicThreeVoxelReel",
            str(video_path), f"--gl={gl_backend}", f"--concurrency={concurrency}",
        ],
        cwd=str(MOTION_ROOT),
        check=True,
    )
    print(f"  ✅ 3D 복셀 본 영상 렌더링 완료: {video_path}")

    # 4. FFmpeg QA
    print("\n[4/6] 🔍 FFmpeg 품질 검수 중 (blackdetect / volumedetect)...")
    qa = _run_ffmpeg_qa(ffmpeg_bin, video_path)
    print(f"  📊 QA 결과: black_segments={len(qa['black_segments'])}, mean={qa['mean_volume_db']}dB, max={qa['max_volume_db']}dB")

    # 캡션 정제 & 저장
    ig_caption = _clean_caption_ig(raw_caption, title)
    caption_path = out_dir / "auto_voxel_caption.txt"
    caption_path.write_text(ig_caption, encoding="utf-8")

    # 5. Google Drive 보관
    drive_result: Dict[str, Any] = {}
    if upload_gdrive:
        print("\n[5/6] ☁️ Google Drive 보관 업로드 시도...")
        try:
            drive_result = upload_reels_assets_to_drive(
                video_path=video_path,
                caption_path=caption_path,
                metadata_path=active_json,
                custom_folder_name=f"3D_{episode_id}_{title[:15].strip()}",
            )
        except Exception as e:
            print(f"  [WARN] Google Drive 업로드 건너뜀: {e}")
            drive_result = {"error": str(e)}

    # 게시 시각 가드 확인
    insta_result: Dict[str, Any] = {}
    youtube_result: Dict[str, Any] = {}
    if publish_gate and (publish_insta or publish_youtube):
        if not publish_gate():
            reason = "게시 게이트 차단 (허용 시간대 밖)"
            print(f"\n⛔ {reason}. 영상만 생성하고 종료합니다.")
            if publish_insta:
                insta_result = {"skipped": True, "reason": reason}
                publish_insta = False
            if publish_youtube:
                youtube_result = {"skipped": True, "reason": reason}
                publish_youtube = False

    # 6. Instagram Reels & YouTube Shorts 게시
    if publish_insta:
        print("\n[6/6] 📸 Instagram 릴스 게시 시도 (3D 복셀 커버 포함)...")
        vid_res = media_host.upload_public(video_path, kind="video", folder="reels_3d_voxel")
        cov_res = media_host.upload_public(cover_path, kind="image", folder="reels_3d_voxel_cover")
        video_url = vid_res.get("url", "")
        cover_url = cov_res.get("url")
        if video_url:
            insta_result = publish_reel_to_instagram(
                video_url=video_url,
                caption=ig_caption,
                cover_url=cover_url,
            )
            if insta_result.get("id"):
                variant = {
                    "engine": "voxel_3d",
                    "episode_id": episode_id,
                    "scenes": len(scenes),
                    "duration_s": total_duration,
                    "cta_kind": detect_cta_kind([], default=infer_cta_kind(series, title)),
                }
                variant.update(classify_hook(title))
                record_post(
                    insta_result["id"],
                    "reel",
                    series=category,
                    mbti=mbti,
                    topic=topic or title,
                    title=title,
                    hook=hook_lines[0],
                    permalink=insta_result.get("link", ""),
                    variant=variant,
                )
        else:
            insta_result = {"error": vid_res.get("error", "Cloudinary 업로드 실패")}

    if publish_youtube:
        print("\n[6/6] ▶️ YouTube Shorts 업로드 시도...")
        if os.getenv("YOUTUBE_REFRESH_TOKEN"):
            try:
                youtube_result = upload_shorts_to_youtube(
                    video_path=video_path,
                    title=title,
                    description=adapt_caption_for_youtube(
                        ig_caption,
                        service_key=(sheet_row.service_key if sheet_row is not None else ""),
                        episode_id=episode_id,
                    ),
                    scheduled_time_kst=youtube_schedule_kst,
                )
            except Exception as e:
                youtube_result = {"error": str(e)}
        else:
            youtube_result = {"skipped": True, "reason": "YOUTUBE_REFRESH_TOKEN not set"}

    # 시트 상태 업데이트 (실제 게시가 한 군데 이상 성공했을 때)
    if sheet_row is not None and (insta_result.get("link") or youtube_result.get("link")):
        mark_reel_row_published(
            sheet_row,
            insta_link=insta_result.get("link", ""),
            youtube_link=youtube_result.get("link", ""),
            local_file=video_path.name,
        )

    return {
        "engine": "voxel_3d",
        "episode_id": episode_id,
        "title": title,
        "video_path": str(video_path),
        "cover_path": str(cover_path),
        "total_duration": total_duration,
        "qa": qa,
        "gdrive": drive_result,
        "instagram": insta_result,
        "youtube": youtube_result,
    }
