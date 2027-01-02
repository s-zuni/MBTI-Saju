"""
'만약에' 상황극 릴스 엔진 (기본 엔진, 2026-12-04 확정).

포맷: "병화 사주와 임수 사주가 연애한다면?" / "MBTI가 P인 사람끼리 결혼 준비한다면?"
- 훅은 짧고 직관적으로: [A 사주와 B 사주가 / 상황한다면?]
- 30초 안팎(해요체 관찰자 말투), 씬당 완결된 한 문장 + 카메라 1개, 씬 사이 크로스페이드, 소품·칩은 필요한 씬에만, 온도계 없음(2026-12-17), 챕터 제목은 위기·반전
- 흐름: 훅 → 온도차 장면(밑밥→펀치) → 이야기 속 위기(D+n) → '처음으로' 서툰 행동 → 알고 보니(사실) → 음슴체 판결 → 댓글 소환, 영상 안 판매 문구는 마지막 엔드카드 1줄뿐, 캡션은 "가능 vs 불가능 댓글" 토론 유도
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
from pipeline.cta import (
    adapt_caption_for_youtube,
    classify_service,
    reel_bridge_hint,
    reel_cta_strategy,
    reel_endcard_for_service,
)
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
# 씬당 카메라 1개, 씬 길이 동안 천천히 움직이는 프리셋만(급격한 low/high 앵글 제외). 씬 사이는 렌더러가 크로스페이드.
CAM_CYCLE = ["push", "orbitL", "wide", "orbitR"]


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


def _reveal_keys(a: str, b: str) -> List[str]:
    """반전(reveal) 씬이 사실을 실제로 썼는지 확인할 키워드(하나라도 있으면 통과)."""
    ea, eb = GAN_INFO[a][0], GAN_INFO[b][0]
    pair = frozenset(a + b)
    if pair in HAP:
        return ["끌어당", "묶이", "짝"]
    if pair in CHUNG:
        return ["부딪", "정면"]
    if ea == eb:
        return ["닮", "같은", "비슷"]
    if SHENG[ea] == eb or SHENG[eb] == ea:
        return ["키워", "챙겨", "살려"]
    return ["다잡", "단련", "잡아"]


# 2027-01-02 Meta Muse 실측 반영: 10개 단위 기본 포트폴리오 (5 짝사랑 : 3 커플/결혼 : 1 시의성 : 1 사주연결)
# GAN_PAIRS 상수는 명시적 --topic 지정 시 호환용으로 유지한다.
DEFAULT_5311_TOPICS: List[tuple] = [
    ("ENTP가 짝사랑하면?", "crush", "짝사랑"),
    ("INTJ와 ENFP가 커플이라면?", "couple", "커플궁합"),
    ("ENTJ가 짝사랑하면?", "crush", "짝사랑"),
    ("ENFJ가 짝사랑하면?", "crush", "짝사랑"),
    ("ENTJ와 INFP가 결혼한다면?", "marriage", "커플궁합"),
    ("ESTP가 짝사랑하면?", "crush", "짝사랑"),
    ("INTJ가 새해 첫날 전 애인 연락을 받는다면?", "reunion", "시의성"),
    ("ISTJ와 ESFP가 커플이라면?", "couple", "커플궁합"),
    ("ESFP가 짝사랑하면?", "crush", "짝사랑"),
    ("ISTP가 유독 한 사람한테만 약해지는 연애라면?", "saju", "사주연결"),
]


def _candidates(start_index: int) -> List[Dict[str, Any]]:
    """시트 대기 행이 없을 때 사용하는 기본 회전 목록(5:3:1:1 고성과 MBTI 중심)."""
    out: List[Dict[str, Any]] = []
    for topic, svc, grp in DEFAULT_5311_TOPICS:
        parsed = _parse_free_topic(topic)
        if parsed:
            parsed["service_key"] = svc
            parsed["topic_group"] = grp
            out.append(parsed)
    n = len(out)
    if n == 0:
        return []
    return [out[(start_index + i) % n] for i in range(n)]


def _recent_hooks() -> List[str]:
    try:
        return [(m.get("caption") or "").split("\n")[0].strip() for m in fetch_account_media(40)]
    except Exception:
        return []


def _series_today() -> str:
    """기본값은 고성과 상황극 시리즈('couple'). world 시리즈는 WHATIF_SERIES=world 명시 시에만 실행."""
    forced = os.getenv("WHATIF_SERIES", "couple").strip().lower()
    return "world" if forced == "world" else "couple"


def pick_topic(topic: str = "") -> Dict[str, Any]:
    """topic이 '병화 사주와 임수 사주가 연애한다면?'/'온 세상 사람이 ENFP라면?' 형식이면 그대로 쓰고,
    아니면 오늘의 시리즈에서 날짜 회전 + 최근 게시 중복 회피."""
    from pipeline.world_series import world_candidates

    mo = _ONLY_WORLD_RE.search(topic or "")
    if mo and not _PAIR_RE.match(topic):
        key = mo.group(1).upper() if mo.group(1).isascii() else mo.group(1)
        for c in world_candidates():
            if c["short"] == key:
                return c
    if topic and "온세상" in topic.replace(" ", ""):
        t = topic.replace(" ", "").replace("만약", "")
        for c in world_candidates():
            if c["label"].replace(" ", "") in t or (c["detail"] == "gan" and t.find(c["short"]) >= 0):
                return c
        print(f"  [WARN] 시리즈 2 대상({topic})을 찾지 못해 회전 목록에서 고릅니다.")
        topic = ""
    if not topic and _series_today() == "world":
        wc = world_candidates()
        n = len(wc)
        recent = _recent_hooks()  # 최신 게시가 앞
        start = datetime.date.today().toordinal() // 2
        # 직전 편 영상 끝의 "다음 편은 ○○" 예고를 지키도록, 마지막으로 올린 시리즈 2 다음 주제부터
        for h in recent:
            hit = next((i for i, x in enumerate(wc) if "".join(x["lines"]).replace(" ", "") in h.replace(" ", "")), None)
            if hit is not None:
                start = hit + 1
                break
        rot = [wc[(start + i) % n] for i in range(n)]
        used = " ".join(recent).replace(" ", "")
        for c in rot:
            if "".join(c["lines"]).replace(" ", "") not in used:
                return c
        return rot[0]
    cands = _candidates(datetime.date.today().toordinal())
    if topic:
        t = topic.replace(" ", "")
        for c in cands:
            if "".join(c["lines"]).replace(" ", "") == t:
                return c
        free = _parse_free_topic(topic)
        if free:
            return free
        m = re.match(r"([갑을병정무기경신임계])[목화토금수]사주와([갑을병정무기경신임계])[목화토금수]사주가(.+)$", t)
        if m:
            for c in cands:
                if c["kind"] == "gan" and {c["a"], c["b"]} == {m.group(1), m.group(2)}:
                    verb = next((v for v, _ in SITUATIONS if v.replace(" ", "") == m.group(3)), m.group(3))
                    gauge = next((g for v, g in SITUATIONS if v == verb), c["gaugeTitle"])
                    return {**c, "lines": [c["lines"][0], verb], "gaugeTitle": gauge}
        print(f"  [WARN] whatif 형식이 아닌 주제({topic})라 회전 목록에서 고릅니다.")
    used = " ".join(_recent_hooks()).replace(" ", "")
    for c in cands:
        if "".join(c["lines"]).replace(" ", "") not in used:
            return c
    return cands[0]


# ---------------------------------------------------------------- LLM 대본
# 상황별 이야기 이정표 — 매 편 같은 '고백→잠수→D+n 이별 위기' 뼈대(레퍼런스 영상 전개)를 반복하지 않도록 상황마다 다른 길을 준다
MILESTONES = {
    "연애": "썸 단계 → 첫 데이트 → 기념일 준비 → 위기(D+숫자) → 화해",
    "동거": "이삿날 → 첫 장보기 → 생활 규칙 정하기 → 위기(같이 산 지 n일) → 화해",
    "결혼 준비": "상견례 → 웨딩홀 투어 → 청첩장 → 위기(식 D-숫자) → 화해",
    "여행": "계획 단계 → 출발 당일 → 둘째 날 → 위기(여행 n일째) → 마지막 날",
    "같은 팀": "킥오프 회의 → 역할 분담 → 중간 점검 → 위기(마감 D-숫자) → 발표 날",
}
# 레퍼런스('ENTP 여자와 ISTP 남자가 연애한다면?') 고유 문구 — 나오면 베낀 것으로 보고 재생성
COUPLE_BANNED = ["고백은", "의외로 오래감", "알고 보니", "알고보니", "지금도 몰라요", "도파민", "처음이자 마지막", "끄덕끄덕",
                 "헬멧", "반박의 여왕", "잘못을 몰라도", "이유 5가지", "답장 간격", "놓치면 안", "취미를 3개"]


_JOSA = [("은", "는"), ("이", "가"), ("을", "를"), ("과", "와"), ("이랑", "랑"), ("이네", "네"), ("이에요", "예요")]


def _has_batchim(word: str) -> bool:
    code = ord(word[-1]) - 0xAC00
    return 0 <= code <= 11171 and code % 28 != 0


def _short_name_re(stem: str) -> "re.Pattern[str]":
    """'을은', '경이', '을과' 처럼 일간 한 글자만 쓴 곳 (뒤에 목/금 같은 오행 글자가 없는 경우)."""
    josa = "|".join(sorted({j for pair in _JOSA for j in pair}, key=len, reverse=True))
    return re.compile(rf"(?<![가-힣]){stem}(?![목화토금수])({josa}|의|도|한테|에게|만|까지|부터)?(?=[\s,.!?…~]|$)")


def short_name_hits(c: Dict[str, Any], texts: List[str]) -> List[str]:
    if c.get("kind") != "gan":
        return []
    hits = []
    for stem in {c["a"], c["b"]}:
        rx = _short_name_re(stem)
        hits += [m.group(0) for t in texts for m in rx.finditer(t)]
    return hits


def fix_short_names(c: Dict[str, Any], text: str) -> str:
    """일간 한 글자를 정식 이름(을목·경금)으로 바꾸고 조사를 받침에 맞춘다: 을은→을목은, 병은→병화는."""
    if c.get("kind") != "gan":
        return text
    full = {c["a"]: c["heroName"] if c["heroName"].startswith(c["a"]) else c["partnerName"],
            c["b"]: c["partnerName"] if c["partnerName"].startswith(c["b"]) else c["heroName"]}
    for stem, name in full.items():
        def sub(m: "re.Match[str]", name=name) -> str:
            j = m.group(1) or ""
            for a, b in _JOSA:
                if j in (a, b):
                    j = a if _has_batchim(name) else b
                    break
            return name + j
        text = _short_name_re(stem).sub(sub, text)
    return text


# 자유 주제 문법 확장 (시트 '주제(엔진 입력)'):
#   쌍:       "S1와/과 S2가/이 <상황>"      예: "INFP와 ENTP가 연애한다면?", "신금 사주와 임수 사주가 부부라면?"
#   단독:     "S가/이 <상황>"               예: "INFP가 짝사랑하면?", "갑목 사주가 창업한다면?"
#   성별특징: "S 여자친구/남자친구/여자/남자 특징" 예: "ESFP 여자친구 특징", "임수 여자친구 특징"
#   오행특징: "사주에 목/화/토/금/수 많은 여자/남자 특징" 예: "사주에 금 많은 남자 특징"
#   신년운세: "2027년 95~00년생 <운세>"     예: "2027년 95~00년생 연애운이 터지면?"
#   세상:     "INFP만 있는 세상" / "온 세상 사람이 ENFP라면?" (기존 world 후보)
_SUBJ = (r"(?:(?P<{n}t>[IE][NS][TF][JP])(?![A-Za-z])|{pre}(?P<{n}l>[EINSTFJP])(?![A-Za-z])"
         r"|(?P<{n}g>[갑을병정무기경신임계][목화토금수])\s*사주)")
_SUBJ_LOOSE = (r"(?:(?P<{n}t>[IE][NS][TF][JP])(?![A-Za-z])|{pre}(?P<{n}l>[EINSTFJP])(?![A-Za-z])"
               r"|(?P<{n}g>[갑을병정무기경신임계][목화토금수])(?:\s*사주)?)")
_PAIR_RE = re.compile(r"^\s*" + _SUBJ.format(n="a", pre=r"MBTI\s*") + r"\s*(?:와|과|랑|이랑)\s*" + _SUBJ.format(n="b", pre=r"(?:MBTI\s*)?")
                      + r"\s*(?:가|이)\s*(?P<sit>.+?)\s*$", re.I)
_SOLO_RE = re.compile(r"^\s*" + _SUBJ.format(n="a", pre=r"MBTI\s*") + r"\s*(?:가|이)\s*(?P<sit>.+?)\s*$", re.I)
_TRAIT_RE = re.compile(
    r"^\s*" + _SUBJ_LOOSE.format(n="a", pre=r"MBTI\s*")
    + r"\s*(?P<role>여자친구|남자친구|여친|남친|여자|남자)\s*(?P<tail>특징|연애\s*특징|연애\s*스타일|속마음|성격)\s*\??\s*$",
    re.I,
)
_OHENG_RE = re.compile(
    r"^\s*(?:사주에\s*)?(?P<elem>[목화토금수])\s*(?:기운이\s*)?(?:많은|강한|넘치는)\s*"
    r"(?P<role>여자친구|남자친구|여친|남친|여자|남자|사람)\s*(?P<tail>특징|연애\s*특징|연애\s*스타일|속마음)?\s*\??\s*$",
    re.I,
)
_YEAR_RE = re.compile(
    r"^\s*(?P<year>202[6-9])년\s*(?P<cohort>\d{2}(?:\s*[~·,]\s*\d{2})*년생(?:\s*(?:여자|남자))?)\s*(?P<tail>.+?)\s*$",
    re.I,
)
_ONLY_WORLD_RE = re.compile(r"([A-Za-z]{4}|[갑을병정무기경신임계][목화토금수])\s*(?:사주)?\s*만\s*있는\s*세상", re.I)
_CONTRAST = {"wood": "metal", "fire": "water", "earth": "wood", "metal": "fire", "water": "earth"}

OHENG_TRAITS: Dict[str, str] = {
    "목": "목(나무 기운)이 많으면 추진력·성장 욕구·솔직함이 강하고, 마음에 들면 직진하지만 답답하거나 통제당하면 바로 거리를 둔다.",
    "화": "화(불 기운)가 많으면 표현력·열정·분위기 주도력이 뛰어나고 금방 뜨거워지지만, 식거나 서운함이 쌓이면 감정이 확 식는다.",
    "토": "토(흙 기운)가 많으면 묵직한 신뢰감·포용력·인내심이 강해 오래 버티지만, 한 번 선을 넘으면 돌이키기 어렵다.",
    "금": "금(쇠·보석 기운)이 많으면 기준·결단력·자존심이 뚜렷하고 겉으론 차분·단호하지만, 내 사람에겐 의리와 책임감이 깊다.",
    "수": "수(물 기운)가 많으면 눈치·직감·유연한 적응력이 뛰어나 상대 속마음을 빨리 읽지만, 생각이 많아 혼자 속으로 삭이는 편이다.",
}

# 상황 키워드 → (게이지 이름, 이야기 이정표, 단독 편의 상대 역할). 위에서부터 먼저 맞는 것 사용.
SITUATION_PROFILES = [
    (("짝사랑",), "짝사랑 온도",
     "첫눈에 반함 → 몰래 프로필 염탐 → 우연한 대화 → 위기(읽씹 n일째) → 고백 직전", "그 사람"),
    (("전 애인", "전애인", "전남친", "전여친", "재회", "이별"), "재회 온도",
     "밤늦게 울린 카톡 → 답장 썼다 지우기 → 안 만나겠다고 다짐 → 위기(연락 D+1, 집 앞 마주침) → 의외의 진심 반전", "전 애인"),
    (("크리스마스",), "크리스마스 온도",
     "11월 예약·계획 → 이브 밤 준비 → 크리스마스 당일 출발 → 위기(예약·일정 꼬임 D-day) → 뜻밖의 감동 반전", "상대"),
    (("결혼", "부부", "신혼"), "결혼 온도",
     "신혼집 → 첫 명절 → 경제권 회의 → 위기(결혼 n일째) → 화해", "배우자"),
    (("대통령", "당선", "취임"), "지지율 온도",
     "취임식 → 첫 국무회의 → 정책 발표 → 위기(취임 n일째) → 지지율 발표", "비서실장"),
    (("창업", "사업", "가게", "카페 차"), "창업 온도",
     "사업자등록 → 첫 손님 → 첫 적자 → 위기(오픈 n일째) → 반전", "동업자"),
    (("동거",), "동거 온도", MILESTONES["동거"], "룸메이트"),
    (("커플", "연애", "궁합", "사귀", "썸"), "연애 온도", MILESTONES["연애"], "상대"),
]
_GENERIC_MILESTONES = "일이 시작되는 날 → 첫 번째 사건 → 점점 커지는 문제 → 위기(D+숫자) → 뜻밖의 반전"


def situation_profile(verb: str) -> Dict[str, str]:
    """상황 문구('짝사랑하면?')로 게이지 제목·이정표·단독 편 상대 역할을 찾는다(없으면 일반값)."""
    v = verb.replace(" ", "")
    for k, miles in MILESTONES.items():  # 기존 5개 상황(연애·동거·결혼 준비·여행·같은 팀)은 기존 이정표 그대로
        if k.replace(" ", "") in v:
            gauge = next((g for sv, g in SITUATIONS if sv.replace(" ", "").startswith(k.replace(" ", ""))), f"{k} 온도")
            partner = next((p for keys, _, _, p in SITUATION_PROFILES if any(x in k for x in keys)), "상대")
            return {"gauge": gauge, "milestones": miles, "partner": partner}
    for keys, gauge, miles, partner in SITUATION_PROFILES:
        if any(k.replace(" ", "") in v for k in keys):
            return {"gauge": gauge, "milestones": miles, "partner": partner}
    core = re.sub(r"(한다면|하게\s*된다면|하면|이라면|라면|된다면|면)\s*\??$", "", verb.strip()).strip()
    core = re.sub(r"\s+", "", core)[:6] or "상황"
    return {"gauge": f"{core} 온도", "milestones": _GENERIC_MILESTONES, "partner": "상대"}


def _josa(name: str, pair: tuple) -> str:
    """받침 있으면 pair[0], 없으면 pair[1]. 영문 MBTI 글자는 읽는 소리(N=엔만 받침) 기준."""
    last = name.strip()[-1]
    if last.isascii():
        return pair[0] if last.upper() == "N" else pair[1]
    return pair[0] if _has_batchim(name.strip()) else pair[1]


def _subject(m: "re.Match[str]", n: str) -> Dict[str, Any]:
    from pipeline.world_series import GAN_TRAITS, _mbti_palette

    t, l, g = m.group(f"{n}t"), m.group(f"{n}l"), m.group(f"{n}g")
    if t:
        t = t.upper()
        return {"type": "mbti4", "key": t, "name": t, "label": t, "palette": _mbti_palette(t), "sub": "성향",
                "facts": f"{t}: " + " / ".join(f"{ch}({MBTI_MEANING[ch]})" for ch in t) + "."}
    if l:
        l = l.upper()
        return {"type": "letter", "key": l, "name": l, "label": f"MBTI {l}", "palette": "fire" if l in "EJTS" else "water",
                "sub": "성향", "facts": f"{l}: {MBTI_MEANING[l]}."}
    stem = g[0]
    e = GAN_INFO[stem][0]
    return {"type": "gan", "key": stem, "name": g, "label": f"{g} 사주", "palette": ELEM_PALETTE[e], "sub": "같은 사주",
            "facts": f"{g}: {GAN_INFO[stem][1]} 같은 사주({e}). 성향 키워드: {GAN_TRAITS[stem]}."}


def _mbti_pair_note(x: Dict[str, Any], y: Dict[str, Any]) -> str:
    if x["type"] == "mbti4" and y["type"] == "mbti4":
        same = [a for a, b in zip(x["key"], y["key"]) if a == b]
        diff = [f"{a}↔{b}" for a, b in zip(x["key"], y["key"]) if a != b]
        return (f"같은 글자: {', '.join(same) or '없음'}. 다른 글자: {', '.join(diff) or '없음(같은 유형)'}. "
                "같은 글자는 편하고 잘 통하는 지점, 다른 글자는 부딪히지만 서로 끌리는 지점이다.")
    return ""


# 조합별 '현실 고증' (웹 조사 기반: Truity·Psychology Junkie·16Personalities 등 일반 MBTI 가이드의 반복 패턴).
# 글자별 일반 설명만으로는 막연한 이야기가 나오므로, 실제 연애에서 자주 겪는 행동 패턴을 사실·이정표로 직접 준다.
# 2026-12-20 사용자 피드백: "이야기가 무슨 소리인지 모르겠다. 각 MBTI 현실적인 특징을 더 공부해서 다시".
PAIR_REALITY: Dict[frozenset, Dict[str, str]] = {
    frozenset({"INFJ", "ENTP"}): {
        "facts": (
            "[현실 고증 — 이 행동만 소재로 쓸 것] "
            "INFJ: 약속과 계획을 중시해 일정을 미리 짜 두고, 관계가 어디로 가는지 확실히 알고 싶어 한다. "
            "서운해도 바로 말하지 않고 '괜찮아'라며 조용해지거나 혼자 정리하러 들어간다(말 대신 침묵으로 신호를 보냄). "
            "ENTP: 말하면서 생각을 정리하고, 재미로 반박하는 토론을 자주 건다(진심 아닌 장난). 계획은 열어 두고 즉흥을 좋아하며 루틴은 금방 지루해한다. "
            "ENTP는 INFJ의 '괜찮아'를 진짜 괜찮은 줄 안다. "
            "둘 다 N이라 밤새 상상·가치관 이야기를 하며 빠르게 가까워진다. "
            "관계 요령: INFJ는 서운함을 말로 꺼내고, ENTP는 말을 멈추고 INFJ 얼굴을 한번 살핀다."
        ),
        "milestones": ("썸(밤새 통화, 대화가 너무 잘 통함) → 첫 데이트(ENTP가 장난으로 반박, INFJ는 웃지만 조용해짐) → "
                       "백일 여행 준비(INFJ는 한 달 전부터 일정표) → 위기(여행 전날 ENTP가 '그냥 즉흥으로 가자'며 예약 취소, INFJ는 '괜찮아'라며 입을 닫음) → "
                       "화해(ENTP가 처음으로 말을 멈추고 '괜찮은 거 아니지?'라고 묻고, 예약을 다시 잡음)"),
    },
}


def is_whatif_topic(topic: str) -> bool:
    """주제 문구가 whatif 문법(쌍·단독·세상·기존 회전 후보 문구)으로 해석되는지."""
    t = (topic or "").replace(" ", "")
    if not t:
        return False
    if "온세상" in t or _ONLY_WORLD_RE.search(topic) or _parse_free_topic(topic):
        return True
    return any("".join(c["lines"]).replace(" ", "") == t for c in _candidates(0))


def _parse_free_topic(topic: str) -> Optional[Dict[str, Any]]:
    """자유 주제 문법을 후보 dict로. 형식에 안 맞으면 None."""
    topic = re.sub(r"\s+", " ", topic or "").strip()
    if not topic:
        return None
    mp = _PAIR_RE.match(topic)
    if mp:
        x, y = _subject(mp, "a"), _subject(mp, "b")
        verb = mp.group("sit")
        prof = situation_profile(verb)
        gauge = next((g for v, g in SITUATIONS if v.replace(" ", "") == verb.replace(" ", "")), prof["gauge"])
        pp = y["palette"] if y["palette"] != x["palette"] else _CONTRAST[x["palette"]]
        if x["type"] == y["type"] == "gan":
            a, b = x["key"], y["key"]
            return {"kind": "gan", "a": a, "b": b, "lines": [f"{x['label']}{_josa(x['label'], ('과', '와'))} {y['label']}가", verb],
                    "gaugeTitle": gauge, "revealKeys": _reveal_keys(a, b), "heroName": x["name"], "partnerName": y["name"],
                    "pairLabel": f"{x['name']} {y['name']}", "heroPalette": x["palette"], "partnerPalette": pp,
                    "facts": f"{x['facts'].split(' 성향 키워드')[0]} {y['facts'].split(' 성향 키워드')[0]} " + _gan_relation(a, b),
                    "milestones": prof["milestones"], "lens": "사주로 보면", "sit": verb}
        if x["type"] == y["type"] == "letter":
            a, b = x["key"], y["key"]
            lines = [f"MBTI {a}와 {b}가", verb] if a != b else [f"MBTI가 {a}인 사람끼리", verb]
            return {"kind": "mbti", "a": a, "b": b, "lines": lines, "gaugeTitle": gauge, "revealKeys": [],
                    "heroName": a, "partnerName": b, "pairLabel": f"{a}끼리" if a == b else f"{a}와 {b}",
                    "heroPalette": x["palette"], "partnerPalette": pp, "facts": f"{x['facts']} {y['facts']}",
                    "milestones": prof["milestones"], "lens": "MBTI로 보면", "sit": verb}
        both_mbti = x["type"] == y["type"] == "mbti4"
        lines = [f"{x['label']}끼리", verb] if both_mbti and x["key"] == y["key"] else \
            [f"{x['label']}{_josa(x['label'], ('과', '와'))} {y['label']}{_josa(y['label'], ('이', '가'))}", verb]
        real = PAIR_REALITY.get(frozenset({x["key"], y["key"]})) if both_mbti and "연애" in verb else None
        return {"kind": "mbti4", "a": x["key"], "b": y["key"], "lines": lines, "gaugeTitle": gauge, "revealKeys": [],
                "heroName": x["name"], "partnerName": y["name"], "pairLabel": f"{x['name']}{'끼리' if x['key'] == y['key'] else '와 ' + y['name']}",
                "heroPalette": x["palette"], "partnerPalette": pp,
                "facts": f"{x['facts']} {y['facts']} {_mbti_pair_note(x, y)} {(real or {}).get('facts', '')}".strip(),
                "milestones": (real or {}).get("milestones") or prof["milestones"],
                "lens": "MBTI로 보면" if both_mbti else "성향으로 보면", "sit": verb}
    ms = _SOLO_RE.match(topic)
    if ms:
        x = _subject(ms, "a")
        verb = ms.group("sit")
        prof = situation_profile(verb)
        role = prof["partner"]
        subj_str = f"{x['label']}{_josa(x['label'], ('이', '가'))}"
        if len(verb) > 14 and " " in verb:
            full = f"{subj_str} {verb}"
            words = full.split(" ")
            mid = len(full) / 2
            best_i, best_diff = 1, 999.0
            acc = 0
            for i in range(1, len(words)):
                acc += len(words[i - 1]) + (1 if i > 1 else 0)
                penalty = 2.0 if len(words[i - 1]) == 1 else 0.0
                diff = abs(acc - mid) + penalty
                if diff < best_diff:
                    best_diff, best_i = diff, i
            solo_lines = [" ".join(words[:best_i]), " ".join(words[best_i:])]
        else:
            solo_lines = [subj_str, verb]
        return {"kind": "solo", "a": x["key"], "b": "", "lines": solo_lines,
                "gaugeTitle": prof["gauge"], "revealKeys": [], "heroName": x["name"], "partnerName": role,
                "pairLabel": x["label"], "heroPalette": x["palette"], "partnerPalette": _CONTRAST[x["palette"]],
                "facts": f"{x['facts']} (상대 '{role}'는 이 성향 때문에 휘둘리거나 놀라는 조연이다.)",
                "milestones": prof["milestones"], "lens": "사주로 보면" if x["type"] == "gan" else "MBTI로 보면",
                "heroSub": x["sub"], "partnerSub": "조연", "sit": verb}
    mt = _TRAIT_RE.match(topic)
    if mt:
        x = _subject(mt, "a")
        role_raw = mt.group("role")
        tail = (mt.group("tail") or "특징").strip()
        is_female = role_raw.startswith("여")
        partner_role = "남자친구" if is_female else "여자친구"
        hero_name = f"{x['name']} {role_raw}"
        return {
            "kind": "solo", "a": x["key"], "b": "F" if is_female else "M",
            "lines": [hero_name, tail],
            "gaugeTitle": "연애 온도", "revealKeys": [], "heroName": hero_name, "partnerName": partner_role,
            "heroGender": "♀" if is_female else "♂", "partnerGender": "♂" if is_female else "♀",
            "pairLabel": hero_name, "heroPalette": x["palette"], "partnerPalette": _CONTRAST[x["palette"]],
            "facts": f"{x['facts']} (상대 '{partner_role}'가 연애 일상에서 직접 겪는 구체적 행동 패턴으로 보여준다.)",
            "milestones": "사귄 초반 → 데이트 날 → 연락·서운한 순간 → 위기(사귄 지 n일) → 의외의 심쿵 반전",
            "lens": "사주로 보면" if x["type"] == "gan" else "MBTI로 보면",
            "heroSub": x["sub"], "partnerSub": partner_role, "sit": tail,
        }
    mo = _OHENG_RE.match(topic)
    if mo:
        elem = mo.group("elem")
        role_raw = mo.group("role")
        tail = (mo.group("tail") or "특징").strip()
        is_female = role_raw.startswith("여")
        is_male = role_raw.startswith("남")
        partner_role = "남자친구" if is_female else ("여자친구" if is_male else "상대")
        hero_name = f"{elem} 많은 {role_raw}"
        pal = ELEM_PALETTE[elem]
        return {
            "kind": "solo", "a": elem, "b": "F" if is_female else ("M" if is_male else ""),
            "lines": [f"사주에 {elem} 많은", f"{role_raw} {tail}".strip()],
            "gaugeTitle": "오행 온도", "revealKeys": [], "heroName": hero_name, "partnerName": partner_role,
            "heroGender": "♀" if is_female else ("♂" if is_male else ""),
            "partnerGender": "♂" if is_female else ("♀" if is_male else ""),
            "pairLabel": f"사주 {elem} {role_raw}", "heroPalette": pal, "partnerPalette": _CONTRAST[pal],
            "facts": f"{OHENG_TRAITS[elem]} (상대 '{partner_role}'와의 일상·연애 장면으로 체감되게 보여준다.)",
            "milestones": "첫인상 → 가까워질 때 → 감정 흔들리는 순간 → 위기(D+숫자) → 의외의 반전 매력",
            "lens": "사주로 보면", "heroSub": f"{elem} 기운", "partnerSub": partner_role, "sit": tail,
        }
    my = _YEAR_RE.match(topic)
    if my:
        yr = my.group("year")
        cohort = re.sub(r"\s+", " ", my.group("cohort")).strip()
        tail = my.group("tail").strip()
        is_female = "여자" in cohort
        is_male = "남자" in cohort
        hero_name = cohort
        return {
            "kind": "solo", "a": yr, "b": cohort,
            "lines": [f"{yr}년 {cohort}", tail],
            "gaugeTitle": f"{yr} 대운 온도", "revealKeys": [], "heroName": hero_name, "partnerName": "주변 사람",
            "heroGender": "♀" if is_female else ("♂" if is_male else ""),
            "partnerGender": "♂" if is_female else ("♀" if is_male else ""),
            "pairLabel": f"{yr} {cohort}", "heroPalette": "fire", "partnerPalette": "water",
            "facts": (f"{yr}년은 불(화) 기운이 강하게 도는 해(2027 정미년: 촛불 정화 + 뜨거운 땅 미토). "
                      f"새로운 인연·자리 이동·표현력이 커지지만 조급함이나 감정 과열을 다스리는 쪽이 대운을 잡는다."),
            "milestones": f"{yr}년 초 시작 → 예상치 못한 제안·인연 → 흔들리는 시기(상반기) → 위기(D+숫자) → 하반기 반전",
            "lens": f"{yr}년 사주 흐름으로 보면", "heroSub": f"{yr} 주인공", "partnerSub": "주변 반응", "sit": tail,
        }
    return None



def _milestones(c: Dict[str, Any]) -> str:
    if c.get("milestones"):
        return c["milestones"]
    verb = c["lines"][-1]
    for k, v in MILESTONES.items():
        if k.replace(" ", "") in verb.replace(" ", ""):
            return v
    return situation_profile(verb)["milestones"] if c.get("kind") in ("mbti4", "solo") else MILESTONES["연애"]


def _tag_text(c: Dict[str, Any]) -> str:
    """마지막 '댓글 소환' 씬 문구. 쌍은 커플/조합, 단독은 그 유형을 아는 사람."""
    if c.get("kind") == "solo":
        return f"{c['pairLabel']} 아는 사람, 댓글로 데려와 주세요."
    if c.get("kind") == "mbti4" and not re.search(r"연애|커플|부부|결혼|사귀|썸|궁합", c.get("sit", "")):
        return f"{c['pairLabel']} 조합 아는 사람, 댓글로 데려와 주세요."
    return f"{c['pairLabel']} 커플 아는 사람, 댓글로 데려와 주세요."


# 영상 길이 프로필. short=GitHub 자동(20~40초), long=로컬 수동(약 60초). 말속도 약 3.8자/초 기준.
# 2026-12-17 사용자 피드백 "영상이 산만하다": 씬 수를 줄이고 씬당 한 문장을 온전히(컷 전환 감소),
# 밑밥→펀치 분할은 선택(편당 최대 1~2번), 숫자도 최소한으로.
LENGTH_PROFILES: Dict[str, Dict[str, Any]] = {
    "short": {"label": "30초 안팎(20~40초)", "scenes": "씬 6~8개(장면당 완결된 한 문장)", "total": (85, 140), "chars": "85~140자",
              "min_scenes": 6, "min_beats": 2, "beat_range": "2개", "max_beats": 3, "max_raw": 8,
              "punch_txt": "최대 1번까지만", "max_punch": 1, "nums": "1~2개", "contrast": "1번", "chapters": "2개", "reveal": "1개"},
    "long": {"label": "60초 안팎", "scenes": "씬 9~11개(장면당 완결된 한 문장)", "total": (185, 250), "chars": "190~240자",
             "min_scenes": 9, "min_beats": 3, "beat_range": "3~4개", "max_beats": 9, "max_raw": 16,
             "punch_txt": "최대 2번까지만", "max_punch": 2, "nums": "2~3개", "contrast": "1~2번", "chapters": "3개", "reveal": "1개"},
}


def length_profile(c: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    return LENGTH_PROFILES.get((c or {}).get("length") or "long", LENGTH_PROFILES["long"])


def _prompt(c: Dict[str, Any]) -> str:
    lp = length_profile(c)
    hook = " ".join(c["lines"])
    lens = c.get("lens", "사주로 보면")
    solo = c.get("kind") == "solo"
    strategy = reel_cta_strategy(c.get("service_key", ""), c.get("kind", ""), hook, c.get("next_title", ""))
    is_saju_bridge = (c.get("topic_group") == "사주연결") or bool(c.get("saju_bridge"))
    saju_note = (
        "\n[사주 연결 규칙 — 마지막 20% 안에서만]\n"
        "- 첫 훅·초반·중반(사건·위기)은 100% MBTI 연애 상황으로 공감시키고 사주 용어를 쓰지 마세요.\n"
        "- reveal 씬(마지막 20% 구간)에서만 '같은 MBTI라도 사주 기질(따뜻한/차분한 기운 등 쉬운 말)에 따라 반응이 갈린다'처럼 짧게 연결하세요.\n"
        if is_saju_bridge
        else ""
    )
    try:
        from pipeline.reel_dedupe import recent_events_summary
        recent_ev = recent_events_summary(10)
    except Exception:
        recent_ev = ""
    dedupe_note = (
        f"\n[최근 게시한 소재·사건 — 비슷한 핵심 사건/소품 반복 금지]\n{recent_ev}\n"
        if recent_ev
        else ""
    )
    if solo:
        intro = (f"당신은 한국 2030 타깃 숏폼 상황극 작가입니다. MBTIJU 채널의 '만약에' 상황극 릴스({lp['label']}) 내레이션을 JSON으로 쓰세요.\n"
                 f"이 편의 주인공은 {c['heroName']} 한 명입니다. 이 유형의 성향이 '{c['lines'][-1]}' 상황에서 어떻게 드러나는지를 이정표 순서로 보여 주고, "
                 f"마지막에 '{lens}'로 이유를 밝힌 뒤 '판정'을 내린다. 상대 역할 '{c['partnerName']}'는 주인공 때문에 놀라거나 휘둘리는 조연이다.\n"
                 "다른 채널 영상의 문장·전개를 흉내 내지 말 것.")
        cast = f"[주인공] {c['heroName']} (왼쪽 캐릭터, 이야기의 중심)   [조연] {c['partnerName']} (오른쪽 캐릭터)"
        fact_note = "[사용 가능한 사실 — 이 범위 밖의 MBTI/사주 주장은 만들지 말 것]"
        who = f"{c['heroName']}"
    else:
        intro = (f"당신은 한국 2030 타깃 숏폼 상황극 작가입니다. MBTIJU 채널의 '{'사주 궁합' if lens.startswith('사주') else 'MBTI 궁합'} 상황극' 릴스({lp['label']}) 내레이션을 JSON으로 쓰세요.\n"
                 f"이 시리즈의 고유 장치: 두 사람의 이야기를 이정표 순서로 보여 주고, 마지막에 '{lens}'로 이유를 밝힌 뒤 '판정'을 내린다.\n"
                 "다른 채널 영상의 문장·전개를 흉내 내지 말 것.")
        cast = f"[주인공] {c['heroName']} (왼쪽 캐릭터)   [상대] {c['partnerName']} (오른쪽 캐릭터)"
        fact_note = "[사용 가능한 사실 — 이 범위 밖의 사주/MBTI 주장은 만들지 말 것]"
        who = "이 커플"
    return f"""{intro}

