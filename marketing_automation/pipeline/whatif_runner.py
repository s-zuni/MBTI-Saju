"""
'만약에' 상황극 릴스 엔진 (기본 엔진, 2026-12-04 확정).

포맷: "병화 사주와 임수 사주가 연애한다면?" / "MBTI가 P인 사람끼리 결혼 준비한다면?"
- 훅은 짧고 직관적으로: [A 사주와 B 사주가 / 상황한다면?]
- 30초 안팎, 컷 1~1.5초, 씬마다 소품 1개 + #특징 칩 1개, 상단 고정 '온도계', 챕터 제목
- 끝은 반전 + 감동, 영상 안 판매 문구는 마지막 엔드카드 1줄뿐, 캡션은 "가능 vs 불가능 댓글" 토론 유도
- 첫 프레임 = 커버(WhatIfCover)

사실(천간합·충, 오행 생극)은 코드가 계산해서 넘기고, LLM은 그 사실 안에서 상황극만 쓴다.
렌더는 motion_reels의 WhatIfReel / WhatIfCover (data/active_whatif_reel.json 단일 입력).
"""
import datetime
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

from pipeline.voxel_3d_runner import (  # 같은 TTS·QA·정제 규칙을 그대로 재사용
    MOTION_ROOT,
    _clean_caption_ig,
    _clean_narration,
    _npx_bin,
    _run_ffmpeg_qa,
    _synthesize_tts_and_timeline,
)
from pipeline import media_host
from pipeline.cta import adapt_caption_for_youtube
from pipeline.insights import fetch_account_media, record_post
from pipeline.insta_publisher import publish_reel_to_instagram
from pipeline.text_utils import sanitize_title
from pipeline.youtube_publisher import upload_shorts_to_youtube
from utils.ffmpeg_check import get_ffmpeg_path

# ---------------------------------------------------------------- 사실 데이터 (코드가 계산)
GAN_INFO = {
    "갑": ("목", "큰 나무"), "을": ("목", "꽃과 덩굴"), "병": ("화", "태양"), "정": ("화", "촛불"),
    "무": ("토", "큰 산"), "기": ("토", "논밭"), "경": ("금", "바위와 쇠"), "신": ("금", "보석"),
    "임": ("수", "바다"), "계": ("수", "이슬비"),
}
GAN_SUFFIX = {"목": "목", "화": "화", "토": "토", "금": "금", "수": "수"}
ELEM_PALETTE = {"목": "wood", "화": "fire", "토": "earth", "금": "metal", "수": "water"}
PALETTE_COLOR = {"wood": "#8ce99a", "fire": "#ffa94d", "earth": "#ffd8a8", "metal": "#dee2e6", "water": "#a5d8ff"}
SHENG = {"목": "화", "화": "토", "토": "금", "금": "수", "수": "목"}  # A가 B를 생한다
KE = {"목": "토", "토": "수", "수": "화", "화": "금", "금": "목"}  # A가 B를 극한다
HAP = {frozenset("갑기"), frozenset("을경"), frozenset("병신"), frozenset("정임"), frozenset("무계")}
CHUNG = {frozenset("갑경"), frozenset("을신"), frozenset("병임"), frozenset("정계")}
LORE = {
    frozenset("병임"): "병화가 임수를 만나면 '강 위에 비친 태양'처럼 서로를 빛나게 한다는 전통 해석이 있다.",
}

SITUATIONS = [
    ("연애한다면?", "연애 온도"),
    ("동거한다면?", "동거 온도"),
    ("결혼 준비한다면?", "결혼 온도"),
    ("여행 간다면?", "여행 온도"),
    ("같은 팀이 된다면?", "팀워크 온도"),
]

