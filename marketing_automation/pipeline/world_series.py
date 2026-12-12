"""
'만약에' 시리즈 2: "만약 온 세상 사람이 ○○라면?" (2026-12-04 추가, whatif 엔진에서 시리즈 1과 하루씩 번갈아 게시)

레퍼런스: '온 세상이 INFP라면?' (202만 회) 나레이션 구조
  훅 → 현실 프레임(친구 때문에 생긴 작은 사건) → "저런 사람만 사는 세상은?" → 실제 비율 한 줄
  → "어느 날 아침 그 1명이 80억 명 전부" → 생활 영역별 세상 디테일(밑밥→펀치)
  → 은근히 좋은 점 → 하지만 문제 → 진짜 무서운 건(지구 규모) → 점수표 정리
  → 현실 복귀 콜백(프레임 사건 회수) → 댓글 태그 + 다음 편 예고 팔로우

사실(일간 이미지·성향 키워드, MBTI 글자 뜻·비율)은 코드가 넘기고 LLM은 세상 상상만 쓴다.
지구 운세표·댓글 유도·다음 편 예고 문장은 코드가 만든다(정확한 다음 편 제목, 운세표와 자막 일치).
2026-12-04 개정: 첫 게시(ENFP)가 레퍼런스 문구를 너무 따라 해서 고유 장치(지구 설정 변경 → 시계 타임라인 → 속보 → 지구 운세표)로
바꾸고, 레퍼런스 문구는 BANNED로 걸러 재생성한다.
"""
import re
from typing import Any, Dict, List, Optional

from pipeline.text_utils import sanitize_title

# 일간별 성향 키워드 (명리 통설 수준의 쉬운 말만)
GAN_TRAITS = {
    "갑": "곧게 뻗는 리더형, 자존심, 추진력, 굽히지 않음",
    "을": "유연함, 적응력, 끈기, 친화력, 실속",
    "병": "밝고 화끈함, 숨김없는 표현, 급함, 열정, 관심받기 좋아함",
    "정": "섬세함, 따뜻한 배려, 한 가지에 깊게 집중, 속으로 타는 감정",
    "무": "묵직함, 믿음직함, 포용력, 고집, 느긋함",
    "기": "실속, 세심한 돌봄, 현실적, 걱정 많음",
    "경": "결단력, 의리, 직설, 승부욕",
    "신": "예리함, 완벽주의, 깔끔함, 예민함",
    "임": "스케일 큼, 자유로움, 지혜, 속을 잘 안 보임",
    "계": "감수성, 직관, 조용한 배려, 상상력",
}

# MBTI 유형 비율(미국 표본, MBTI Manual 3판 추정치, %)
MBTI_PCT = {
    "ISTJ": 11.6, "ISFJ": 13.8, "INFJ": 1.5, "INTJ": 2.1, "ISTP": 5.4, "ISFP": 8.8, "INFP": 4.4, "INTP": 3.3,
    "ESTP": 4.3, "ESFP": 8.5, "ENFP": 8.1, "ENTP": 3.2, "ESTJ": 8.7, "ESFJ": 12.3, "ENFJ": 2.5, "ENTJ": 1.8,
}

# 회전 순서: MBTI 유형과 일간을 번갈아. INFP는 레퍼런스 영상과 겹쳐 맨 뒤.
WORLD_ORDER = [
    "ENFP", "병", "ISTJ", "임", "ENTP", "경", "INFJ", "정", "ESTJ", "갑", "INTP", "계", "ESFP", "신",
    "ISFJ", "을", "ENTJ", "무", "INTJ", "기", "ESFJ", "ISTP", "ENFJ", "ISFP", "ESTP", "INFP",
]

# 시리즈 2에 쓸 소품·배경 (렌더러 목록과 동일해야 함)
FRAME_BACKDROPS = ["cafe", "office"]
WORLD_BACKDROPS = ["office", "cafe", "garden", "mint", "ocean", "sunset", "sky"]


def _mbti_palette(t: str) -> str:
    if t[1] == "N":
        return "wood" if t[2] == "F" else "water"
    return "earth" if t[3] == "J" else "fire"


def _ratio_phrase_mbti(t: str) -> str:
    pct = MBTI_PCT[t]
    return "미국 기준 100명 중 1~2명" if pct < 2 else f"미국 기준 100명 중 {round(pct)}명쯤"


