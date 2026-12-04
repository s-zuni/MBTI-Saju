"""
'만약에' 시리즈 2: "만약 온 세상 사람이 ○○라면?" (2026-12-04 추가, whatif 엔진에서 시리즈 1과 하루씩 번갈아 게시)

레퍼런스: '온 세상이 INFP라면?' (202만 회) 나레이션 구조
  훅 → 현실 프레임(친구 때문에 생긴 작은 사건) → "저런 사람만 사는 세상은?" → 실제 비율 한 줄
  → "어느 날 아침 그 1명이 80억 명 전부" → 생활 영역별 세상 디테일(밑밥→펀치)
  → 은근히 좋은 점 → 하지만 문제 → 진짜 무서운 건(지구 규모) → 점수표 정리
  → 현실 복귀 콜백(프레임 사건 회수) → 댓글 태그 + 다음 편 예고 팔로우

사실(일간 이미지·성향 키워드, MBTI 글자 뜻·비율)은 코드가 넘기고 LLM은 세상 상상만 쓴다.
점수표·댓글 태그·다음 편 예고 문장은 코드가 만든다(정확한 다음 편 제목, 점수표와 자막 일치).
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


def next_world_title(c: Dict[str, Any]) -> str:
    cands = world_candidates()
    keys = [x["a"] for x in cands]
    nxt = cands[(keys.index(c["a"]) + 1) % len(cands)]
    return f"온 세상 사람이 {nxt['label']}라면"


# ---------------------------------------------------------------- LLM 대본
def world_prompt(c: Dict[str, Any]) -> str:
    from pipeline.whatif_runner import ACTIONS, EFFECTS, PROPS

    hook = " ".join(c["lines"])
    X = c["label"]
    return f"""당신은 한국 2030 타깃 숏폼 작가입니다. 3D 복셀 캐릭터가 나오는 50초 안팎 릴스 "{hook}" 의 내레이션을 JSON으로 쓰세요.

[대상] {X}
[사용 가능한 사실 — 성향은 이 키워드 범위에서만 상상, 사주·MBTI 이론 설명 금지]
{c['facts']}

[말투]
- 친구한테 상상 썰 풀어주는 관찰자 해요체("~해요", "~죠", "~래요", "~거든요"). "~했다/~이다" 문어체 금지.
- 설명하지 말고 장면으로 보여준다. 장면은 한국 일상 디테일로 구체적으로(카톡 답장, 단톡방, 지하철, 키오스크, 배달 요청사항, 회식, 엘리베이터, 편의점, 알람, 스토리 같은 것).
- 한 문장을 '쉼표로 끝나는 밑밥 씬 → 3~12자 펀치 씬'으로 쪼개는 것을 3번 이상.
- 숫자를 4개 이상, 단위는 전부 다르게. 실존 인물·브랜드·연예인 이름 금지.

[구조 — 순서대로, role 지정]
1. role="frame" 2개: 현실 주인공(흔한 한국 이름 2글자, '병민' 금지)이 {X} 친구 때문에 겪는 작고 구체적인 사건. 첫 씬은 "{{이름}}이가 ~" 로 시작.
2. role="wonder" 1개: "{{이름}}이는 생각해요. 저런 사람만 사는 세상은 어떨까?" 같은 한 줄.
3. role="fact" 1개: "{c['short']}는 ~한 사람이에요." 처럼 '{c['short']}'를 주어로 쓰고 실제 비율 "{c['ratio']}"를 그대로 넣는다(1~2문장).
4. role="shift" 1개: "어느 날 아침, 그 몇 명이 전부가 됐어요. 80억 명 전부요." 같은 전환(숫자는 비율에 맞게).
5. role="world" 5~6개: 그 세상의 하루. 씬마다 다른 생활 영역(출근길·연애·회사·가게·약속·밤·SNS·뉴스 등)이고, 키워드 성향이 극단으로 굴러간 웃긴 결과.
   첫 world 씬과 중간 1개에 chapter(2~5자, 예: "출근길", "회사")를 단다.
