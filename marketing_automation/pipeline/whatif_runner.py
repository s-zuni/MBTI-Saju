"""
'만약에' 상황극 릴스 엔진 (기본 엔진, 2026-12-04 확정).

포맷: "병화 사주와 임수 사주가 연애한다면?" / "MBTI가 P인 사람끼리 결혼 준비한다면?"
- 훅은 짧고 직관적으로: [A 사주와 B 사주가 / 상황한다면?]
- 35초 안팎(내레이션 170~230자, 해요체 관찰자 말투), 컷 1~1.5초, 씬마다 소품 1개 + #특징 칩 1개, 상단 고정 '온도계', 챕터 제목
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
                "kind": "mbti", "a": a, "b": b, "lines": lines, "gaugeTitle": gauge, "revealKeys": [],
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
                "revealKeys": _reveal_keys(a, b),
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


def _series_today() -> str:
    """시리즈 1(couple: 'A와 B가 ~한다면?')과 시리즈 2(world: '온 세상 사람이 ~라면?')를 하루씩 번갈아.
    WHATIF_SERIES=couple|world 로 고정 가능."""
    forced = os.getenv("WHATIF_SERIES", "auto").strip().lower()
    if forced in ("couple", "world"):
        return forced
    return "world" if datetime.date.today().toordinal() % 2 == 1 else "couple"


def pick_topic(topic: str = "") -> Dict[str, Any]:
    """topic이 '병화 사주와 임수 사주가 연애한다면?'/'온 세상 사람이 ENFP라면?' 형식이면 그대로 쓰고,
    아니면 오늘의 시리즈에서 날짜 회전 + 최근 게시 중복 회피."""
    from pipeline.world_series import world_candidates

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


def _milestones(c: Dict[str, Any]) -> str:
    verb = c["lines"][-1]
    for k, v in MILESTONES.items():
        if k.replace(" ", "") in verb.replace(" ", ""):
            return v
    return MILESTONES["연애"]


def _prompt(c: Dict[str, Any]) -> str:
    hook = " ".join(c["lines"])
    return f"""당신은 한국 2030 타깃 숏폼 상황극 작가입니다. MBTIJU 채널의 '사주 궁합 상황극' 릴스(35초 안팎) 내레이션을 JSON으로 쓰세요.
이 시리즈의 고유 장치: 두 사람의 이야기를 이정표 순서로 보여 주고, 마지막에 '사주로 보면'으로 이유를 밝힌 뒤 '판정'을 내린다.
다른 채널 영상의 문장·전개를 흉내 내지 말 것.

[훅(첫 씬 내레이션, 그대로 사용)] {hook}
[주인공] {c['heroName']} (왼쪽 캐릭터)   [상대] {c['partnerName']} (오른쪽 캐릭터)
[사용 가능한 사실 — 이 범위 밖의 사주/MBTI 주장은 만들지 말 것]
{c['facts']}
[이야기 이정표 — 이 순서로] {_milestones(c)}

[말투 — 가장 중요]
- 친구한테 썰 풀어주는 관찰자 해요체("~해요", "~했죠", "~래요", "~거든요"). 반말 문어체("~했다", "~이다") 금지.
- 설명하지 말고 장면만 보여준다. 결론은 말하지 않고 시청자가 웃게 둔다.
- 한 문장을 두 씬에 나눠 '앞 씬은 쉼표로 끝나는 밑밥 → 다음 씬은 3~12자 펀치'로 쓰는 것을 2번 이상. 펀치는 밑밥의 기대를 받아치는 결과.
- 구체적인 숫자를 3~5개, 단위는 모두 다르게. 같은 숫자 반복 금지.
- 기대를 뒤집는 대비 최소 2번(두 사람이 같은 순간 정반대로 움직이거나, 센 쪽이 오히려 물러서는 식).
- 한 사람의 짧은 대사를 따옴표로 1~2번 인용(화면에 말풍선으로 뜬다). 대사 바로 앞에 누가 말했는지 이름을 밝힌다.
- 두 사람은 매번 정확한 이름 '{c['heroName']}', '{c['partnerName']}'로만 부른다. 한 글자로 줄이기(예: '{c['heroName'][0]}은', '{c['partnerName'][0]}이') 금지.
- 금지 표현(다른 채널 문구): {" / ".join(COUPLE_BANNED)}.