def world_candidates() -> List[Dict[str, Any]]:
    from pipeline.whatif_runner import ELEM_PALETTE, GAN_INFO, GAN_SUFFIX, MBTI_MEANING

    out: List[Dict[str, Any]] = []
    for key in WORLD_ORDER:
        if key in MBTI_PCT:
            label = key
            facts = (
                f"{key}: " + " / ".join(f"{ch}({MBTI_MEANING[ch]})" for ch in key)
                + f". 실제 비율: {_ratio_phrase_mbti(key)}."
            )
            ratio = _ratio_phrase_mbti(key)
            palette = _mbti_palette(key)
            kind_detail = "mbti"
        else:
            elem = GAN_INFO[key][0]
            label = f"{key}{GAN_SUFFIX[elem]} 사주"
            ratio = "10명 중 1명꼴"
            facts = (
                f"{key}{GAN_SUFFIX[elem]}: {GAN_INFO[key][1]} 같은 사주({elem} 기운). 성향 키워드: {GAN_TRAITS[key]}. "
                "태어난 날의 기운(일간)은 10가지라 대략 10명 중 1명꼴."
            )
            palette = ELEM_PALETTE[elem]
            kind_detail = "gan"
        out.append({
            "kind": "world",
            "detail": kind_detail,
            "a": key,
            "b": "",
            "label": label,  # "병화 사주" / "ENFP"
            "short": label.replace(" 사주", ""),  # "병화" / "ENFP"
            "lines": ["만약 온 세상 사람이", f"{label}라면?"],
            "ratio": ratio,
            "facts": facts,
            "typePalette": palette,
            "heroPalette": "metal" if palette != "metal" else "water",
            "partnerPalette": palette,
            "gaugeTitle": "",
            "revealKeys": [],
        })
    return out


def next_world_label(c: Dict[str, Any]) -> str:
    cands = world_candidates()
    keys = [x["a"] for x in cands]
    nxt = cands[(keys.index(c["a"]) + 1) % len(cands)]
    return f"전 인류 {nxt['label']}"