[훅(첫 씬 내레이션, 그대로 사용)] {hook}
{cast}
{fact_note}
{c['facts']}
[이야기 이정표 — 이 순서로] {_milestones(c)}

[말투 — 가장 중요]
- 친구한테 썰 풀어주는 관찰자 해요체("~해요", "~했죠", "~래요", "~거든요"). 반말 문어체("~했다", "~이다") 금지.
- 설명하지 말고 장면만 보여준다. 결론은 말하지 않고 시청자가 웃게 둔다.
- 씬 하나 = 완결된 한 문장이 기본이다. 한 문장을 '쉼표로 끝나는 밑밥 씬 → 3~12자 펀치 씬'으로 나누는 것은 {lp['punch_txt']}(필수 아님, 가장 웃긴 한 곳에만).
- 구체적인 숫자는 {lp['nums']}만. 숫자를 늘어놓지 말 것.
- 기대를 뒤집는 대비 {lp['contrast']}(두 사람이 같은 순간 정반대로 움직이거나, 센 쪽이 오히려 물러서는 식).
- 짧은 대사를 따옴표로 1번만 인용(화면에 말풍선으로 뜬다). 대사 바로 앞에 누가 말했는지 이름을 밝힌다.
- 두 사람은 매번 정확한 이름 '{c['heroName']}', '{c['partnerName']}'로만 부른다. 한 글자로 줄이기(예: '{c['heroName'][0]}은', '{c['partnerName'][0]}이') 금지.
- 금지 표현(다른 채널 문구): {" / ".join(COUPLE_BANNED)}.