[구조 — 씬 11~14개, 내레이션 합계 공백 제외 170~240자]
1. role="hook": 훅 그대로.
2. role="beat" 3~5개: 이정표 앞부분을 따라 두 사람 성향이 부딪히는 구체적 장면. beat에선 합·충·오행 같은 사주 용어 금지.
3. role="crisis" 1개: 이정표의 위기 날짜 형식(괄호 기호 없이, 예 형식만 "식 D-숫자,") + 한쪽의 짧은 대사. 제3자 해설 금지.
4. role="beat" 1개: 위기에 대한 다른 쪽의 반응(웃기고 짠하게).
5. role="move" 1개: 한 사람이 평소 성향과 정반대로 움직이는 서툰 행동 + 사물 하나. 감동 포인트.
6. role="reveal" 1~2개: 첫 reveal은 "사주로 보면," 으로 시작해 위 [사용 가능한 사실]의 괄호 속 쉬운 말('서로 끌어당겨 묶이는 짝', '정면으로 부딪히는 짝',
   '키워주고 챙겨주는', '다잡고 제어하는' 등)을 그대로 살려 밝히고, 앞 장면(위기·서툰 행동)과 연결해 납득시킨다.
   '천간합', '극한다', '생한다', '수/화' 같은 용어는 쓰지 말 것. 사실에 없는 내용 금지.
7. role="verdict" 1개: "판정," 으로 시작하는 이 커플 한 줄 판정(음슴체, 이 커플만의 비유로. 예 형식만: "판정, ~하면 ~하는 사이. ~함.").
8. role="tag" 1개: 이 커플을 아는 친구를 댓글로 부르게 하는 한 줄(자기 말로).

[필드 규칙]
1. text: 한자 금지. URL·가격·'프로필 링크'·'크레딧'·'회원가입' 금지. 씬당 3~28자.
2. beat·crisis·move 씬마다 chip("#" 포함 2~6자)과 prop(아래 목록 중 장면 명사에 맞는 것) 하나씩. 같은 prop 반복 금지.
   prop 목록: {", ".join(PROPS)}
3. chapter(2~6자)는 3~4개 씬에만: 이정표 이름을 챕터로(예: 이정표가 "웨딩홀 투어"면 "웨딩홀"), crisis 씬, 첫 reveal 씬은 필수. 첫 씬에는 없음.
4. gauge(0~100)는 '{c['gaugeTitle']}'. beat는 높음(55~95)과 낮음(5~35)을 번갈아. crisis와 그 다음 beat는 0, move는 20~40, reveal·verdict·tag는 36.5이고 gaugeLabel="딱 좋은 온도".
5. focus: "both" | "hero" | "partner" (한 사람만 크게 보여줄 때). backdrop: {", ".join(BACKDROPS)} 중 장면에 맞게(같은 배경 3연속 금지).
6. action/partnerAction: {", ".join(ACTIONS)} 중. effect: {", ".join(EFFECTS)} 중.
7. hero/partner의 sub는 "~ 같은 사주" 또는 성향 한마디(8자 이내), traits는 3자 이내 단어 3개.
8. caption: 첫 줄은 훅 그대로, 2~3줄로 장면 요약(위기까지만, 결말은 숨김), "가능 vs 불가능, 댓글로 골라 주세요" 같은 토론 질문, 해시태그 3개 이하. URL·가격 금지.

