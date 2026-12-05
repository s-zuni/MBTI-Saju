"""
WhatIfReel 모션그래픽(`mg`) 자동 배정. LLM이 아니라 코드가 대본 텍스트를 보고 '필요한 순간'에만 켠다.
렌더러: motion_reels/src/MotionGraphics.tsx

- 따옴표 대사가 있는 씬 → chat (말풍선)
- 밑밥(쉼표로 끝난 씬) 다음 펀치 씬에 숫자가 있으면 → bignum (숫자 키네틱 타이포)
- 커플 위기 씬의 "D+n" → dday,  시리즈 2의 비율(fact) → stat,  인구 전환(shift) → counter
한 편에 너무 많으면 산만하므로 chat/bignum은 각 최대 3개, 연속 두 씬에는 켜지 않는다.
"""
import re
from typing import Any, Dict, List, Optional

_QUOTE = re.compile(r"[\"“”'‘’]([^\"“”'‘’]{2,22})[\"“”'‘’]")
_NUM = re.compile(r"\d[\d,.]*\s?(?:만|억|천)?\s?(?:초|분|시간|일|주|달|개월|년|개|장|번|통|명|곳|병|잔|권|가지|칸|%|배|살|km|킬로)")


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


def assign_mg(scenes: List[Dict[str, Any]], speaker_them: str, extra: Optional[Dict[str, Dict[str, Any]]] = None,
              names: Optional[List[str]] = None) -> None:
    """scenes를 제자리에서 수정. extra: {씬 id: mg dict} (stat/counter/dday처럼 코드가 아는 사실).
    names: 화자 후보(대사 앞에 이름이 있으면 그 사람, 없으면 speaker_them)."""
    extra = extra or {}
    used = {"chat": 0, "bignum": 0}
    prev_on = False
    for i, sc in enumerate(scenes):
        sc.pop("mg", None)
        if sc["id"] in ("hook", "cta", "next", "tag", "score"):
            prev_on = False
            continue
        mg = extra.get(sc["id"])
        text = sc.get("text", "")
        if mg is None and not prev_on:
            q = _quote(text)
            if q and used["chat"] < 3:
                who = _speaker(text, names or [], speaker_them)
                mg = {"type": "chat", "who": who, "text": q, "side": "right" if names and who == names[0] else "left"}
                used["chat"] += 1
            elif i > 0 and scenes[i - 1].get("text", "").endswith(",") and used["bignum"] < 3:
                m = _NUM.search(text)
                if m:
                    mg = {"type": "bignum", "text": re.sub(r"\s+", " ", m.group(0)).strip()}
                    used["bignum"] += 1
        if mg:
            sc["mg"] = mg
        prev_on = bool(mg)


def dday_of(text: str) -> Optional[int]:
    m = re.search(r"D\s*\+\s*(\d{1,4})", text)
    return int(m.group(1)) if m else None