{STORY_RULES}{saju_note}{dedupe_note}
[작성 순서 — 반드시 이 순서로]
먼저 위 이정표를 따라 이 영상 전체를 "story" 필드에 한 편의 이야기(해요체, 공백 제외 {lp['chars']}, 훅으로 시작)로 끝까지 써 본다. 소리 내어 읽었을 때 끊김·비약·뜻 모를 말이 없어야 한다.
그다음 scenes는 그 story를 문장 순서대로 잘라 만든다(문장을 새로 지어내거나 순서를 바꾸지 말 것). 씬은 부드럽게 이어지므로, 씬이 바뀌어도 이야기가 그대로 흘러가야 한다.

[구조 — {lp['scenes']}, 내레이션 합계 공백 제외 {lp['chars']}. 이 분량을 넘기지 말 것]
1. role="hook": 훅 그대로.
2. role="beat" {lp['beat_range']}: 이정표 앞부분을 따라 두 사람 성향이 부딪히는 구체적 장면(장면마다 배경 전환·표정·소품으로 무엇을 하는지 한눈에 보이게!). beat에선 합·충·오행 같은 사주 용어 금지.
3. role="crisis" 1개: 이정표의 위기를 경과일/날짜와 함께 쓰되 반드시 완전한 문장으로(예: '보낸 지 3일째 밤', '헤어진 지 42일째', 'D+3' — 화면에 큰 D+n 날짜판이 자동 표시됨!). ddayLabel(예: '읽씹한 지', '헤어진 지', '냉전')을 함께 적으면 더 정확하다.
4. role="beat" 1개: 위기 직후 한쪽의 짧은 대사를 반드시 큰따옴표("...")로 1번 인용(화면에 타자 점 3개 → 말풍선이 자동 팝업됨!). 대사 앞에 누가 말했는지 이름을 밝힌다.
5. role="move" 1개: 한 사람이 평소 성향과 정반대로 움직이는 서툰 행동 + 핵심 포인트 chip 한 줄. 감동/공감 포인트.
6. role="reveal" {lp['reveal']}: 첫 reveal은 "{lens}," 로 시작해 위 [사용 가능한 사실]의 괄호 속 쉬운 말(예: '서로 끌어당겨 묶이는 짝', '정면으로 부딪히는 짝',
   '키워주고 챙겨주는', '다잡고 제어하는', 글자 뜻 풀이 등)을 그대로 살려 밝히고, 앞 장면(위기·서툰 행동)과 연결해 납득시킨다.
   '천간합', '극한다', '생한다', '수/화' 같은 용어는 쓰지 말 것. 사실에 없는 내용 금지.
