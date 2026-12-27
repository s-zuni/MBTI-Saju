"""네이버 블로그용 주제 맞춤형 일러스트/그림 생성기 (텍스트 카드 대체).

원칙:
- 글자·한자·워터마크 없는 따뜻한 에디토리얼 수채화/과슈풍 일러스트(1:1 정사각형, 1024x1024).
- 우선순위:
  1. Pollinations FLUX.1 (무료, 별도 과금 없음, 검증 완료)
  2. Gemini 2.5 Flash Image / Vertex Imagen (ALLOW_GEMINI_MEDIA_API=true 일 때만)
  3. OpenAI gpt-image-1 (ALLOW_OPENAI_IMAGE_API=true 일 때만)
  4. 모두 실패 시 오행 컬러 팔레트 기반의 미니멀 감성 오브제 그래픽 폴백 (검은 텍스트 카드 사용 안 함)
"""
from __future__ import annotations

import base64
import hashlib
import os
import re
import time
from io import BytesIO
from pathlib import Path
from typing import Optional

import requests
from PIL import Image, ImageDraw, ImageOps

STYLE_SUFFIX = (
    "warm Korean editorial gouache and watercolor illustration, soft natural daylight, "
    "clean cozy storybook aesthetic, gentle paper texture, square composition, balanced framing, "
    "no text, no letters, no Korean characters, no Chinese characters, no numbers, no watermark, no logo, no signature"
)

# 키워드/오행별 기본 장면 매핑 (LLM이 image_prompt를 주지 않았을 때 폴백)
_ELEMENT_SCENES = {
    "갑목": "tall graceful pine tree standing in golden morning sunlight along a quiet forest path",
    "을목": "delicate ivy vines and blooming daisies growing gently between sunlit mossy stones beside a cafe window",
    "병화": "radiant warm morning sunbeams shining into an airy terrace filled with golden marigolds",
    "정화": "cozy glowing candle lantern beside a quiet window under soft crescent moonlight",
    "무토": "peaceful rolling sunlit mountain range veiled in soft misty cream clouds",
    "기토": "lush terraced herb garden with terracotta pots under soft warm spring light",
    "경금": "crisp morning dew resting on sleek dark river stones beside a sculpted stone arch",
    "신금": "delicate crystal prism and pearl resting on cream linen casting soft rainbow reflections",
    "임수": "wide shimmering river winding gently through misty pastel hills under an open dawn sky",
    "계수": "glistening morning dewdrops on soft lotus leaves over a serene calm pond",
}

_ELEMENT_PALETTES = {
    "목": ((236, 244, 234), (112, 152, 118), (218, 198, 154)),
    "화": ((252, 239, 228), (219, 134, 96), (242, 200, 118)),
    "토": ((245, 238, 226), (176, 146, 108), (199, 178, 144)),
    "금": ((236, 240, 244), (132, 148, 166), (208, 194, 166)),
    "수": ((228, 238, 246), (92, 134, 168), (186, 208, 224)),
}

_TOPIC_FALLBACKS = [
    (("연애", "사랑", "짝사랑", "재회", "썸"), "two pastel ceramic tea cups beside blooming peach blossoms on a sunlit cafe table"),
    (("궁합", "커플", "관계", "갈등"), "two harmonious botanical branches meeting warmly under soft golden afternoon light"),
    (("재물", "돈", "저축", "수입"), "warm sunlit wooden study desk with a ceramic coin jar, linen ledger, and sprouting plant"),
    (("직업", "이직", "창업", "커리어", "적성"), "open wooden doorway leading to a bright sunlit tree-lined avenue in morning breeze"),
    (("타로", "별", "자미두수"), "soft cream linen table with minimalist illustrated moon-and-sun card backs and dried flowers"),
    (("정미년", "신년", "새해", "입춘", "운세"), "glowing warm paper lantern beside early spring plum blossoms and golden morning clouds"),
    (("성격", "특징", "매력", "장점"), "sunlit reading nook with open linen notebook, wildflowers in a glass vase, and warm teacup"),
    (("팁", "조언", "방법", "습관", "실천"), "calm morning desk with a blooming potted plant, open journal, and warm rays of sunlight"),
]


def _korean_to_element(text: str) -> str:
    for stem, el in (("갑목", "목"), ("을목", "목"), ("병화", "화"), ("정화", "화"),
                     ("무토", "토"), ("기토", "토"), ("경금", "금"), ("신금", "금"),
                     ("임수", "수"), ("계수", "수")):
        if stem in (text or ""):
            return el
    return "토"


def _strip_korean(text: str) -> str:
    cleaned = re.sub(r"[가-힣\u4e00-\u9fff]+", " ", str(text or ""))
    return re.sub(r"\s+", " ", cleaned).strip()