# ---------------------------------------------------------------- LLM 대본
def world_prompt(c: Dict[str, Any]) -> str:
    from pipeline.whatif_runner import ACTIONS, EFFECTS, PROPS

    from pipeline.whatif_runner import STORY_RULES

    hook = " ".join(c["lines"])
    X = c["label"]
    return f"""당신은 한국 2030 타깃 숏폼 작가입니다. MBTIJU 채널의 '지구 설정 바꾸기' 시리즈 "{hook}" 내레이션을 JSON으로 쓰세요.
이 시리즈의 고유 장치: ①현실의 작은 사건 → ②'지구 설정'을 전 인류 {X}로 바꿔 보는 시뮬레이션 → ③시계로 넘어가는 그 지구의 하루
→ ④뉴스 속보 → ⑤지구 운세표(시스템이 생성) → ⑥현실 복귀. 다른 채널 영상의 문장·전개를 흉내 내지 말고 이 장치로만 쓴다.

[대상] {X}
[사용 가능한 사실 — 성향은 이 키워드 범위에서만 상상, 사주·MBTI 이론 설명 금지]
{c['facts']}

[말투]
- 친구한테 상상 썰 풀어주는 관찰자 해요체("~해요", "~죠", "~래요", "~거든요"). "~했다/~이다" 문어체 금지.
- 설명하지 말고 장면으로 보여준다. 한국 2030 일상 디테일을 직접 골라 구체적으로(이 지시문에 예시 단어를 주지 않으니 대상 성향에 맞는 소재를 스스로 찾을 것).
- 한 문장을 '쉼표로 끝나는 밑밥 씬 → 3~12자 펀치 씬'으로 쪼개는 것을 3번 이상.
- 숫자를 4개 이상, 단위는 전부 다르게. 실존 인물·브랜드·연예인 이름 금지.
- 금지 표현(다른 채널 문구): 어느 날 아침 / 80억 명 전부 / 은근히 / 하지만 문제는 / 진짜 무서운 건 / 정리하면 / 만렙 / 멸종위기 / 상상에서 깬 / 저런 사람만 / 어떤가요 / 놓치지 않으려면 / 손편지 / 키오스크 / 배달 요청사항.

{STORY_RULES}
[구조 — 순서대로, role 지정]
1. role="frame" 2개: 현실 주인공(흔한 한국 이름 2글자)이 {X} 친구 때문에 겪는 작고 구체적인 사건. 두 번째 씬은 친구의 짧은 대사를 따옴표로 인용.
2. role="wonder" 1개: 주인공이 '지구 전체가 이 친구 같으면?' 하고 궁금해지는 한 줄(자기 말로).
3. role="fact" 1개: '{c['short']}'를 주어로 쓰고 실제 비율 "{c['ratio']}"를 그대로 넣는다(1~2문장).
4. role="shift" 1개: '지구 설정'을 바꾸는 한 줄. "설정"이라는 단어와 "전 인류"를 넣는다(예시 문장은 주지 않음).
5. role="world" 4~6개: 바뀐 지구의 하루를 시간 순서로. 각 장면 chapter에 시각("07:30", "12:10", "18:40", "02:00" 형식)을 단다(최소 3개 씬).
   씬마다 다른 생활 장면이고, 키워드 성향이 극단으로 굴러간 웃긴 결과.
6. role="news" 1~2개: "속보," 로 시작하는 지구 규모 뉴스(나라·세계 단위로 과장, 좋은 소식 1개·황당한 소식 1개).
7. fortunes(씬 아님, 별도 필드): 이 지구의 운세 4개. label은 "~운"(연애운·금전운·직장운·건강운·인간관계운·여행운·시험운 등에서 성향에 맞게),
   stars는 1~5 정수. 앞 2개는 4~5개, 뒤 2개는 1~2개.
8. role="callback" 1~2개: 현실로 돌아온 주인공. frame의 사건이 {X}다운 방식으로 마무리되는 펀치(친구 대사 인용 가능).
댓글 유도·다음 편 예고 문장은 쓰지 말 것(시스템이 붙임).

[필드 규칙]
- text: 씬당 3~30자, 한자·URL·가격·'프로필 링크'·'회원가입' 금지. 전체 합계(공백 제외) 200~290자.
- chip("#" 포함 2~6자)과 prop(목록 중 장면 명사에 맞는 것)은 frame·fact·world·news 씬마다 하나씩, prop 반복 금지.
  prop 목록: {", ".join(PROPS)}
- action: {", ".join(ACTIONS)} 중. effect: {", ".join(EFFECTS)} 중.
- hero: 주인공 {{"name": "이름", "sub": "평범한 ~"(8자 이내)}}, typeTraits: {X} 특징 3자 이내 단어 3개.
- caption: 첫 줄은 훅 그대로, 2줄 장면 맛보기(운세·결말 숨김), 내 주변 {c['short']} 친구를 떠올리게 하는 질문 한 줄(금지 표현 제외), 해시태그 3개 이하.

[출력 JSON]
{{"hero": {{"name": "...", "sub": "..."}}, "typeTraits": ["..","..",".."], "caption": "...",
 "fortunes": [{{"label": "연애운", "stars": 5}}, {{"label": "...", "stars": 4}}, {{"label": "...", "stars": 1}}, {{"label": "...", "stars": 2}}],
 "scenes": [{{"role": "frame", "text": "...", "chip": "#...", "prop": "phone", "action": "think", "effect": "dots"}}]}}"""


_STIFF_END = re.compile(r"(했다|이다|였다|한다|된다|말했다)[.!]?$")
_NEED = ("frame", "wonder", "fact", "shift", "news", "callback")
# 레퍼런스('온 세상이 INFP라면?') 고유 문구. 우리 영상에 나오면 베낀 것으로 보고 재생성
BANNED = ["어느 날 아침", "80억 명 전부", "은근히", "하지만 문제는", "진짜 무서운 건", "정리하면", "만렙", "멸종위기",
          "상상에서 깬", "저런 사람", "어떤가요", "놓치지 않으려면", "손편지", "키오스크", "배달 요청", "업무효율", "평화지수",
          "글 잘 읽었어요", "벨 누르지"]