7. role="verdict" 1개: "판정," 으로 시작하는 이 커플 한 줄 판정(음슴체, 뜻을 바로 이해할 수 있는 구체적 비유로. 애매한 수수께끼식 비유 금지).
8. role="tag" 1개 (목적별 단일 CTA — '{strategy['goal']}'): {strategy['tag_instruction']} (한 문장, URL·가격 언급 금지).

[필드 규칙 — 스토리와 화면 전환이 한눈에 보이도록 (2026-12-29 확정 스타일)]
1. text: 한자 금지. URL·가격·'프로필 링크'·'크레딧'·'회원가입' 금지. 씬당 3~28자.
2. prop(아래 목록)은 hook을 제외한 대사와 맞는 씬에만 편 전체 2~4개(연속 씬 중복 금지, crisis/말풍선 씬엔 자동으로 숨겨짐).
   prop 목록: {", ".join(PROPS)}
3. chip(요약 배지, '#' 기호 없이 2~11자 — 예: "그린라이트? 예의?", "MBTI x 사주 패턴")은 beat·move·reveal·verdict·tag 중 핵심 씬 2~4곳에만 배치한다(hook·말풍선·D+n 씬엔 넣지 않음).
4. chapter(2~6자)는 3곳: crisis 씬(예: "3일째 밤"), 첫 reveal 씬(예: "진짜 이유"), tag 씬("{strategy['chapter']}"). 첫 씬에는 없음.
5. backdrop: {", ".join(BACKDROPS)} 중. 장소·분위기 전환이 보이도록 편 전체 3~4곳을 번갈아 사용한다(hook과 beat1, 위기와 반전 등). 단, 쉼표로 이어지는 밑밥→펀치 씬은 같은 배경 유지.
6. focus: "both" | "hero" | "partner" (감정 강조 씬에선 주인공 solo로 시선 집중 후 다시 both로 전환).
7. action/partnerAction: {", ".join(ACTIONS)} 중 씬마다 생동감 있게(연속 2씬 이상 idle 금지). effect: {", ".join(EFFECTS)} 중 감정 포인트(question/dots/drop/exclaim/spark/heart)를 적극 활용.
8. hero/partner의 sub는 "~ 같은 사주" 또는 성향 한마디(8자 이내), traits는 3자 이내 단어 3개.
9. caption (반드시 아래 순서):
   (1) 첫 줄은 훅 그대로
   (2) 사건 요약 2~3줄 (대본을 그대로 복사하지 말고, 위기까지만 보여주고 결말은 숨김)
   (3) 시청자가 자기 상황에 대입할 수 있는 구체적 질문 1줄 (기계적인 '가능 vs 불가능' 반복 금지!)
   (4) 프로필 링크 안내 정확히 1줄: "회원가입 없이 무료 만세력 원국표와 사주·MBTI 미리보기는 프로필 링크에서 바로 확인할 수 있어요."
   (5) 해시태그 정확히 3개 (URL·가격 금지).