# 일간 조합: 관계가 뚜렷한(합·충·생·극) 순서로 큐레이션. 이미 쓴 병화×임수(연애)는 맨 뒤.
GAN_PAIRS = [
    ("정", "임"), ("갑", "경"), ("을", "신"), ("병", "신"), ("무", "계"), ("정", "계"), ("갑", "기"),
    ("을", "경"), ("임", "병"), ("갑", "병"), ("경", "정"), ("기", "계"), ("신", "임"), ("무", "갑"),
    ("을", "정"), ("경", "임"), ("계", "갑"), ("병", "무"),
]
MBTI_PAIRS = [
    ("P", "P", "결혼 준비한다면?", "결혼 온도"),
    ("J", "P", "여행 간다면?", "여행 온도"),
    ("T", "F", "연애한다면?", "연애 온도"),
    ("E", "I", "동거한다면?", "동거 온도"),
    ("J", "J", "연애한다면?", "연애 온도"),
    ("N", "S", "같은 팀이 된다면?", "팀워크 온도"),
    ("I", "I", "연애한다면?", "연애 온도"),
    ("F", "F", "여행 간다면?", "여행 온도"),
]
MBTI_MEANING = {
    "E": "사람 만나며 충전, 말하면서 생각 정리", "I": "혼자 있어야 충전, 생각하고 말함",
    "N": "가능성·상상·큰 그림", "S": "현실·경험·디테일",
    "T": "논리·해결책 먼저", "F": "감정·공감 먼저",
    "J": "계획·마감 미리·정리", "P": "즉흥·유연·마감 직전 몰아치기",
}

PROPS = ["letter", "calendar", "checklist", "wave", "flame", "bubbles", "phone", "xmark", "question",
         "sunriver", "ring", "suitcase", "clock", "bulb", "heartbreak", "house"]
BACKDROPS = ["cafe", "office", "garden", "sunset", "mint", "ocean"]  # sky는 엑스트라 캐릭터가 나와서 제외
ACTIONS = ["idle", "think", "shrug", "point", "cheer", "nod", "lean", "sway", "surprise", "facepalm", "walk"]
EFFECTS = ["none", "question", "exclaim", "heart", "spark", "dots", "drop"]
CAM_CYCLE = ["orbitL", "close", "push", "orbitR", "low", "wide", "high"]


def _gan_relation(a: str, b: str) -> str:
    ea, eb = GAN_INFO[a][0], GAN_INFO[b][0]
    pair = frozenset(a + b)
    facts = []
    if pair in HAP:
        facts.append(f"{a}{GAN_SUFFIX[ea]}와 {b}{GAN_SUFFIX[eb]}는 천간합(서로 끌어당겨 묶이는 짝)이다.")
    if pair in CHUNG:
        facts.append(f"{a}{GAN_SUFFIX[ea]}와 {b}{GAN_SUFFIX[eb]}는 천간충(정면으로 부딪히는 짝)이다.")
    if ea == eb:
        facts.append(f"둘 다 같은 {ea} 기운이라 비슷한 점이 많아 편하지만 고집도 같다.")
    elif SHENG[ea] == eb:
        facts.append(f"{ea}가 {eb}를 생한다: {a} 쪽이 {b} 쪽을 키워주고 챙겨주는 관계.")
    elif SHENG[eb] == ea:
        facts.append(f"{eb}가 {ea}를 생한다: {b} 쪽이 {a} 쪽을 키워주고 챙겨주는 관계.")
    elif KE[ea] == eb:
        facts.append(f"{ea}가 {eb}를 극한다: {a} 쪽이 {b} 쪽을 다잡고 제어하는 관계(긴장감, 동시에 서로를 단련).")
    elif KE[eb] == ea:
        facts.append(f"{eb}가 {ea}를 극한다: {b} 쪽이 {a} 쪽을 다잡고 제어하는 관계(긴장감, 동시에 서로를 단련).")
    if pair in LORE:
        facts.append(LORE[pair])
    return " ".join(facts)


def _candidates(start_index: int) -> List[Dict[str, Any]]:
    """오늘 날짜 기준 회전 순서의 후보 목록. 일간 조합 2편 : MBTI 1편 비율."""
    out: List[Dict[str, Any]] = []
    gi = mi = 0
    for k in range(len(GAN_PAIRS) + len(MBTI_PAIRS)):
        if k % 3 == 2 and mi < len(MBTI_PAIRS):
            a, b, verb, gauge = MBTI_PAIRS[mi]
            mi += 1
            if a == b:
                lines = [f"MBTI가 {a}인 사람끼리", verb]
            else:
                lines = [f"MBTI {a}와 {b}가", verb]
            out.append({
                "kind": "mbti", "a": a, "b": b, "lines": lines, "gaugeTitle": gauge,
                "heroName": a, "partnerName": b, "pairLabel": f"{a}끼리" if a == b else f"{a}와 {b}",
                "heroPalette": "fire", "partnerPalette": "water" if a == b else "wood",
                "facts": f"{a}: {MBTI_MEANING[a]}. {b}: {MBTI_MEANING[b]}.",
            })
        elif gi < len(GAN_PAIRS):
            a, b = GAN_PAIRS[gi]
            verb, gauge = SITUATIONS[gi % len(SITUATIONS)]
            gi += 1
            ea, eb = GAN_INFO[a][0], GAN_INFO[b][0]
            na, nb = f"{a}{GAN_SUFFIX[ea]}", f"{b}{GAN_SUFFIX[eb]}"
            out.append({
                "kind": "gan", "a": a, "b": b, "lines": [f"{na} 사주와 {nb} 사주가", verb], "gaugeTitle": gauge,
                "heroName": na, "partnerName": nb, "pairLabel": f"{na} {nb}",
                "heroPalette": ELEM_PALETTE[ea], "partnerPalette": ELEM_PALETTE[eb],
                "facts": f"{na}: {GAN_INFO[a][1]} 같은 사주({ea}). {nb}: {GAN_INFO[b][1]} 같은 사주({eb}). " + _gan_relation(a, b),
            })
    n = len(out)
    return [out[(start_index + i) % n] for i in range(n)]