def world_problems(data: Any, short: str = "") -> List[str]:
    if not isinstance(data, dict) or not isinstance(data.get("scenes"), list):
        return ["JSON 형식 아님"]
    sc = [x for x in data["scenes"] if isinstance(x, dict)]
    roles = [x.get("role") for x in sc]
    texts = [str(x.get("text", "")).strip() for x in sc]
    probs = []
    for r in _NEED:
        if r not in roles:
            probs.append(f"{r} 없음")
    if roles.count("world") < 4:
        probs.append(f"world {roles.count('world')}개")
    clocks = sum(1 for x in sc if x.get("role") == "world" and re.fullmatch(r"\d{1,2}:\d{2}", str(x.get("chapter") or "").strip()))
    if clocks < 3:
        probs.append(f"시각 챕터 {clocks}개")
    fo = data.get("fortunes")
    if not isinstance(fo, list) or len(fo) < 4 or not all(isinstance(x, dict) and str(x.get("label", "")).endswith("운") for x in fo[:4]):
        probs.append("fortunes 4개 아님")
    total = sum(len(re.sub(r"\s", "", t)) for t in texts)
    if not 180 <= total <= 310:
        probs.append(f"내레이션 {total}자")
    stiff = [t for t in texts if _STIFF_END.search(t)]
    if len(stiff) >= 2:
        probs.append(f"문어체 종결 {len(stiff)}개")
    punches = [texts[k + 1] for k in range(len(texts) - 1) if texts[k].endswith(",")]
    if len(punches) < 2:
        probs.append("밑밥→펀치 분할 부족")
    elif any(len(re.sub(r"\s", "", t)) > 14 for t in punches):
        probs.append("펀치 씬이 김(12자 이내)")
    fact = " ".join(t for t, r in zip(texts, roles) if r == "fact")
    if short and short not in fact:
        probs.append(f"fact에 '{short}' 없음")
    allt = " ".join(texts) + " " + str(data.get("caption") or "")
    hits = [b for b in BANNED if b in allt]
    if hits:
        probs.append(f"레퍼런스 문구: {', '.join(hits)}")
    name = str((data.get("hero") or {}).get("name") or "")
    if not name or "병민" in name:
        probs.append("주인공 이름 없음/예시 베낌")
    return probs


def _josa_i(name: str) -> str:
    """이름 + 호격형 '이'(받침 있으면 '이', 없으면 생략): 지민 → 지민이, 수아 → 수아."""
    if not name:
        return name
    code = ord(name[-1]) - 0xAC00
    return name + ("이" if 0 <= code <= 11171 and code % 28 else "")


def _eun(word: str) -> str:
    """은/는 (영문 MBTI는 마지막 글자 발음 기준: P·F → '는' 보다는 자연스러운 '는')."""
    last = word[-1]
    code = ord(last) - 0xAC00
    if 0 <= code <= 11171:
        return word + ("은" if code % 28 else "는")
    return word + "는"


_STAR_WORD = {1: "하나", 2: "둘", 3: "셋", 4: "넷", 5: "다섯"}


def fortune_rows(plan: Dict[str, Any]) -> List[Dict[str, str]]:
    rows = []
    for x in (plan.get("fortunes") or [])[:4]:
        if not isinstance(x, dict):
            continue
        try:
            n = max(1, min(5, int(x.get("stars", 3))))
        except (TypeError, ValueError):
            n = 3
        rows.append({"label": sanitize_title(str(x.get("label", "")))[:6] or "총운", "value": "★" * n, "n": n})
    defaults = [("연애운", 5), ("인간관계운", 4), ("금전운", 1), ("직장운", 2)]
    while len(rows) < 4:
        lb, n = defaults[len(rows)]
        rows.append({"label": lb, "value": "★" * n, "n": n})
    return rows


def fortune_text(rows: List[Dict[str, Any]]) -> str:
    s = [f"{r['label']} 별 {_STAR_WORD[r['n']]}" for r in rows[:4]]
    return f"이 지구의 운세는요, {s[0]}, {s[1]}, 그 대신 {s[2]}, {s[3]}."