6. role="bright" 1개: "근데 이런 세상, 은근히 ~해요" 로 시작하는 좋은 점(규모를 키워 나라끼리·세계 단위 장면 1개 포함 가능).
7. role="problem" 1개: "하지만 문제는 ~예요" + 웃긴 예시.
8. role="scary" 1개: "근데 진짜 무서운 건 ~" 지구 규모로 과장된 하루(세계 경제, 올림픽, 선거 등).
9. scores(씬 아님, 별도 필드): 이 세상 점수표 4개. 앞 2개는 좋은 점, 뒤 2개는 나쁜 점.
   label은 2~6자("평화지수", "업무효율"), value는 "99점"·"12점" 같은 점수나 "만렙"·"멸종위기"·"초고도발전" 같은 말(5자 이내).
10. role="callback" 1~2개: 상상에서 깬 주인공. frame의 사건이 {X}다운 방식으로 마무리되는 펀치(대사 인용 가능).
댓글 태그·다음 편 예고 문장은 쓰지 말 것(시스템이 붙임).

[필드 규칙]
- text: 씬당 3~30자, 한자·URL·가격·'프로필 링크'·'회원가입' 금지. 전체 합계(공백 제외) 200~270자(점수표·태그·예고가 따로 붙어 영상은 55초 안팎).
- chip("#" 포함 2~6자)과 prop(목록 중 장면 명사에 맞는 것)은 frame·fact·world·bright·problem·scary 씬마다 하나씩, prop 반복 금지.
  prop 목록: {", ".join(PROPS)}
- action: {", ".join(ACTIONS)} 중. effect: {", ".join(EFFECTS)} 중.
- hero: 주인공 {{"name": "이름", "sub": "평범한 ~"(8자 이내)}}, typeTraits: {X} 특징 3자 이내 단어 3개.
- caption: 첫 줄은 훅 그대로, 2줄 장면 맛보기(점수·결말 숨김), "여러분 주변 {c['short']}는 어떤가요?" 질문, 해시태그 3개 이하.