[출력 JSON]
{{"story": "훅으로 시작해 끝까지 이어지는 전체 이야기", "hero": {{"sub": "...", "traits": ["..","..",".."]}}, "partner": {{"sub": "...", "traits": ["..","..",".."]}},
 "caption": "...",
 "scenes": [{{"role": "hook", "text": "{hook}", "backdrop": "cafe", "focus": "both", "action": "surprise", "partnerAction": "idle", "effect": "question"}},
            {{"role": "beat", "text": "...", "prop": "phone", "backdrop": "mint", "focus": "hero", "action": "think", "partnerAction": "idle", "effect": "dots"}},
            {{"role": "crisis", "text": "...", "chapter": "3일째 밤", "ddayLabel": "읽씹한 지", "backdrop": "cafe", "focus": "both", "action": "surprise", "partnerAction": "idle", "effect": "exclaim"}},
            {{"role": "beat", "text": "...", "backdrop": "cafe", "focus": "both", "action": "lean", "partnerAction": "nod", "effect": "none"}},
            {{"role": "reveal", "text": "...", "chapter": "진짜 이유", "chip": "MBTI x 사주 패턴", "backdrop": "ocean", "focus": "both", "action": "point", "partnerAction": "nod", "effect": "spark"}},
            {{"role": "tag", "text": "...", "chapter": "결론", "chip": "내 흐름 확인", "backdrop": "cafe", "focus": "both", "action": "cheer", "partnerAction": "cheer", "effect": "heart"}}]}}"""


_SAJU_TERMS = re.compile(r"천간|합|충|오행|극한|상극|상생|일간")
_SAJU_TERMS_LITE = re.compile(r"천간|오행|극한|상극|상생|일간")  # MBTI/단독 편: '충전'·'합격' 같은 일상어 오탐 방지
_STIFF_END = re.compile(r"(했다|이다|였다|한다|된다|말했다)[.!]?$")
_ROLES = ("hook", "beat", "crisis", "move", "reveal", "verdict", "tag")


_EXAMPLE_BITS = COUPLE_BANNED


def _plan_problems(data: Any, reveal_keys: Optional[List[str]] = None, c: Optional[Dict[str, Any]] = None) -> List[str]:
    """대본 품질 검사. 빈 목록이면 통과."""
    if not isinstance(data, dict) or not isinstance(data.get("scenes"), list):
        return ["JSON 형식 아님"]
    sc = [x for x in data["scenes"] if isinstance(x, dict)]
    beats = [x for x in sc if x.get("role") == "beat"]
    roles = {x.get("role") for x in sc}
    texts = [str(x.get("text", "")).strip() for x in sc]
    probs = []
    lp = length_profile(c)
    if len(sc) < lp["min_scenes"]:
        probs.append(f"씬 {len(sc)}개")
    if len(beats) < lp["min_beats"]:
        probs.append(f"beat {len(beats)}개")
    for r in ("crisis", "move", "reveal", "verdict"):
        if r not in roles:
            probs.append(f"{r} 없음")
    terms_re = _SAJU_TERMS if not c or c.get("kind") == "gan" else _SAJU_TERMS_LITE
    if any(terms_re.search(str(x.get("text", "")) + str(x.get("chip", ""))) for x in beats):
        probs.append("beat에 사주 용어(반전 누설)")
    total = sum(len(re.sub(r"\s", "", t)) for t in texts)
    if not lp["total"][0] <= total <= lp["total"][1]:
        probs.append(f"내레이션 {total}자(목표 {lp['chars']})")
    stiff = [t for t in texts if _STIFF_END.search(t)]
    if len(stiff) >= 2:
        probs.append(f"문어체 종결 {len(stiff)}개(해요체로)")
    # 밑밥→펀치 분할은 선택. 너무 잦으면 컷이 잘게 쪼개져 산만해진다 (2026-12-17)
    punches = [texts[k + 1] for k in range(1, len(texts) - 1) if texts[k].endswith(",")]
    if len(punches) > lp.get("max_punch", 2):
        probs.append(f"밑밥→펀치 분할 {len(punches)}번(최대 {lp.get('max_punch', 2)}번, 나머지는 완결 문장으로)")
    if any(len(re.sub(r"\s", "", t)) > 14 for t in punches):
        probs.append("펀치 씬이 김(12자 이내)")
    copied = [b for b in _EXAMPLE_BITS if any(b in t for t in texts)]
    if copied:
        probs.append(f"레퍼런스 문구: {', '.join(copied)}")
    if c:
        short = short_name_hits(c, texts)
        if short:
            probs.append(f"이름 줄임: {', '.join(sorted(set(short)))} (정식 이름으로)")
    verdict = " ".join(str(x.get("text", "")) for x in sc if x.get("role") == "verdict")
    if verdict and not verdict.startswith("판정"):
        probs.append("verdict가 '판정,'으로 시작 안 함")
    if any(re.search(r"천간|극[해하한]|생[해하한]|[수화목금토]가 [수화목금토]", str(x.get("text", ""))) for x in sc if x.get("role") == "reveal"):
        probs.append("reveal에 사주 용어(쉬운 말로)")
    reveal_txt = " ".join(str(x.get("text", "")) for x in sc if x.get("role") == "reveal")
    if reveal_keys and not any(k in reveal_txt for k in reveal_keys):
        probs.append(f"reveal이 사실을 안 씀(필수 단어: {'/'.join(reveal_keys)})")
    return probs


# 대사 맛이 핵심이라 하루 1회 호출은 상위 모델로 (OpenAI 폴백 시엔 OPENAI_MODEL 기본값 사용)
WHATIF_MODEL = os.getenv("WHATIF_LLM_MODEL", "gemini-3.8-flash")
WHATIF_OPENAI_MODEL = os.getenv("WHATIF_OPENAI_MODEL", "gpt-6.2-sol")


def _gen_with_gemini_chain(prompt: str) -> Any:
    """3.8-flash는 503 과부하가 잦다. gpt-4o-mini로 떨어지면 대사 리듬이 무너지므로
    gemini-3.8-flash → gpt-6.2-sol(2026-12-04 비교 테스트에서 동급 이상) → gemini 3.7/3.5 순으로 시도하고,
    전부 실패할 때만 generate_json(기본 프로바이더 폴백)으로 간다."""
    from pipeline.script_gen import _generate_json_gemini, _generate_json_openai, generate_json

    for m in dict.fromkeys([WHATIF_MODEL, WHATIF_OPENAI_MODEL, "gemini-3.7-flash", "gemini-3.5-flash"]):
        try:
            if m.startswith("gemini"):
                return _generate_json_gemini(None, prompt, None, 0.85, m)
            return _generate_json_openai(None, prompt, None, 0.85, m)
        except Exception as e:  # noqa: BLE001
            print(f"  [WARN] {m} 실패: {str(e)[:90]}")
    return generate_json(None, prompt, temperature=0.85, model_name="gemini-2.5-flash")


# 컷이 빨라도 대사는 한 편의 이야기로 읽혀야 한다 (2026-12-06 사용자 피드백). 생성 프롬프트와 교정 패스가 공유.
STORY_RULES = """[스토리 규칙 — 말투보다 우선]
- 처음 보는 사람이 소리만 들어도 '누가, 어떤 상황에서, 무슨 일이 생겼고, 그래서 어떻게 됐는지'를 한 번에 이해해야 한다. 자막이 한 줄씩 끊겨도 앞뒤가 이어지는 하나의 이야기여야 한다.
- 이야기의 줄기는 하나. 처음에 나온 사건·물건 하나를 위기와 결말까지 끌고 가고, 중간에 새 설정·새 물건을 계속 꺼내지 않는다.
- 씬마다 사건은 하나. 앞 씬의 결과가 다음 씬의 원인이 되게 이어 쓴다("그래서", "그런데", "결국" 같은 이음말을 자연스럽게).
- 컷이 바뀌어도 문장이 중간에 끊긴 느낌이 없어야 한다. 밑밥 씬+펀치 씬은 이어 읽으면 완성된 한 문장이어야 하고, 밑밥만 들어도 무슨 말인지 짐작이 가야 한다.
- 키워드 나열이나 명사구로 끝내지 말고 완전한 문장으로 쓴다. 예(나쁨): "읽씹 D-2, 그 사람 바빠요." → 예(좋음): "고백하고 이틀째, 그 사람은 아직 읽기만 했어요." (이 예시 문장은 쓰지 말고 방식만 따를 것)
- 앞뒤 인과가 안 맞는 문장(반했는데 도망친다 등), 주어가 없어 누가 한 일인지 헷갈리는 문장, 뜻을 알 수 없는 비유는 금지. 반전이 있어도 왜 그런지 한 줄에서 납득돼야 한다.
- 주어를 분명히(이름 또는 '그 사람'). 어려운 단어와 줄임말 금지, 중학생도 바로 이해하는 쉬운 말.
- 성향 설명을 늘어놓지 말고, 성향이 드러나는 행동·장면으로 보여준다.
"""

STORY_EDIT_PROMPT = """당신은 숏폼 대본 감수자입니다. 아래는 이미 쓴 상황극 대본입니다. 영상은 컷이 빠르지만, 대사는 처음 보는 사람도 한 번에 이해하는 자연스러운 이야기여야 합니다.