def world_normalize(c: Dict[str, Any], plan: Dict[str, Any]) -> Dict[str, Any]:
    from pipeline.voxel_3d_runner import _clean_narration
    from pipeline.whatif_runner import ACTIONS, CAM_CYCLE, EFFECTS, PROPS, _shots_for

    hook = " ".join(c["lines"])
    tp, hp = c["typePalette"], c["heroPalette"]
    raw = [s for s in plan["scenes"] if isinstance(s, dict)]
    order = {"frame": 0, "wonder": 1, "fact": 2, "shift": 3, "world": 4, "news": 5, "callback": 9}
    raw.sort(key=lambda s: order.get(s.get("role"), 4))  # 순서 보정 (안정 정렬)
    scores = fortune_rows(plan)

    scenes: List[Dict[str, Any]] = []
    used_props: set = set()
    cam_i = 0
    world_i = 0
    counts: Dict[str, int] = {}

    def add(role: str, text: str, s: Dict[str, Any], **extra):
        nonlocal cam_i
        counts[role] = counts.get(role, 0) + 1
        sid = role if counts[role] == 1 else f"{role}{counts[role]}"
        prop = s.get("prop") if s.get("prop") in PROPS and s.get("prop") not in used_props else None
        if prop:
            used_props.add(prop)
        chip = sanitize_title(str(s.get("chip") or "")).strip()
        if chip and not chip.startswith("#"):
            chip = "#" + chip
        if role == "hook":
            cams = ["front"]
        else:
            cams = []
            for _ in range(_shots_for(text)):
                cams.append(CAM_CYCLE[cam_i % len(CAM_CYCLE)])
                cam_i += 1
        both = role in ("hook", "frame", "callback", "cta", "next")
        solo = None if both else (hp if role == "wonder" else tp)
        scenes.append({
            "id": sid,
            "text": text,
            "chapter": (sanitize_title(str(s.get("chapter") or "")).strip()[:6] or None),
            "chip": chip[:9] or None,
            "prop": prop,
            "gauge": 50.0,
            "gaugeLabel": None,
            "backdrop": extra.pop("backdrop"),
            "cams": cams,
            "solo": solo,
            "crowd": extra.pop("crowd", False),
            "action": s.get("action") if s.get("action") in ACTIONS else None,
            "partnerAction": s.get("partnerAction") if s.get("partnerAction") in ACTIONS else None,
            "effect": s.get("effect") if s.get("effect") in EFFECTS else None,
            "palette": solo or hp,
            "partnerPalette": None if solo else tp,
            **extra,
        })

    add("hook", hook, {}, backdrop="garden", crowd=True)
    for s in raw:
        role = s.get("role") if s.get("role") in order else "world"
        text = str(s.get("text") or "")
        m = re.match(r"\s*\[([^\]]{1,8})\]\s*", text)  # "[출근길] ..." 라벨은 자막에서 빼고 챕터로
        if m:
            text = text[m.end():]
            if not s.get("chapter"):
                s = {**s, "chapter": m.group(1)}
        text = _clean_narration(text)
        if not text:
            continue
        if role == "world":
            world_i += 1
            if world_i > 7:
                continue
            add(role, text, s, backdrop=WORLD_BACKDROPS[(world_i - 1) % len(WORLD_BACKDROPS)], crowd=world_i % 2 == 1)
        elif role == "callback":
            if counts.get("score", 0) == 0:  # 운세표는 상상의 끝(callback 직전)에
                add("score", fortune_text(scores), {}, backdrop="sunset", crowd=True, scores=scores, chapter_override=True)
            add(role, text, s, backdrop=FRAME_BACKDROPS[0])
        elif role in ("frame",):
            add(role, text, s, backdrop=FRAME_BACKDROPS[0])
        elif role == "wonder":
            add(role, text, s, backdrop="sky")
        elif role == "shift":
            add(role, text, s, backdrop="garden", crowd=True)
        elif role == "fact":
            add(role, text, s, backdrop="mint")
        else:  # news
            add("news", text, s, backdrop="office" if counts.get("news", 0) else "sunset", crowd=True)
    if counts.get("score", 0) == 0:
        add("score", fortune_text(scores), {}, backdrop="sunset", crowd=True, scores=scores, chapter_override=True)
    for sc in scenes:
        if sc.pop("chapter_override", None):
            sc["chapter"] = "지구 운세"
            sc["chip"] = None
            sc["prop"] = None
        if sc["id"] == "shift" and not sc.get("chapter"):
            sc["chapter"] = "설정 변경"
        if sc["id"] == "news":  # 시계 챕터가 속보까지 이어지지 않게
            sc["chapter"] = "그날 뉴스"
    short = c["short"]
    seed = sum(map(ord, c["a"]))
    cta = [
        f"딱 떠오르는 {short} 친구, 댓글로 불러와 주세요.",
        "이거 완전 내 친구다 싶으면, 댓글에 이름 남겨 주세요.",
        f"우리 {short} 친구는 몇 시 장면이었는지, 댓글로 알려 주세요.",
    ][seed % 3]
    add("cta", cta, {"action": "cheer", "partnerAction": "nod", "effect": "heart"}, backdrop="garden")
    scenes[-1]["chip"] = "#친구소환"
    add("next", f"다음 지구 설정은 {next_world_label(c)}. 팔로우해 두면 바로 떠요.",
        {"action": "point", "partnerAction": "cheer", "effect": "spark"}, backdrop="garden", crowd=True)

    # 모션그래픽: 사실(비율)·설정 변경(인구)은 코드가 아는 값으로, 대사·펀치 숫자는 자동 배정
    from pipeline.whatif_mg import assign_mg

    if c["detail"] == "mbti":
        stat = {"type": "stat", "of": 100, "n": max(1, round(MBTI_PCT[c["a"]])), "label": short, "caption": "100명 중 {n}명"}
    else:
        stat = {"type": "stat", "of": 10, "n": 1, "label": short, "caption": "10명 중 {n}명"}
    extra = {"fact": stat, "shift": {"type": "counter", "to": 8_000_000_000, "unit": "명", "label": f"전 인류 {short}"}}
    assign_mg(scenes, short, extra)
    for sc in scenes:  # 속보 씬은 하단 속보 배너
        if sc["id"].startswith("news") and "mg" not in sc:
            sc["mg"] = {"type": "news", "text": re.sub(r"^속보[,:]?\s*", "", sc["text"])}
    return {"scenes": scenes, "scores": scores}