[출력 JSON]
{{"hero": {{"name": "...", "sub": "..."}}, "typeTraits": ["..","..",".."], "caption": "...",
 "scores": [{{"label": "...", "value": "..."}}, {{"label": "...", "value": "..."}}, {{"label": "...", "value": "..."}}, {{"label": "...", "value": "..."}}],
 "scenes": [{{"role": "frame", "text": "...", "chip": "#...", "prop": "phone", "action": "think", "effect": "dots"}}]}}"""


_STIFF_END = re.compile(r"(했다|이다|였다|한다|된다|말했다)[.!]?$")
_NEED = ("frame", "wonder", "fact", "shift", "bright", "problem", "scary", "callback")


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
    if roles.count("world") < 5:
        probs.append(f"world {roles.count('world')}개")
    scores = data.get("scores")
    if not isinstance(scores, list) or len(scores) < 4 or not all(isinstance(s, dict) and s.get("label") and s.get("value") for s in scores[:4]):
        probs.append("scores 4개 아님")
    total = sum(len(re.sub(r"\s", "", t)) for t in texts)
    if not 180 <= total <= 290:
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


def score_text(scores: List[Dict[str, str]]) -> str:
    s = [f"{sanitize_title(str(x['label']))} {sanitize_title(str(x['value']))}" for x in scores[:4]]
    last = s[3][-1]
    code = ord(last) - 0xAC00
    end = "이에요" if (0 <= code <= 11171 and code % 28) or last.isdigit() else "예요"
    if s[3].endswith("점"):
        end = "이에요"
    return f"정리하면, {s[0]}, {s[1]}, 대신 {s[2]}, {s[3]}{end}."


def world_normalize(c: Dict[str, Any], plan: Dict[str, Any]) -> Dict[str, Any]:
    from pipeline.voxel_3d_runner import _clean_narration
    from pipeline.whatif_runner import ACTIONS, CAM_CYCLE, EFFECTS, PROPS, _shots_for

    hook = " ".join(c["lines"])
    tp, hp = c["typePalette"], c["heroPalette"]
    raw = [s for s in plan["scenes"] if isinstance(s, dict)]
    order = {"frame": 0, "wonder": 1, "fact": 2, "shift": 3, "world": 4, "bright": 5, "problem": 6, "scary": 7, "callback": 9}
    raw.sort(key=lambda s: order.get(s.get("role"), 4))  # 순서 보정 (안정 정렬)
    scores = [
        {"label": sanitize_title(str(x.get("label", "")))[:7], "value": sanitize_title(str(x.get("value", "")))[:6]}
        for x in (plan.get("scores") or []) if isinstance(x, dict)
    ][:4]
    while len(scores) < 4:
        scores.append({"label": ["공감능력", "평화지수", "업무효율", "실행력"][len(scores)], "value": ["만렙", "99점", "12점", "멸종위기"][len(scores)]})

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
            if counts.get("score", 0) == 0:  # 점수표는 상상의 끝(callback 직전)에
                add("score", score_text(scores), {}, backdrop="sunset", crowd=True, scores=scores, chapter_override="정리하면")
            add(role, text, s, backdrop=FRAME_BACKDROPS[0])
        elif role in ("frame",):
            add(role, text, s, backdrop=FRAME_BACKDROPS[0])
        elif role == "wonder":
            add(role, text, s, backdrop="sky")
        elif role == "shift":
            add(role, text, s, backdrop="garden", crowd=True)
        elif role == "fact":
            add(role, text, s, backdrop="mint")
        else:  # bright / problem / scary
            add(role, text, s, backdrop={"bright": "garden", "problem": "office", "scary": "sunset"}[role], crowd=role != "problem")
    if counts.get("score", 0) == 0:
        add("score", score_text(scores), {}, backdrop="sunset", crowd=True, scores=scores, chapter_override="정리하면")
    for sc in scenes:
        if sc.pop("chapter_override", None):
            sc["chapter"] = "정리하면"
            sc["chip"] = None
            sc["prop"] = None
    short = c["short"]
    add("cta", f"여러분 주변 {_eun(short)} 어떤가요? 댓글에 {short} 친구를 태그해 주세요.", {"action": "cheer", "partnerAction": "nod", "effect": "heart"},
        backdrop="garden")
    scenes[-1]["chip"] = "#친구태그"
    add("next", f"다음 편은 {next_world_title(c)}. 놓치지 않으려면 팔로우!", {"action": "point", "partnerAction": "cheer", "effect": "spark"},
        backdrop="garden", crowd=True)
    return {"scenes": scenes, "scores": scores}


def world_cast(c: Dict[str, Any], plan: Dict[str, Any]) -> Dict[str, Any]:
    from pipeline.whatif_runner import PALETTE_COLOR

    h = plan.get("hero") or {}
    name = sanitize_title(str(h.get("name") or "지우"))[:4] or "지우"
    traits = [sanitize_title(str(t))[:4] for t in (plan.get("typeTraits") or []) if str(t).strip()][:3] or ["?", "?", "?"]
    return {
        "hero": {"name": name, "sub": sanitize_title(str(h.get("sub") or "평범한 직장인"))[:10], "traits": ["현실", "주인공", "관찰자"],
                 "palette": c["heroPalette"], "color": PALETTE_COLOR.get(c["heroPalette"], "#ffe066")},
        "partner": {"name": c["short"], "sub": "80억 명 전부", "traits": traits,
                    "palette": c["typePalette"], "color": PALETTE_COLOR.get(c["typePalette"], "#ffe066")},
    }


def world_caption(c: Dict[str, Any], plan: Dict[str, Any]) -> str:
    hook = " ".join(c["lines"])
    cap = str(plan.get("caption") or "").strip()
    if not cap.startswith(hook):
        cap = f"{hook}\n\n{cap}"
    if "어떤가요" not in cap:
        cap += f"\n\n여러분 주변 {_eun(c['short'])} 어떤가요?"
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