[주제] {hook}
[등장] {cast}
{facts_block}
{story_block}[대본: 번호 | role | 대사]
{lines}

{rules}
[할 일]
1. 위 대본을 처음 듣는 사람 입장에서 읽고, 이해가 안 되거나 어색하거나 이야기가 끊기는 줄만 고친다. 멀쩡한 줄은 그대로 둔다.
2. 장면 개수·순서·role은 그대로. 번호 0의 hook 줄은 절대 바꾸지 않는다.
3. 줄 끝이 쉼표(,)였던 줄은 고친 뒤에도 쉼표로 끝내고, 쉼표가 아니었던 줄은 쉼표로 끝내지 않는다(다음 줄과 이어 읽는 구조 유지).
4. 줄마다 글자 수는 원래의 70~110% 안에서, 전체 글자 수는 원본보다 늘리지 말 것(영상 길이 제한. 늘려야 하면 다른 줄을 줄인다). 해요체 유지. 한자·URL·가격 금지. 사실 범위를 벗어난 사주/MBTI 주장 추가 금지(특히 reveal 줄).
5. 따옴표 대사가 있으면 누가 한 말인지 바로 앞 줄에서 분명히.
6. 줄마다 "그래서 왜?"를 물어 본다. 원인과 결과가 안 맞거나(예: 반했는데 도망, 답장 안 한 사람이 불분명), 앞 줄과 이어지지 않으면 이야기 흐름에 맞게 고친다. reveal 줄은 성향이 왜 그런 행동으로 이어지는지 쉬운 말로 한 번에 납득되게 쓴다(뜻이 모호한 말 금지).

[출력 JSON] {{"lines": [{{"i": 0, "text": "..."}}, ...], "fixed": [고친 줄 번호들], "reason": "무엇을 고쳤는지 한 줄"}}  (모든 줄을 번호 순서대로 반환)"""


STORY_AUDIT_PROMPT = """당신은 깐깐한 이야기 검수자입니다. 아래 대본을 '처음 듣는 사람'으로서 위에서 아래로 한 줄씩 따라가며 논리 오류만 찾아 고칩니다.

[주제] {hook}
[등장] {cast}
{facts_block}[대본: 번호 | role | 대사]
{lines}

[검사 항목 — 줄마다 확인]
A. 모순: 앞 줄에서 일어난 일과 반대되거나 맞지 않는 줄(예: 편지를 줬다고 해놓고 "편지보다 고백이 먼저"). 설정이 줄마다 바뀌는 것(첫 데이트는 배, 기념일엔 배표 없음 같은 뜬금없는 설정)도 모순.
B. 주어 불명: 누가 한 일인지, 누가 답장·행동한 건지 모호한 줄.
C. 뜻 불명: 처음 듣고 의미가 바로 안 잡히는 표현, 앞뒤 연결이 없는 줄("달력에 그려요"처럼 무엇을 왜 하는지 모르는 줄).
D. 인과 단절: 앞 줄의 결과가 다음 줄의 원인이 되지 않는 줄. 위기 → 행동 → 결과가 한 줄로 이어져야 한다.
E. reveal/verdict: 앞에서 보여준 사건과 실제로 이어지는 이유인지. 성향 설명이 사건과 무관하면 사건에 맞춰 다시 쓴다. verdict는 앞 사건의 결말과 모순 없이.

[고치는 법]
- 문제 있는 줄만 최소로 고친다. 이상 없으면 issues를 빈 배열로, 모든 줄을 그대로 반환.
- 장면 개수·순서·role 그대로, 번호 0 hook 줄은 변경 금지. 줄 끝 쉼표 여부 유지(쉼표 줄은 다음 줄과 이어 읽는 한 문장).
- 줄마다 글자 수 원래의 70~110%, 전체 글자 수는 원본보다 늘리지 말 것. 해요체, 쉬운 말, 한자·URL·가격 금지. 사실 범위 밖 사주/MBTI 주장 금지.
- 한 줄만으로 해결이 안 되면 인접한 두세 줄을 함께 고쳐도 된다(이야기가 이어지는 쪽이 우선).

