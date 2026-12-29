"""
WhatIfReel 모션그래픽(`mg`) 자동 배정. LLM이 아니라 코드가 대본 텍스트를 보고 '필요한 순간'에만 켠다.
렌더러: motion_reels/src/MotionGraphics.tsx

- 따옴표 대사가 있는 씬 → chat (말풍선, 최대 36자)
- 밑밥(쉼표로 끝난 씬) 다음 펀치 씬에 숫자가 있으면 → bignum (숫자 키네틱 타이포)
- 커플 위기 씬의 "D+n" / "D-n" / "읽씹 3일째" / "헤어진 지 42일" 등 → dday (상황에 맞는 label 포함)
- 시리즈 2의 비율(fact) → stat, 인구 전환(shift) → counter
- 한 편에 너무 많으면 산만하므로 chat/bignum은 각 최대 2개.
  단, crisis(dday) 직후의 reply/beat(chat)는 연속 2컷 클라이맥스 연출로 허용한다(읽씹 D+3 → 답장 말풍선).
"""
import re
from typing import Any, Dict, List, Optional, Tuple

_QUOTE = re.compile(r"[\"“”'‘’]([^\"“”'‘’]{2,36})[\"“”'‘’]")
_NUM = re.compile(r"\d[\d,.]*\s?(?:만|억|천)?\s?(?:초|분|시간|일|주|달|개월|년|개|장|번|통|명|곳|병|잔|권|가지|칸|%|배|살|km|킬로)")
_KR_DAY_WORDS = {"하루": 1, "이틀": 2, "사흘": 3, "나흘": 4, "닷새": 5, "엿새": 6, "이레": 7}

_DDAY_CONTEXT_LABELS: Tuple[Tuple[Tuple[str, ...], str], ...] = (
    (("읽씹", "답장", "안 읽", "무응답"), "읽씹한 지"),
    (("연락", "잠수", "두절"), "연락 끊긴 지"),
    (("헤어", "이별", "전 애인", "전애인", "전남친", "전여친"), "헤어진 지"),
    (("고백",), "고백한 지"),
    (("싸우", "싸운", "냉전", "다투"), "냉전"),
    (("사귀", "사귄", "만난", "만나", "기념일", "연애"), "만난 지"),
    (("결혼", "신혼", "식 "), "결혼까지"),
    (("마감", "발표", "제출"), "마감까지"),
    (("오픈", "창업", "개업"), "오픈"),
    (("여행",), "여행"),
    (("동거", "같이 산", "이사"), "같이 산 지"),
)


def _infer_dday_label(text: str, default: str = "벌써") -> str:
    for keys, label in _DDAY_CONTEXT_LABELS:
        if any(k in text for k in keys):
            return label
    return default


def _quote(text: str) -> Optional[str]:
    m = _QUOTE.search(text)
    return m.group(1).strip() if m else None


def _speaker(text: str, names: List[str], default: str) -> str:
    """따옴표 앞부분에서 마지막으로 언급된 이름 = 말한 사람 ('기념일 D-3, 을목: "…"' → 을목)."""
    q = re.search(r"[\"“'‘]", text)
    head = text[: q.start()] if q else text
    best, pos = default, -1
    for n in names:
        i = head.rfind(n)
        if i > pos:
            best, pos = n, i
    return best


def _sanitize_explicit_mg(mg: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(mg, dict):
        return None
    t = mg.get("type")
    if t == "chat" and str(mg.get("text") or "").strip():
        return {
            "type": "chat",
            "who": str(mg.get("who") or "그 사람").strip()[:12],
            "text": str(mg["text"]).strip()[:36],
            "side": "right" if mg.get("side") == "right" else "left",
        }
    if t == "dday":
        try:
            n = int(mg.get("n"))
        except (TypeError, ValueError):
            return None
        if 1 <= n <= 9999:
            out: Dict[str, Any] = {"type": "dday", "n": n}
            lbl = str(mg.get("label") or "").strip()[:10]
            if lbl:
                out["label"] = lbl
            return out
    if t == "bignum" and str(mg.get("text") or "").strip():
        return {"type": "bignum", "text": str(mg["text"]).strip()[:12]}
    return None


def assign_mg(scenes: List[Dict[str, Any]], speaker_them: str, extra: Optional[Dict[str, Dict[str, Any]]] = None,
              names: Optional[List[str]] = None) -> None:
    """scenes를 제자리에서 수정. extra: {씬 id: mg dict} (stat/counter/dday처럼 코드가 아는 사실).
    names: 화자 후보(대사 앞에 이름이 있으면 그 사람, 없으면 speaker_them)."""
    extra = extra or {}
    used = {"chat": 0, "bignum": 0}
    prev_type: Optional[str] = None
    for i, sc in enumerate(scenes):
        preserved = _sanitize_explicit_mg(sc.get("mg"))
        sc.pop("mg", None)
        if sc["id"] in ("hook", "cta", "next", "tag", "score"):
            prev_type = None
            continue
        mg = extra.get(sc["id"]) or preserved
        text = sc.get("text", "")
        if mg is None:
            q = _quote(text)
            # dday(위기) 직후 말풍선(chat)은 '읽씹한 지 D+3 -> 답장 도착' 클라이맥스로 연속 허용
            allow_chat = prev_type is None or prev_type == "dday"
            if q and allow_chat and used["chat"] < 2:
                who = _speaker(text, names or [], speaker_them)
                mg = {"type": "chat", "who": who, "text": q, "side": "right" if names and who == names[0] else "left"}
                used["chat"] += 1
            elif prev_type is None and i > 0 and scenes[i - 1].get("text", "").endswith(",") and used["bignum"] < 2:
                m = _NUM.search(text)
                if m:
                    mg = {"type": "bignum", "text": re.sub(r"\s+", " ", m.group(0)).strip()}
                    used["bignum"] += 1
        elif mg.get("type") == "chat":
            used["chat"] += 1
        elif mg.get("type") == "bignum":
            used["bignum"] += 1
        if mg:
            sc["mg"] = mg
            # 모션그래픽(FocusDim)이 켜지는 씬은 겹침 방지를 위해 prop/chip 비움
            sc["prop"] = None
            sc["chip"] = None
        prev_type = mg.get("type") if mg else None


def dday_info(text: str) -> Optional[Tuple[int, str]]:
    """텍스트에서 위기 경과일/D-day 숫자(n)와 자연스러운 한국어 라벨(label)을 추출."""
    if not text:
        return None
    m = re.search(r"D\s*([+-])\s*(\d{1,4})", text)
    if m:
        sign, n = m.group(1), int(m.group(2))
        default = "만난 지" if sign == "+" and "만난" in text else ("남은 날" if sign == "-" else "벌써")
        return n, _infer_dday_label(text, default)
    m2 = re.search(r"(\d{1,3})\s*일\s*(?:째|만|동안|넘게)", text)
    if m2:
        return int(m2.group(1)), _infer_dday_label(text, "벌써")
    for word, n in _KR_DAY_WORDS.items():
        if re.search(rf"{word}\s*(?:째|만|동안)", text):
            return n, _infer_dday_label(text, "벌써")
    return None


def dday_of(text: str) -> Optional[int]:
    info = dday_info(text)
    return info[0] if info else None