def _recent_hooks() -> List[str]:
    try:
        return [(m.get("caption") or "").split("\n")[0].strip() for m in fetch_account_media(40)]
    except Exception:
        return []


def pick_topic(topic: str = "") -> Dict[str, Any]:
    """topic이 '병화 사주와 임수 사주가 연애한다면?' 같은 형식이면 그대로 쓰고, 아니면 날짜 회전 + 최근 게시 중복 회피."""
    cands = _candidates(datetime.date.today().toordinal())
    if topic:
        t = topic.replace(" ", "")
        for c in cands:
            if "".join(c["lines"]).replace(" ", "") == t:
                return c
        m = re.match(r"([갑을병정무기경신임계])[목화토금수]사주와([갑을병정무기경신임계])[목화토금수]사주가(.+)$", t)
        if m:
            for c in cands:
                if c["kind"] == "gan" and {c["a"], c["b"]} == {m.group(1), m.group(2)}:
                    verb = m.group(3)
                    return {**c, "lines": [c["lines"][0], verb]}
        print(f"  [WARN] whatif 형식이 아닌 주제({topic})라 회전 목록에서 고릅니다.")
    used = " ".join(_recent_hooks()).replace(" ", "")
    for c in cands:
        if "".join(c["lines"]).replace(" ", "") not in used:
            return c
    return cands[0]