[출력 JSON]
{{"hero": {{"sub": "...", "traits": ["..","..",".."]}}, "partner": {{"sub": "...", "traits": ["..","..",".."]}},
 "caption": "...",
 "scenes": [{{"role": "hook", "text": "{hook}", "gauge": 36.5, "backdrop": "cafe", "focus": "both", "action": "idle", "partnerAction": "idle", "effect": "none"}},
            {{"role": "beat", "text": "...", "chip": "#...", "prop": "letter", "gauge": 70, "backdrop": "cafe", "focus": "both", "action": "point", "partnerAction": "surprise", "effect": "heart"}}]}}"""


_SAJU_TERMS = re.compile(r"천간|합|충|오행|극한|상극|상생|일간")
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
    if len(sc) < 10:
        probs.append(f"씬 {len(sc)}개")
    if len(beats) < 3:
        probs.append(f"beat {len(beats)}개")
    for r in ("crisis", "move", "reveal", "verdict"):
        if r not in roles:
            probs.append(f"{r} 없음")
    if any(not x.get("chip") or x.get("prop") not in PROPS for x in beats):
        probs.append("chip/prop 누락 beat")
    if any(_SAJU_TERMS.search(str(x.get("text", "")) + str(x.get("chip", ""))) for x in beats):
        probs.append("beat에 사주 용어(반전 누설)")
    total = sum(len(re.sub(r"\s", "", t)) for t in texts)
    if not 150 <= total <= 250:
        probs.append(f"내레이션 {total}자")
    stiff = [t for t in texts if _STIFF_END.search(t)]
    if len(stiff) >= 2:
        probs.append(f"문어체 종결 {len(stiff)}개(해요체로)")
    punches = [texts[k + 1] for k in range(1, len(texts) - 1) if texts[k].endswith(",")]
    if not punches:
        probs.append("밑밥→펀치 분할 없음")
    elif any(len(re.sub(r"\s", "", t)) > 14 for t in punches):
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


def _llm_plan(c: Dict[str, Any]) -> Dict[str, Any]:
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
    for i, s in enumerate(raw[:15]):
        if s.get("role") == "beat":
            beats_seen += 1
            if beats_seen > 8:  # 35초 유지: 장면(beat)은 최대 8개 (밑밥/펀치 분할 포함)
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
        prop = s.get("prop") if s.get("prop") in PROPS and s.get("prop") not in used_props else None
        if prop:
            used_props.add(prop)
        if role == "tag" and "댓글" not in text:
            text = f"{c['pairLabel']} 커플 아는 사람, 댓글로 데려와 주세요."
        chip = sanitize_title(str(s.get("chip") or "")).strip()
        if chip and not chip.startswith("#"):
            chip = "#" + chip
        try:
            gauge = max(0.0, min(100.0, float(s.get("gauge", 50))))
        except (TypeError, ValueError):
            gauge = 50.0
        after_crisis = any(x["id"] == "crisis" for x in scenes)
        if role == "beat" and after_crisis:  # 위기 직후 반응 beat는 바닥 유지
            gauge = 0.0
        elif role == "beat" and ((scenes and scenes[-1]["text"].endswith(",")) or s.get("chapter")):
            pass  # 밑밥 다음 펀치 씬·새 챕터 첫 씬은 LLM 값 유지
        elif role == "beat":  # 온도계가 크게 출렁이도록 직전 씬과 고/저 교대 강제 (첫 beat는 높게)
            prev_high = bool(scenes) and scenes[-1]["id"] != "hook" and scenes[-1]["gauge"] >= 45
            gauge = min(gauge, 35.0) if prev_high else max(gauge, 55.0)
        if role == "crisis":
            gauge = 0.0
        if role == "move":
            gauge = max(15.0, min(gauge, 40.0))
        gauge_label = None
        if role in ("reveal", "verdict", "tag"):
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
        if sc["id"] == "reveal" and not sc.get("chapter"):  # 첫 reveal만 id가 "reveal"
            sc["chapter"] = "사주로 보면"
    # 모션그래픽: 위기 날짜판(D+n)·대사 말풍선·펀치 숫자 (코드가 자동 배정)
    from pipeline.whatif_mg import assign_mg, dday_of

    extra = {}
    for sc in scenes:
        if sc["id"] == "crisis" and dday_of(sc["text"]):
            extra["crisis"] = {"type": "dday", "n": dday_of(sc["text"])}
    if not scenes or scenes[-1]["id"] != "tag":
        scenes.append({
            "id": "tag", "text": f"{c['pairLabel']} 커플 아는 사람, 댓글로 데려와 주세요.", "chip": "#댓글소환",
            "gauge": 36.5, "gaugeLabel": "딱 좋은 온도", "backdrop": "garden", "cams": ["front", "orbitL"],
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
        "sub": _fit_words(sanitize_title(str(p.get("sub") or "")), 10) or ("같은 사주" if c["kind"] == "gan" else "성향"),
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
        merged["backdrop"] = src.get("backdrop") if world else (ts.get("backdrop") or src.get("backdrop"))  # 3연속 배경 보정 반영
        scenes.append(merged)

    # 회차마다 성별 배치를 번갈아 (같은 이름끼리 편도 ♂/♀로 구분)
    flip = datetime.date.today().toordinal() % 2 == 1
    g_hero, g_partner = ("♀", "♂") if flip else ("♂", "♀")
    active = {
        "id": f"whatif_{c['kind']}_{c['a']}{c['b']}",
        "title": hook,
        "titleLines": c["lines"],
        "endCard": ("내 일간·MBTI 확인은 프로필 링크" if world else "내 사주 궁합은? 프로필 링크"),
        **(world_cast(c, plan) if world else {
            "hero": _cast(c, plan, "hero", g_hero),
            "partner": _cast(c, plan, "partner", g_partner),
        }),
        "showGauge": not world,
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
                    variant={"engine": "whatif", "format": "whatif_world_v1" if world else "whatif_skit_v2", "kind": c["kind"], "pair": f"{c['a']}{c['b']}",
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
        pl = _llm_plan(cand)
        if cand["kind"] == "world":
            from pipeline.world_series import fix_name_josa, world_normalize

            fix_name_josa(pl)
            normd = world_normalize(cand, pl)
        else:
            normd = _normalize(cand, pl)
        print(json.dumps({"topic": cand, "caption": pl.get("caption"), "normalized": normd}, ensure_ascii=False, indent=1))
    else:
        r = run_whatif_pipeline(topic=args.topic, publish_insta=not args.no_publish, publish_youtube=not args.no_publish)
        print(json.dumps(r, ensure_ascii=False, indent=1, default=str))