def derive_illustration_prompt(
    keyword: str,
    heading: str = "",
    llm_prompt: str = "",
    visual_concept: str = "",
    section_idx: int = 0,
) -> str:
    """주제·소제목에 맞는 영문 일러스트 프롬프트를 결정한다."""
    candidate = _strip_korean(llm_prompt)
    if len(candidate) >= 24:
        return f"{candidate}, {STYLE_SUFFIX}"

    if section_idx == 0:
        concept = _strip_korean(visual_concept)
        if len(concept) >= 24:
            return f"{concept}, {STYLE_SUFFIX}"

    combined = f"{heading} {keyword}"
    base = ""
    for keys, scene in _TOPIC_FALLBACKS:
        if any(k in heading for k in keys):
            base = scene
            break
    if not base:
        for stem, scene in _ELEMENT_SCENES.items():
            if stem in combined:
                base = scene
                break
    if not base:
        for keys, scene in _TOPIC_FALLBACKS:
            if any(k in keyword for k in keys):
                base = scene
                break
    if not base:
        base = "peaceful Korean cafe window with potted botanical plant, warm teacup, and open notebook in morning light"

    moods = [
        "soft morning sunlight, airy serene mood",
        "warm afternoon golden hour, cozy peaceful mood",
        "pastel twilight calm, reflective poetic mood",
        "fresh spring breeze, uplifting gentle mood",
        "quiet sunlit garden atmosphere, balanced calm mood",
        "warm amber indoor glow, comforting intimate mood",
    ]
    mood = moods[section_idx % len(moods)]
    return f"{base}, {mood}, {STYLE_SUFFIX}"


def _make_seed(key: str) -> int:
    return int(hashlib.md5(key.encode("utf-8")).hexdigest()[:8], 16) % 2147483647


def _save_square_jpg(raw_bytes: bytes, output_path: Path, size: int = 1024) -> bool:
    try:
        with Image.open(BytesIO(raw_bytes)) as im:
            rgb = im.convert("RGB")
            sq = ImageOps.fit(rgb, (size, size), method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
            output_path.parent.mkdir(parents=True, exist_ok=True)
            sq.save(output_path, "JPEG", quality=92)
        return output_path.is_file() and output_path.stat().st_size > 10000
    except Exception as e:  # noqa: BLE001
        print(f"    [WARN] 이미지 저장 실패: {e}")
        return False


_LAST_POLL_TS = 0.0


def _gen_pollinations(prompt: str, output_path: Path, seed: int, retries: int = 3) -> bool:
    """Pollinations FLUX.1 생성. 무료 티어 제한(45초/1장)을 자동 대기해 처리하고, API 키가 있으면 즉시 호출."""
    global _LAST_POLL_TS
    api_key = os.getenv("POLLINATIONS_API_KEY", "").strip()
    min_interval = 0.0 if api_key else float(os.getenv("POLLINATIONS_MIN_INTERVAL_SEC", "46"))
    encoded = requests.utils.quote(prompt)
    url = f"https://image.pollinations.ai/prompt/{encoded}?width=1024&height=1024&nologo=true&model=flux&seed={seed}"
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}

    for attempt in range(1, retries + 1):
        elapsed = time.monotonic() - _LAST_POLL_TS
        if min_interval > 0 and _LAST_POLL_TS > 0 and elapsed < min_interval:
            wait_s = min_interval - elapsed
            print(f"    [WAIT] Pollinations 무료 한도 보호 대기 {wait_s:.0f}s...")
            time.sleep(wait_s)
        try:
            _LAST_POLL_TS = time.monotonic()
            r = requests.get(url, headers=headers, timeout=60)
            ctype = (r.headers.get("content-type") or "").lower()
            if r.status_code == 200 and "image" in ctype and len(r.content) > 10000:
                if _save_square_jpg(r.content, output_path):
                    return True
            if r.status_code in (402, 429):
                m = re.search(r"retry after\s+(\d+)\s*s", r.text or "", re.I)
                wait_s = int(m.group(1)) + 2 if m else 47
                if attempt < retries and wait_s <= 90:
                    print(f"    [WAIT] Pollinations 무료 쿨다운 {wait_s}s 후 재시도 ({attempt}/{retries})...")
                    time.sleep(wait_s)
                    continue
                print(f"    [WARN] Pollinations 한도 도달 (code={r.status_code}): {r.text[:140]}")
                break
            if r.status_code == 503 and attempt < retries:
                print(f"    [WAIT] Pollinations 503 일시 혼잡, 12s 후 재시도 ({attempt}/{retries})...")
                time.sleep(12)
                continue
            print(f"    [WARN] Pollinations 응답 비정상 ({attempt}/{retries}): code={r.status_code}, len={len(r.content)}")
            if r.status_code in (401, 403):
                break
        except Exception as e:  # noqa: BLE001
            print(f"    [WARN] Pollinations 실패 ({attempt}/{retries}): {e}")
            if attempt < retries:
                time.sleep(3 * attempt)
    return False