# ---------------------------------------------------------------- LLM 대본
def _prompt(c: Dict[str, Any]) -> str:
    hook = " ".join(c["lines"])
    return f"""당신은 한국 2030 타깃 숏폼 상황극 작가입니다. 3D 복셀 캐릭터 두 명이 나오는 30초 '만약에' 릴스 대본을 JSON으로 쓰세요.

[훅(첫 씬 내레이션, 그대로 사용)] {hook}
[주인공] {c['heroName']} (왼쪽 캐릭터)   [상대] {c['partnerName']} (오른쪽 캐릭터)
[사용 가능한 사실 — 이 범위 밖의 사주/MBTI 주장은 만들지 말 것]
{c['facts']}

[구조]
- 씬 정확히 10개. 1번 씬 role="hook", text는 훅 그대로.
- 2~6번 씬(5개) role="beat": 두 사람 성향이 부딪히는 구체적인 장면을 시간 순서로(첫 만남 → 일상 → 갈등이 커짐).
  장면마다 주어를 밝혀(예: "{c['heroName']}는 ~", "{c['partnerName']}는 ~") 다른 구체적 행동·사물로 웃기게.
  가능하면 한 줄 안에 두 사람의 대비를 넣는다("A는 ~하는데, B는 ~"). 밋밋한 묘사("차갑게 반응한다") 금지, 상황이 그려지는 구체적 장면만.
  beat에서는 합·충·오행 같은 사주 용어를 쓰지 말고 성격이 드러나는 행동만(사주 이유는 reveal에서만 공개). 같은 숫자·같은 과장 표현(예: '백', '천 번')을 두 번 이상 쓰지 말고, 이 지시문의 예시 문구를 그대로 베끼지 말 것.
- 그다음 role="clash" 1개: 다들 안 맞는다고 함(gauge 0).
- role="turn" 1개: "그런데 ~" 반전 예고.
- role="reveal" 1개: 위 사실을 쉬운 말로 그대로 밝히는 반전(예: 사주에선 '서로 끌어당겨 묶이는 짝') + 두 사람이 서로에게 필요한 이유. 사실에 없는 내용 금지.
- 마지막 role="tag": "주변에 {c['pairLabel']} 커플 있으면 댓글로 소환해 보세요." 같은 댓글/친구 소환 한 줄.

[규칙]
1. text는 씬당 8~18자, 씬마다 완결된 한 문장(다음 씬으로 문장을 이어 쓰지 말 것), 쉼표/마침표/물음표 정확히. 전체 합계 120~160자(30초). 한자 금지. URL·가격·'프로필 링크'·'크레딧'·'회원가입' 금지.
2. beat 씬마다 chip("#" 포함 2~6자, 예 "#직진본능")과 prop(아래 목록 중 장면 명사에 맞는 것) 하나씩. 같은 prop 반복 금지.
   prop 목록: {", ".join(PROPS)}
3. chapter(2~6자)는 3~4개 씬에만(예: "첫 데이트", "첫 싸움", "결국 이별?", 반전 제목). 첫 씬에는 없음.
4. gauge(0~100)는 '{c['gaugeTitle']}'. beat는 높음(55~95)과 낮음(5~35)을 번갈아. clash/turn은 0, reveal·tag는 36.5이고 gaugeLabel="딱 좋은 온도".
5. focus: "both" | "hero" | "partner" (한 사람만 크게 보여줄 때). backdrop: {", ".join(BACKDROPS)} 중 장면에 맞게(같은 배경 3연속 금지).
6. action/partnerAction: {", ".join(ACTIONS)} 중. effect: {", ".join(EFFECTS)} 중.
7. hero/partner의 sub는 "~ 같은 사주" 또는 성향 한마디(8자 이내), traits는 3자 이내 단어 3개.
8. caption: 첫 줄은 훅 그대로, 2~3줄로 장면 요약(결론은 숨김), "가능 vs 불가능, 댓글로 골라 주세요" 같은 토론 질문, 해시태그 3개 이하. URL·가격 금지.

[출력 JSON]
{{"hero": {{"sub": "...", "traits": ["..","..",".."]}}, "partner": {{"sub": "...", "traits": ["..","..",".."]}},
 "caption": "...",
 "scenes": [{{"role": "hook", "text": "{hook}", "gauge": 36.5, "backdrop": "cafe", "focus": "both", "action": "idle", "partnerAction": "idle", "effect": "none"}},
            {{"role": "beat", "text": "...", "chip": "#...", "prop": "letter", "chapter": "...", "gauge": 58, "backdrop": "cafe", "focus": "both", "action": "point", "partnerAction": "surprise", "effect": "heart"}}]}}"""


_SAJU_TERMS = re.compile(r"천간|합|충|오행|극한|상극|상생|일간")


def _plan_problems(data: Any) -> List[str]:
    """대본 품질 검사. 빈 목록이면 통과."""
    if not isinstance(data, dict) or not isinstance(data.get("scenes"), list):
        return ["JSON 형식 아님"]
    sc = [x for x in data["scenes"] if isinstance(x, dict)]
    beats = [x for x in sc if x.get("role") == "beat"]
    probs = []
    if len(sc) < 9:
        probs.append(f"씬 {len(sc)}개")
    if len(beats) < 4:
        probs.append(f"beat {len(beats)}개")
    if any(not x.get("chip") or x.get("prop") not in PROPS for x in beats):
        probs.append("chip/prop 누락 beat")
    if any(_SAJU_TERMS.search(str(x.get("text", "")) + str(x.get("chip", ""))) for x in beats):
        probs.append("beat에 사주 용어(반전 누설)")
    if not any(x.get("role") == "reveal" for x in sc):
        probs.append("reveal 없음")
    return probs


def _llm_plan(c: Dict[str, Any]) -> Dict[str, Any]:
    from pipeline.script_gen import generate_json

    best: Optional[Dict[str, Any]] = None
    best_n = 99
    for attempt in range(3):
        try:
            data = generate_json(None, _prompt(c), temperature=0.8)
        except Exception as e:  # noqa: BLE001
            print(f"  [WARN] whatif 대본 생성 실패 ({attempt + 1}/3): {e}")
            continue
        probs = _plan_problems(data)
        if not probs:
            return data
        print(f"  [WARN] whatif 대본 검사 미통과 ({attempt + 1}/3): {', '.join(probs)}")
        if isinstance(data, dict) and isinstance(data.get("scenes"), list) and len(probs) < best_n:
            best, best_n = data, len(probs)
    if best is None:
        raise RuntimeError("whatif 대본 생성 실패")
    return best  # 가장 나은 안을 쓰고, 누락분은 _normalize가 보정