def world_cast(c: Dict[str, Any], plan: Dict[str, Any]) -> Dict[str, Any]:
    from pipeline.whatif_runner import PALETTE_COLOR

    h = plan.get("hero") or {}
    name = sanitize_title(str(h.get("name") or "지우"))[:4] or "지우"
    traits = [sanitize_title(str(t))[:4] for t in (plan.get("typeTraits") or []) if str(t).strip()][:3] or ["?", "?", "?"]
    import datetime

    g = "♀" if datetime.date.today().toordinal() % 2 == 0 else "♂"  # 주인공 성별은 회차마다 번갈아
    return {
        "hero": {"name": name, "gender": g, "sub": sanitize_title(str(h.get("sub") or "평범한 직장인"))[:10], "traits": ["현실", "주인공", "관찰자"],
                 "palette": c["heroPalette"], "color": PALETTE_COLOR.get(c["heroPalette"], "#ffe066")},
        "partner": {"name": c["short"], "sub": "80억 명 전부", "traits": traits,
                    "palette": c["typePalette"], "color": PALETTE_COLOR.get(c["typePalette"], "#ffe066")},
    }


def world_caption(c: Dict[str, Any], plan: Dict[str, Any]) -> str:
    hook = " ".join(c["lines"])
    cap = str(plan.get("caption") or "").strip()
    if not cap.startswith(hook):
        cap = f"{hook}\n\n{cap}"
    for b in BANNED:  # 캡션에도 레퍼런스 문구 금지
        cap = cap.replace(b, "")
    return cap


def fix_name_josa(plan: Dict[str, Any]) -> None:
    """LLM이 '지민이가/수아이가'처럼 쓴 호칭을 받침에 맞게 고친다."""
    name = str((plan.get("hero") or {}).get("name") or "")
    if not name:
        return
    good = _josa_i(name)
    for s in plan.get("scenes") or []:
        if isinstance(s, dict) and isinstance(s.get("text"), str):
            t = s["text"]
            if good != name:  # 받침 있음: '지민가' → '지민이가'
                t = re.sub(rf"{name}(?!이)(가|는|를|도|한테|의)", rf"{good}\1", t)
            else:  # 받침 없음: '수아이가' → '수아가'
                t = t.replace(f"{name}이", name)
            s["text"] = t