def _gen_gemini(prompt: str, output_path: Path) -> bool:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return False
    try:
        from google import genai
        from google.genai import types

        model = os.getenv("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image")
        client = genai.Client(api_key=api_key)
        resp = client.models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_modalities=["IMAGE"],
                image_config=types.ImageConfig(aspect_ratio="1:1"),
            ),
        )
        for cand in getattr(resp, "candidates", None) or []:
            for part in getattr(cand.content, "parts", None) or []:
                d = getattr(part, "inline_data", None)
                if d and d.data and len(d.data) > 10000:
                    return _save_square_jpg(d.data, output_path)
    except Exception as e:  # noqa: BLE001
        print(f"    [WARN] Gemini 이미지 생성 건너뜀: {str(e)[:140]}")
    return False


def _gen_openai(prompt: str, output_path: Path) -> bool:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        return False
    try:
        r = requests.post(
            "https://api.openai.com/v1/images/generations",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={"model": os.getenv("OPENAI_IMAGE_MODEL", "gpt-image-1"), "prompt": prompt, "size": "1024x1024", "n": 1},
            timeout=60,
        )
        if not r.ok:
            print(f"    [WARN] OpenAI 이미지 실패: HTTP {r.status_code}")
            return False
        item = (r.json().get("data") or [{}])[0]
        if item.get("b64_json"):
            return _save_square_jpg(base64.b64decode(item["b64_json"]), output_path)
        if item.get("url"):
            img_r = requests.get(item["url"], timeout=30)
            if img_r.ok:
                return _save_square_jpg(img_r.content, output_path)
    except Exception as e:  # noqa: BLE001
        print(f"    [WARN] OpenAI 이미지 실패: {str(e)[:140]}")
    return False


def _gen_soft_botanical_fallback(keyword: str, output_path: Path, variant: int = 0) -> bool:
    """네트워크 이미지 엔진이 모두 실패할 때만 사용하는 부드러운 감성 일러스트(텍스트 없음)."""
    el = _korean_to_element(keyword)
    bg, main_c, acc_c = _ELEMENT_PALETTES.get(el, _ELEMENT_PALETTES["토"])
    size = 1024
    img = Image.new("RGB", (size, size), bg)
    d = ImageDraw.Draw(img)

    # 부드러운 배경 그라데이션
    for y in range(size):
        t = y / size
        r = int(bg[0] * (1 - 0.1 * t) + acc_c[0] * 0.1 * t)
        g = int(bg[1] * (1 - 0.1 * t) + acc_c[1] * 0.1 * t)
        b = int(bg[2] * (1 - 0.1 * t) + acc_c[2] * 0.1 * t)
        d.line([(0, y), (size, y)], fill=(r, g, b))

    # 미니멀 아치 + 태양/달 + 언덕 + 잎사귀
    d.rounded_rectangle([180, 120, 844, 904], radius=332, fill=(252, 250, 245), outline=acc_c, width=6)
    cx = 512 + ((variant % 3) - 1) * 55
    sun_r = 95 + (variant % 2) * 18
    d.ellipse([cx - sun_r, 270 - sun_r, cx + sun_r, 270 + sun_r], fill=acc_c)
    d.pieslice([190, 560, 920, 1140], 180, 360, fill=main_c)
    d.pieslice([110, 620, 760, 1180], 180, 360, fill=(int(main_c[0] * 0.85), int(main_c[1] * 0.85), int(main_c[2] * 0.85)))
    output_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(output_path, "JPEG", quality=92)
    return True


def generate_blog_illustration(
    keyword: str,
    output_path: Path,
    heading: str = "",
    llm_prompt: str = "",
    visual_concept: str = "",
    section_idx: int = 0,
) -> str:
    """주제에 맞는 그림/일러스트를 생성하고 사용된 엔진 이름을 반환한다."""
    prompt = derive_illustration_prompt(
        keyword=keyword,
        heading=heading,
        llm_prompt=llm_prompt,
        visual_concept=visual_concept,
        section_idx=section_idx,
    )
    seed = _make_seed(f"{keyword}|{heading}|{section_idx}")
    engine = os.getenv("NAVER_BLOG_IMAGE_ENGINE", "auto").strip().lower()
    allow_gemini = os.getenv("ALLOW_GEMINI_MEDIA_API", "").strip().lower() in ("1", "true", "yes")
    allow_openai = os.getenv("ALLOW_OPENAI_IMAGE_API", "").strip().lower() in ("1", "true", "yes")

    if engine == "gemini" or (engine == "auto" and allow_gemini):
        if _gen_gemini(prompt, output_path):
            return "gemini"
    if engine == "openai" or (engine == "auto" and allow_openai):
        if _gen_openai(prompt, output_path):
            return "openai"
    if engine in ("auto", "pollinations"):
        if _gen_pollinations(prompt, output_path, seed=seed):
            return "pollinations"
    if engine == "auto" and allow_openai and _gen_openai(prompt, output_path):
        return "openai"

    print(f"  [WARN] AI 일러스트 생성 실패 → 미니멀 그래픽 폴백 사용 ({output_path.name})")
    _gen_soft_botanical_fallback(keyword, output_path, variant=section_idx)
    return "fallback"