def _shots_for(text: str) -> int:
    n = len(re.sub(r"\s", "", text))
    return 1 if n <= 11 else 2 if n <= 20 else 3


def _normalize(c: Dict[str, Any], plan: Dict[str, Any]) -> Dict[str, Any]:
    hook = " ".join(c["lines"])
    raw = [s for s in plan["scenes"] if isinstance(s, dict)]
    scenes: List[Dict[str, Any]] = []
    used_props: set = set()
    cam_i = 0
    beat_n = 0
    beats_seen = 0
    for i, s in enumerate(raw[:12]):
        if s.get("role") == "beat":
            beats_seen += 1
            if beats_seen > 6:  # 30초 유지: 갈등 장면은 최대 6개
                continue
        role = s.get("role") if s.get("role") in ("hook", "beat", "clash", "turn", "reveal", "tag") else "beat"
        if i == 0:
            role = "hook"
        text = hook if role == "hook" else _clean_narration(str(s.get("text") or ""))
        if not text:
            continue
        if role == "beat":
            beat_n += 1
            sid = f"beat{beat_n}"
        else:
            sid = role if role not in [x["id"] for x in scenes] else f"{role}{i}"
        prop = s.get("prop") if s.get("prop") in PROPS and s.get("prop") not in used_props else None
        if prop:
            used_props.add(prop)
        if role == "tag" and "댓글" not in text:
            text = f"주변에 {c['pairLabel']} 커플 있으면 댓글로 소환해 보세요."
        chip = sanitize_title(str(s.get("chip") or "")).strip()
        if chip and not chip.startswith("#"):
            chip = "#" + chip
        try:
            gauge = max(0.0, min(100.0, float(s.get("gauge", 50))))
        except (TypeError, ValueError):
            gauge = 50.0
        if role == "beat":  # 온도계가 크게 출렁이도록 고/저 교대 강제 (첫 beat는 높게)
            gauge = max(gauge, 55.0) if beat_n % 2 == 1 else min(gauge, 35.0)
        if role in ("clash", "turn"):
            gauge = 0.0
        gauge_label = None
        if role in ("reveal", "tag"):
            gauge, gauge_label = 36.5, "딱 좋은 온도"
        focus = s.get("focus")
        solo = c["heroPalette"] if focus == "hero" else c["partnerPalette"] if focus == "partner" else None
        if role == "hook":
            cams = ["front"]
        else:
            cams = []
            for _ in range(_shots_for(text)):
                cams.append(CAM_CYCLE[cam_i % len(CAM_CYCLE)])
                cam_i += 1
        scenes.append({
            "id": sid,
            "text": text,
            "chapter": sanitize_title(str(s.get("chapter") or "")).strip()[:8] or None if role != "hook" else None,
            "chip": chip[:9] or None if role != "hook" else None,
            "prop": prop if role != "hook" else None,
            "gauge": gauge,
            "gaugeLabel": gauge_label,
            "backdrop": s.get("backdrop") if s.get("backdrop") in BACKDROPS else "cafe",
            "cams": cams,
            "solo": solo,
            "action": s.get("action") if s.get("action") in ACTIONS else None,
            "partnerAction": s.get("partnerAction") if s.get("partnerAction") in ACTIONS else None,
            "effect": s.get("effect") if s.get("effect") in EFFECTS else None,
            # voxel TTS 함수가 쓰는 필드 (팔레트·무드)
            "palette": solo or c["heroPalette"],
            "partnerPalette": None if solo else c["partnerPalette"],
        })
    for sc in scenes:  # 반전 씬에는 챕터 제목이 꼭 있어야 레퍼런스처럼 '결말 챕터'가 선다
        if sc["id"] == "reveal" and not sc.get("chapter"):
            sc["chapter"] = "알고 보니"
    if not scenes or scenes[-1]["id"] != "tag":
        scenes.append({
            "id": "tag", "text": f"주변에 {c['pairLabel']} 커플 있으면 댓글로 소환해 보세요.", "chip": "#댓글소환",
            "gauge": 36.5, "gaugeLabel": "딱 좋은 온도", "backdrop": "garden", "cams": ["front", "orbitL"],
            "action": "cheer", "partnerAction": "nod", "effect": "heart",
            "palette": c["heroPalette"], "partnerPalette": c["partnerPalette"],
        })
    return {"scenes": scenes}