[출력 JSON] {{"issues": [{{"i": 줄번호, "type": "A~E", "problem": "한 줄"}}], "lines": [{{"i": 0, "text": "..."}}, ...], "fixed": [고친 줄 번호들], "reason": "한 줄"}}  (lines는 모든 줄을 번호 순서대로)"""


def _story_edit(c: Dict[str, Any], plan: Dict[str, Any], rounds: int = 2) -> Dict[str, Any]:
    """최대 rounds 회 교정 후, 모순 검사(audit)를 최대 2회. 더 고칠 줄이 없으면 각 단계 중단."""
    for _ in range(rounds):
        if not _story_edit_once(c, plan):
            break
    for _ in range(2):
        if not _story_edit_once(c, plan, audit=True):
            break
    return plan


def _story_edit_once(c: Dict[str, Any], plan: Dict[str, Any], audit: bool = False) -> bool:
    """생성된 대본을 '처음 보는 사람이 이해되는가' 기준으로 한 번 더 교정. 검증 실패 시 원본 유지."""
    try:
        sc = [x for x in plan.get("scenes", []) if isinstance(x, dict)]
        if len(sc) < 5:
            return False
        lp = length_profile(c)
        lines = "\n".join(f"{i} | {x.get('role', '')} | {str(x.get('text', '')).strip()}" for i, x in enumerate(sc))
        cast = " / ".join(str(v) for v in (c.get("heroName"), c.get("partnerName"), c.get("short")) if v) or "주인공"
        facts = str(c.get("facts") or "").strip()
        prompt = (STORY_AUDIT_PROMPT if audit else STORY_EDIT_PROMPT).format(
            hook=" ".join(c.get("lines", [])), cast=cast,
            facts_block=(f"[사용 가능한 사실 — 이 범위 밖 주장 금지]\n{facts}\n" if facts else ""),
            lines=lines, rules=STORY_RULES,
            story_block=(f"[작성자가 먼저 쓴 전체 이야기 초안 — 대본이 이 흐름에서 벗어나 끊기면 이 흐름에 맞게 고칠 것]\n{str(plan.get('story')).strip()}\n\n" if plan.get("story") else ""),
        )
        data = _gen_with_gemini_chain(prompt)
        out = data.get("lines") if isinstance(data, dict) else None
        if audit and isinstance(data, dict):
            for it in (data.get("issues") or [])[:6]:
                if isinstance(it, dict):
                    print(f"  🔍 모순검사 #{it.get('i')} [{it.get('type')}] {str(it.get('problem', ''))[:70]}")
        if not isinstance(out, list) or len(out) != len(sc):
            print("  [INFO] 스토리 교정: 응답 형식 불일치, 원본 유지")
            return False
        new_texts = []
        changed = []
        for i, (orig, item) in enumerate(zip(sc, out)):
            o = str(orig.get("text", "")).strip()
            t = str((item or {}).get("text", "")).strip() if isinstance(item, dict) else ""
            n_o, n_t = len(re.sub(r"\s", "", o)), len(re.sub(r"\s", "", t))
            ok = bool(t) and orig.get("role") != "hook" and t != o
            ok = ok and (o.endswith(",") == t.endswith(",")) and 0.6 * n_o <= n_t <= 1.5 * n_o and n_t >= 3
            ok = ok and not re.search(r"https?://|[一-鿿]|\d{1,3}(,\d{3})*\s*원", t)
            # reveal("MBTI로 보면,")·verdict("판정,")의 머리말은 교정 중에도 유지
            lead = o.split(",")[0] + "," if orig.get("role") in ("reveal", "verdict") and "," in o[:10] else ""
            ok = ok and (not lead or t.startswith(lead))
            if ok:
                new_texts.append(t)
                changed.append(i)
            else:
                new_texts.append(o)
        total_new = sum(len(re.sub(r"\s", "", t)) for t in new_texts)
        if total_new > lp["total"][1] * 1.1 or total_new < lp["total"][0] * 0.9:
            print(f"  [INFO] 스토리 교정: 분량 이탈({total_new}자), 원본 유지")
            return False
        if not changed:
            print("  [INFO] 스토리 교정: 고칠 줄 없음")
            return False
        for x, t in zip(sc, new_texts):
            x["text"] = t
        for i in changed:
            print(f"  ✏️ 스토리 교정 #{i}: {lines.splitlines()[i].split(' | ', 2)[2]}  →  {new_texts[i]}")
        print(f"  [INFO] 스토리 교정 사유: {str(data.get('reason', ''))[:80]}")
        return True
    except Exception as e:  # noqa: BLE001
        print(f"  [WARN] 스토리 교정 건너뜀: {e}")
    return False


def _llm_plan(c: Dict[str, Any]) -> Dict[str, Any]:
    # 검수를 마친 대본을 그대로 렌더하고 싶을 때: WHATIF_PLAN_FILE=<plan.json> (LLM 재생성·교정 건너뜀)
    plan_file = os.getenv("WHATIF_PLAN_FILE", "").strip()
    if plan_file and Path(plan_file).is_file():
        print(f"  📄 저장된 대본 사용: {plan_file}")
        return json.loads(Path(plan_file).read_text(encoding="utf-8"))
    return _story_edit(c, _llm_plan_raw(c))


def _llm_plan_raw(c: Dict[str, Any]) -> Dict[str, Any]:
    from pipeline.world_series import world_prompt as _world_prompt, world_problems as _world_problems

    best: Optional[Dict[str, Any]] = None
    best_n = 99
    for attempt in range(3):
        try:
            data = _gen_with_gemini_chain(_world_prompt(c) if c["kind"] == "world" else _prompt(c))
        except Exception as e:  # noqa: BLE001
            print(f"  [WARN] whatif 대본 생성 실패 ({attempt + 1}/3): {e}")
            continue
        probs = _world_problems(data, c["short"]) if c["kind"] == "world" else _plan_problems(data, c.get("revealKeys"), c)
        if not probs:
            return data
        print(f"  [WARN] whatif 대본 검사 미통과 ({attempt + 1}/3): {', '.join(probs)}")
        if isinstance(data, dict) and isinstance(data.get("scenes"), list) and len(probs) < best_n:
            best, best_n = data, len(probs)
    if best is None:
        raise RuntimeError("whatif 대본 생성 실패")
    return best  # 가장 나은 안을 쓰고, 누락분은 _normalize가 보정


def _shots_for(text: str) -> int:
    """씬 안에서 카메라를 자르지 않는다(2026-12-17 '산만하다' 피드백). 씬당 카메라 1개가 천천히 움직이고 씬 사이는 크로스페이드."""
    return 1


def _normalize(c: Dict[str, Any], plan: Dict[str, Any]) -> Dict[str, Any]:
    hook = " ".join(c["lines"])
    strategy = reel_cta_strategy(c.get("service_key", ""), c.get("kind", ""), hook, c.get("next_title", ""))
    raw = [s for s in plan["scenes"] if isinstance(s, dict)]
    scenes: List[Dict[str, Any]] = []
    used_props: set = set()
    cam_i = 0
    beat_n = 0
    beats_seen = 0
    lp = length_profile(c)
    for i, s in enumerate(raw[:lp["max_raw"]]):
        if s.get("role") == "beat":
            beats_seen += 1
            if beats_seen > lp["max_beats"]:  # 길이 유지: 장면(beat) 상한 (밑밥/펀치 분할 포함)
                continue
        role = s.get("role") if s.get("role") in _ROLES else "beat"
        if i == 0:
            role = "hook"
        text = hook if role == "hook" else _clean_narration(fix_short_names(c, re.sub(r"[()（）\[\]]", "", str(s.get("text") or ""))))
        if not text:
            continue
        if role == "beat":
            beat_n += 1
            sid = f"beat{beat_n}"
        else:
            sid = role if role not in [x["id"] for x in scenes] else f"{role}{i}"
        # 2026-12-29 확정 스타일: hook엔 prop 금지(이름표 겹침 방지), 편당 최대 4개·연속 씬 금지
        prop = s.get("prop") if s.get("prop") in PROPS and s.get("prop") not in used_props else None
        if prop and (role == "hook" or len(used_props) >= 4 or (scenes and scenes[-1].get("prop"))):
            prop = None
        if prop:
            used_props.add(prop)
        if role == "tag":
            goal = strategy["goal"]
            nt = (c.get("next_title") or "").strip()
            nt_mbti = re.search(r"([IE][NS][TF][JP])", nt)
            if goal == "follow":
                has_follow = "팔로우" in text
                has_valid_next = (not nt) or (nt.rstrip("?") in text) or (bool(nt_mbti) and nt_mbti.group(1) in text)
                if not (has_follow and has_valid_next):
                    text = strategy["tag_fallback"]
            elif goal == "shares":
                if not any(k in text for k in ("보내", "공유")):
                    text = strategy["tag_fallback"]
            elif goal == "saves":
                if "저장" not in text:
                    text = strategy["tag_fallback"]
            elif not text:
                text = strategy["tag_fallback"]
        # 깔끔한 요약 배지(강제 '#' 제거, 최대 12자, 편당 최대 4개, hook 제외)
        raw_chip = sanitize_title(str(s.get("chip") or "")).strip().lstrip("#").strip()
        chips_used = sum(1 for x in scenes if x.get("chip"))
        chip = raw_chip[:12] if raw_chip and role != "hook" and chips_used < 4 else ""
        # 배경 전환: 밑밥→펀치만 같은 장소 유지, 위기/반전/결론/새 챕터 또는 1씬 경과 후 전환 허용
        want_bg = s.get("backdrop") if s.get("backdrop") in BACKDROPS else None
        prev_bg = scenes[-1]["backdrop"] if scenes else None
        if not prev_bg:
            backdrop = want_bg or "cafe"
        elif not want_bg or want_bg == prev_bg or scenes[-1]["text"].endswith(","):
            backdrop = prev_bg
        else:
            backdrop = want_bg
        focus = s.get("focus")
        solo = c["heroPalette"] if focus == "hero" else c["partnerPalette"] if focus == "partner" else None
        if role == "hook":
            cams = ["front"]
        else:
            cams = []
            for _ in range(_shots_for(text)):
                cams.append(CAM_CYCLE[cam_i % len(CAM_CYCLE)])
                cam_i += 1
        sc_obj: Dict[str, Any] = {
            "id": sid,
            "text": text,
            # 챕터 제목: 위기·반전·마무리(tag) 3곳에 표시해 마지막 엔드카드까지 맥락이 선명하게 전환됨
            "chapter": sanitize_title(str(s.get("chapter") or "")).strip()[:8] or None if role in ("crisis", "reveal", "tag") else None,
            "chip": chip or None,
            "prop": prop if role != "hook" else None,
            "gauge": 36.5,  # 온도계 폐지(2026-12-17). 렌더러 타입 호환용 고정값
            "gaugeLabel": None,
            "backdrop": backdrop,
            "cams": cams,
            "solo": solo,
            "action": s.get("action") if s.get("action") in ACTIONS else None,
            "partnerAction": s.get("partnerAction") if s.get("partnerAction") in ACTIONS else None,
            "effect": s.get("effect") if s.get("effect") in EFFECTS else None,
            # voxel TTS 함수가 쓰는 필드 (팔레트·무드)
            "palette": solo or c["heroPalette"],
            "partnerPalette": None if solo else c["partnerPalette"],
        }
        if isinstance(s.get("mg"), dict):
            sc_obj["mg"] = s["mg"]
        if str(s.get("ddayLabel") or "").strip():
            sc_obj["_ddayLabel"] = str(s["ddayLabel"]).strip()[:10]
        scenes.append(sc_obj)
    for sc in scenes:  # 반전·마무리 씬에 챕터 제목이 비어 있으면 기본 챕터로 채움
        if sc["id"] == "reveal" and not sc.get("chapter"):
            sc["chapter"] = "진짜 이유" if c.get("service_key") == "consult" else c.get("lens", "사주로 보면")
        if sc["id"] == "tag" and not sc.get("chapter"):
            sc["chapter"] = strategy["chapter"]
    # 모션그래픽: 위기 날짜판(D+n + 자연스러운 label)·대사 말풍선·펀치 숫자 (코드가 자동 배정)
    from pipeline.whatif_mg import assign_mg, dday_info

    extra = {}
    for sc in scenes:
        custom_lbl = sc.pop("_ddayLabel", "")
        if sc["id"] == "crisis" and not isinstance(sc.get("mg"), dict):
            info = dday_info(sc["text"])
            if info:
                n, auto_lbl = info
                extra["crisis"] = {"type": "dday", "n": n, "label": custom_lbl or auto_lbl}
    if not scenes or scenes[-1]["id"] != "tag":
        scenes.append({
            "id": "tag", "text": strategy["tag_fallback"],
            "chapter": strategy["chapter"],
            "chip": None,
            "gauge": 36.5, "gaugeLabel": None, "backdrop": scenes[-1]["backdrop"] if scenes else "garden", "cams": ["front"],
            "action": "cheer", "partnerAction": "nod", "effect": "heart",
            "palette": c["heroPalette"], "partnerPalette": c["partnerPalette"],
        })
    assign_mg(scenes, c["partnerName"], extra, names=[c["heroName"], c["partnerName"]])
    return {"scenes": scenes}


def _fit_words(text: str, n: int) -> str:
    """n자를 넘으면 단어 경계에서 자른다 ('꽃과 덩굴 같은 사주' → '꽃과 덩굴 같은'이 아니라 '꽃과 덩굴'). """
    text = text.strip()
    if len(text) <= n:
        return text
    words = text.replace("같은 사주", "").split()
    out = ""
    for w in words:
        if len((out + " " + w).strip()) > n:
            break
        out = (out + " " + w).strip()
    return out or text[:n]


def _cast(c: Dict[str, Any], plan: Dict[str, Any], key: str, gender: str) -> Dict[str, Any]:
    p = plan.get(key) or {}
    pal = c["heroPalette"] if key == "hero" else c["partnerPalette"]
    traits = [sanitize_title(str(t))[:4] for t in (p.get("traits") or []) if str(t).strip()][:3] or ["?", "?", "?"]
    return {
        "name": c["heroName"] if key == "hero" else c["partnerName"],
        "gender": gender,
        "sub": _fit_words(sanitize_title(str(p.get("sub") or "")), 10) or c.get("heroSub" if key == "hero" else "partnerSub") or ("같은 사주" if c["kind"] == "gan" else "성향"),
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
    length: str = "short",
    sheet_row: Optional[Any] = None,
    service_key: str = "",
    episode_id: str = "",
    next_title: str = "",
    series_badge: str = "",
) -> Dict[str, Any]:
    ffmpeg_bin = get_ffmpeg_path() or "ffmpeg"
    c = pick_topic(topic)
    c["length"] = length if length in LENGTH_PROFILES else "short"
    if c["kind"] == "world" and c["length"] == "short":
        print("  ⚠️ '온 세상/X만 있는 세상' 포맷은 구조상 60초급입니다. 쇼트 자동 트랙에서는 롱폼 탭으로 옮기세요. (이번엔 long 프로필로 진행)")
        c["length"] = "long"
    hook = " ".join(c["lines"])
    svc_key = (service_key or (getattr(sheet_row, "service_key", "") if sheet_row is not None else "") or c.get("service_key") or classify_service(hook)).strip()
    ep_id = (episode_id or (getattr(sheet_row, "episode_id", "") if sheet_row is not None else "")).strip()
    topic_grp = (getattr(sheet_row, "topic_group", "") if sheet_row is not None else "") or c.get("topic_group") or ""
    c["service_key"] = svc_key
    c["topic_group"] = topic_grp
    c["next_title"] = (next_title or "").strip()
    cta_strategy = reel_cta_strategy(svc_key, c["kind"], hook, c["next_title"])
    print("\n" + "=" * 65)
    print(f"🎭 [WHATIF] 상황극 릴스 엔진 시작: {hook} (서비스 연결: {svc_key})")
    print("=" * 65)

    world = c["kind"] == "world"
    print(f"\n[1/5] 🧠 {'시리즈 2(온 세상)' if world else '상황극'} 대본 생성 중...")
    if world:
        from pipeline.world_series import fix_name_josa, world_cast, world_caption, world_normalize

        plan = _llm_plan(c)
        fix_name_josa(plan)
        norm = world_normalize(c, plan)
    else:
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
        # 배경은 _normalize가 '장소가 바뀔 때만' 정한 값을 그대로 쓴다(공용 TTS 함수의 3연속 배경 강제 변경은 무시)
        merged["backdrop"] = src.get("backdrop") or ts.get("backdrop")
        scenes.append(merged)

    # 회차마다 성별 배치를 번갈아 (단, 주제에 여자친구/남자친구 등 성별이 명시된 경우 고정)
    flip = datetime.date.today().toordinal() % 2 == 1
    default_hero_g, default_partner_g = ("♀", "♂") if flip else ("♂", "♀")
    g_hero = c.get("heroGender") or default_hero_g
    g_partner = c.get("partnerGender") or default_partner_g
    active = {
        "id": f"whatif_{c['kind']}_{c['a']}{c['b']}",
        "title": hook,
        "titleLines": c["lines"],
        "endCard": cta_strategy["endcard"] if not world else reel_endcard_for_service(svc_key, kind=c["kind"], is_world=True),
        **({"seriesBadge": series_badge.strip()[:16]} if series_badge and series_badge.strip() else {}),
        **(world_cast(c, plan) if world else {
            "hero": _cast(c, plan, "hero", g_hero),
            "partner": _cast(c, plan, "partner", g_partner),
        }),
        "showGauge": False,  # 온도계 폐지 (2026-12-17 사용자 피드백)
        "series": "world" if world else "couple",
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
    # 게시 전 육안 검수용 콘택트 시트(4x3). WHATIF_REVIEW_HOLD=1 이면 게시하지 않고 여기서 멈춘다.
    contact_path = out_dir / "auto_whatif_contact.jpg"
    try:
        fps = max(0.1, 12 / max(total, 1.0))
        subprocess.run([ffmpeg_bin, "-v", "error", "-y", "-i", str(video_path), "-vf",
                        f"fps={fps:.4f},scale=270:-2,tile=4x3", "-frames:v", "1", str(contact_path)], check=True)
        print(f"  🖼️ 검수용 콘택트 시트: {contact_path}")
    except Exception as e:  # noqa: BLE001
        print(f"  [WARN] 콘택트 시트 생성 실패(게시와 무관): {e}")
    if os.getenv("WHATIF_REVIEW_HOLD", "").strip().lower() in ("1", "true", "yes"):
        print("  ⏸️ WHATIF_REVIEW_HOLD=1: 렌더·QA까지만 하고 게시는 건너뜁니다.")
        publish_insta = publish_youtube = False
    caption = _clean_caption_ig(world_caption(c, plan) if world else str(plan.get("caption") or ""), hook)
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
                    insta_result["id"], "reel", series="whatif_world" if world else "whatif", topic=hook, title=hook, hook=hook,
                    permalink=insta_result.get("link", ""),
                    variant={"engine": "whatif", "format": "whatif_world_v1" if world else "whatif_skit_v4_muse", "kind": c["kind"], "pair": f"{c['a']}{c['b']}",
                             "duration_s": total, "scenes": len(scenes), "hook_formula": "what_if", "length": c["length"],
                             "cta_goal": cta_strategy["goal"], "topic_group": topic_grp,
                             "next_title": c["next_title"], "series_badge": series_badge.strip()},
                )
        else:
            insta_result = {"error": vid.get("error", "Cloudinary 업로드 실패")}

    if publish_youtube:
        print("\n[5/5] ▶️ YouTube Shorts 업로드...")
        if os.getenv("YOUTUBE_REFRESH_TOKEN"):
            try:
                youtube_result = upload_shorts_to_youtube(
                    video_path=video_path, title=f"{hook} #Shorts",
                    description=adapt_caption_for_youtube(caption, service_key=svc_key, episode_id=ep_id),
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
    ap.add_argument("--length", choices=sorted(LENGTH_PROFILES), default="short", help="short=20~40초(자동), long=약 60초(로컬)")
    args = ap.parse_args()
    if args.plan_only:
        cand = pick_topic(args.topic)
        cand["length"] = args.length
        pl = _llm_plan(cand)
        if cand["kind"] == "world":
            from pipeline.world_series import fix_name_josa, world_normalize

            fix_name_josa(pl)
            normd = world_normalize(cand, pl)
        else:
            normd = _normalize(cand, pl)
        print(json.dumps({"topic": cand, "caption": pl.get("caption"), "normalized": normd}, ensure_ascii=False, indent=1))
    else:
        r = run_whatif_pipeline(topic=args.topic, publish_insta=not args.no_publish, publish_youtube=not args.no_publish, length=args.length)
        print(json.dumps(r, ensure_ascii=False, indent=1, default=str))