def _cast(c: Dict[str, Any], plan: Dict[str, Any], key: str, gender: str) -> Dict[str, Any]:
    p = plan.get(key) or {}
    pal = c["heroPalette"] if key == "hero" else c["partnerPalette"]
    traits = [sanitize_title(str(t))[:4] for t in (p.get("traits") or []) if str(t).strip()][:3] or ["?", "?", "?"]
    return {
        "name": c["heroName"] if key == "hero" else c["partnerName"],
        "gender": gender,
        "sub": sanitize_title(str(p.get("sub") or ""))[:10] or ("같은 사주" if c["kind"] == "gan" else "성향"),
        "traits": traits,
        "palette": pal,
        "color": PALETTE_COLOR.get(pal, "#ffe066"),
    }


# ---------------------------------------------------------------- 메인
def run_whatif_pipeline(
    topic: str = "",
    upload_gdrive: bool = False,
    publish_insta: bool = True,
    publish_youtube: bool = True,
    youtube_schedule_kst: Optional[str] = "18:30",
    publish_gate=None,
) -> Dict[str, Any]:
    ffmpeg_bin = get_ffmpeg_path() or "ffmpeg"
    c = pick_topic(topic)
    hook = " ".join(c["lines"])
    print("\n" + "=" * 65)
    print(f"🎭 [WHATIF] 상황극 릴스 엔진 시작: {hook}")
    print("=" * 65)

    print("\n[1/5] 🧠 상황극 대본 생성 중...")
    plan = _llm_plan(c)
    norm = _normalize(c, plan)

    print("\n[2/5] 🎙️ TTS + 단어 싱크 생성 중...")
    _, total, tts_scenes = _synthesize_tts_and_timeline(norm["scenes"], ffmpeg_bin)
    by_id = {s["id"]: s for s in norm["scenes"]}
    scenes = []
    for ts in tts_scenes:
        src = by_id.get(ts["id"], {})
        merged = {**src, "text": ts["text"], "start": ts["start"], "end": ts["end"], "words": ts["words"]}
        merged["action"] = src.get("action") or ts.get("action")
        merged["effect"] = src.get("effect") or ts.get("effect")
        merged["backdrop"] = ts.get("backdrop") or src.get("backdrop")  # 3연속 배경 보정 반영
        scenes.append(merged)

    # 회차마다 성별 배치를 번갈아 (같은 이름끼리 편도 ♂/♀로 구분)
    flip = datetime.date.today().toordinal() % 2 == 1
    g_hero, g_partner = ("♀", "♂") if flip else ("♂", "♀")
    active = {
        "id": f"whatif_{c['kind']}_{c['a']}{c['b']}",
        "title": hook,
        "titleLines": c["lines"],
        "endCard": "내 사주 궁합은? 프로필 링크",
        "hero": _cast(c, plan, "hero", g_hero),
        "partner": _cast(c, plan, "partner", g_partner),
        "gaugeTitle": c["gaugeTitle"],
        "startGauge": 36.5,
        "audioFile": "audio/voice_auto.wav",
        "duration": total,
        "scenes": scenes,
    }
    active_json = MOTION_ROOT / "data" / "active_whatif_reel.json"
    active_json.write_text(json.dumps(active, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"  ✅ {active_json.name} 저장 ({total:.1f}s, {len(scenes)}씬)")

    print("\n[3/5] 🎨 커버(첫 프레임) + 본 영상 렌더링...")
    out_dir = MOTION_ROOT / "out"
    out_dir.mkdir(parents=True, exist_ok=True)
    cover_path = out_dir / "auto_whatif_cover.jpg"
    video_path = out_dir / "auto_whatif_reel.mp4"
    gl = os.getenv("REMOTION_GL", "").strip() or ("swiftshader" if (sys.platform != "win32" or os.getenv("GITHUB_ACTIONS") == "true") else "angle")
    conc = os.getenv("REMOTION_CONCURRENCY", "").strip() or ("2" if os.getenv("GITHUB_ACTIONS") == "true" else "4")
    npx = _npx_bin()
    subprocess.run([npx, "remotion", "still", "src/index.ts", "WhatIfCover", str(cover_path),
                    "--image-format=jpeg", "--jpeg-quality=95", f"--gl={gl}"], cwd=str(MOTION_ROOT), check=True)
    subprocess.run([npx, "remotion", "render", "src/index.ts", "WhatIfReel", str(video_path),
                    f"--gl={gl}", f"--concurrency={conc}"], cwd=str(MOTION_ROOT), check=True)

    print("\n[4/5] 🔍 QA...")
    qa = _run_ffmpeg_qa(ffmpeg_bin, video_path)
    print(f"  📊 black={len(qa['black_segments'])}, mean={qa['mean_volume_db']}dB, max={qa['max_volume_db']}dB")
    caption = _clean_caption_ig(str(plan.get("caption") or ""), hook)
    if not caption.startswith(hook):
        caption = f"{hook}\n\n{caption}"
    (out_dir / "auto_whatif_caption.txt").write_text(caption, encoding="utf-8")

    drive_result: Dict[str, Any] = {}
    if upload_gdrive:
        try:
            from pipeline.gdrive_uploader import upload_reels_assets_to_drive

            drive_result = upload_reels_assets_to_drive(
                video_path=video_path, caption_path=out_dir / "auto_whatif_caption.txt",
                metadata_path=active_json, custom_folder_name=f"WHATIF_{hook[:18]}",
            )
        except Exception as e:  # noqa: BLE001
            drive_result = {"error": str(e)}

    insta_result: Dict[str, Any] = {}
    youtube_result: Dict[str, Any] = {}
    if publish_gate and (publish_insta or publish_youtube) and not publish_gate():
        reason = "게시 게이트 차단 (허용 시간대 밖)"
        insta_result = {"skipped": True, "reason": reason} if publish_insta else {}
        youtube_result = {"skipped": True, "reason": reason} if publish_youtube else {}
        publish_insta = publish_youtube = False

    if publish_insta:
        print("\n[5/5] 📸 Instagram 게시...")
        vid = media_host.upload_public(video_path, kind="video", folder="reels_whatif")
        cov = media_host.upload_public(cover_path, kind="image", folder="reels_whatif_cover")
        if vid.get("url"):
            insta_result = publish_reel_to_instagram(video_url=vid["url"], caption=caption, cover_url=cov.get("url"))
            if insta_result.get("id"):
                record_post(
                    insta_result["id"], "reel", series="whatif", topic=hook, title=hook, hook=hook,
                    permalink=insta_result.get("link", ""),
                    variant={"engine": "whatif", "format": "whatif_skit_v1", "kind": c["kind"], "pair": f"{c['a']}{c['b']}",
                             "duration_s": total, "scenes": len(scenes), "hook_formula": "what_if"},
                )
        else:
            insta_result = {"error": vid.get("error", "Cloudinary 업로드 실패")}

    if publish_youtube:
        print("\n[5/5] ▶️ YouTube Shorts 업로드...")
        if os.getenv("YOUTUBE_REFRESH_TOKEN"):
            try:
                youtube_result = upload_shorts_to_youtube(
                    video_path=video_path, title=f"{hook} #Shorts",
                    description=adapt_caption_for_youtube(caption),
                    tags=["Shorts", "사주", "궁합", "MBTI"],
                    scheduled_time_kst=youtube_schedule_kst,
                )
            except Exception as e:  # noqa: BLE001
                youtube_result = {"error": str(e)}
        else:
            youtube_result = {"skipped": True, "reason": "YOUTUBE_REFRESH_TOKEN not set"}

    return {
        "engine": "whatif",
        "title": hook,
        "video_path": str(video_path),
        "cover_path": str(cover_path),
        "total_duration": total,
        "qa": qa,
        "gdrive": drive_result,
        "instagram": insta_result,
        "youtube": youtube_result,
    }


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="whatif 상황극 릴스 1편 생성")
    ap.add_argument("--topic", default="")
    ap.add_argument("--plan-only", action="store_true", help="대본 JSON만 출력 (TTS/렌더/게시 없음)")
    ap.add_argument("--no-publish", action="store_true")
    args = ap.parse_args()
    if args.plan_only:
        cand = pick_topic(args.topic)
        print(json.dumps({"topic": cand, "normalized": _normalize(cand, _llm_plan(cand))}, ensure_ascii=False, indent=1))
    else:
        r = run_whatif_pipeline(topic=args.topic, publish_insta=not args.no_publish, publish_youtube=not args.no_publish)
        print(json.dumps(r, ensure_ascii=False, indent=1, default=str))
