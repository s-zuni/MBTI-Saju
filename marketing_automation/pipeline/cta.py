"""
콘텐츠 주제별 바이럴 알고리즘 트리거 + 고전환 CTA 매핑 (서비스: MBTIJU / mbtiju.com — 서비스 코드 기준으로 확인된 상품만 언급).

확인된 사실(MBTI-Saju 코드 기준)
- 메인 상품: '3년 심층 사주 리포트' (/premium). 올해 남은 기간 + 내년부터 3개년, 월별 좋은 달·조심할 달, 36개월 운의 지도,
  A4 20장 내외 PDF, 비회원 결제 가능. 결제 전 신청 화면에서 생년월일+성별만 넣으면 분야별(재물·커리어·인연·건강) 점수표 무료 미리보기.
  신청 시 '상대방 정보 포함(궁합 분석)' 옵션, MBTI 융합 선택 가능.
- 가입 없이 30초 무료 체험(일간·오행 요약), 가입 시 크레딧 지급, MBTI x 사주 첫 분석 무료(로그인).
- 크레딧 서비스: 연인 궁합, 재물/취직/이직 사주, 행운 여행지 분석, 타로, 자미두수('나의 수호별 찾기'), KBO 팬궁합.
- 신규 상품: 카카오톡 채널 1:1 사주·MBTI 상담
  - 상품: 한 가지 고민 상담 9,900원 (질문 1개) / 3문항 상담 19,900원
  - 채널 주소: https://pf.kakao.com/_xcdXJX/chat (환경변수 KAKAO_CHAT_URL로 덮어쓰기 가능)
  - 진행: 채널 채팅방에서 접수 양식 작성 -> 계좌이체 -> 입금 확인 후 평일 기준 24시간 이내 답변을 채팅방으로 전달
  - 접수는 24시간 가능, 회원가입 불필요
  - 답변 발송 전에는 전액 환불
  - 답변 방식(Threads 표기): "전문가가 검증하는 사주·MBTI 답변" ("AI 분석" 표현 금지)
  - 실시간/예약 상담은 준비 중이므로 언급 금지

100만 바이럴 CTA 3중 트리거 원칙
1. 공유/저장 트리거 (DM sends & Saves): "주변에 딱 떠오르는 친구한테 바로 보내주세요" -> 인스타 도달 알고리즘 1순위 신호
2. 댓글 키워드 트리거 (Comment Velocity): "댓글에 사주 남기거나..." -> 비팔로워 탐색탭/릴스탭 확산 가속 (단, 자동 전송/발송 약속 금지)
3. 프로필 링크 직결 (Conversion): "...급하신 분은 프로필 링크에서 30초 만에 무료로 먼저 확인해보세요!"
- 인스타(릴스/캐러셀)에는 URL/가격을 직접 쓰지 않음 (프로필 링크로만 안내).
- Threads 카톡 1:1 상담 답글 CTA에는 가격을 명시하지 않고, 카톡 채널 주소와 함께 '질문 1회 무료'로 부담 없이 유입을 유도한다.
- 코드로 확인되지 않은 과장 문구('1,000만 건 데이터', '전문가 수기 점검', 'A4 25장 이상', '50% 할인', '즉시 답변' 등) 절대 금지.
- narration(음성)에는 한자 금지 — 아래 문구는 모두 순수 한글.
"""
import os
import random
import re
from typing import Dict, List, Optional, Tuple
from urllib.parse import parse_qs, urlparse

# 카카오톡 채널 1:1 상담 주소 (환경변수로 덮어쓰기 가능)
KAKAO_CHAT_URL = os.getenv("KAKAO_CHAT_URL", "https://pf.kakao.com/_xcdXJX/chat")

# ─────────────────────────────────────────────────────────────
# 주제 → 서비스 딥링크 매핑 (Threads CTA 답글 전용)
# 라우트 근거: src/App.tsx (/relationship /gold /myluck /mate /premium),
#   RelationshipPage `type`=couple|married|marriage|reunion|crush, GoldPage `type`=wealth|business|job|jobchange,
#   MyLuckPage `type`=today|tarot|trip|jamidusu|kbo|mate. 페이지들은 `type`만 읽으므로 utm 쿼리가 붙어도 안전.
# ─────────────────────────────────────────────────────────────
SITE_BASE = "https://www.mbtiju.com"

# key -> (path, {query})
SERVICE_LINKS: Dict[str, Tuple[str, Dict[str, str]]] = {
    "crush": ("/relationship", {"type": "crush"}),
    "couple": ("/relationship", {"type": "couple"}),
    "marriage": ("/relationship", {"type": "marriage"}),
    "married": ("/relationship", {"type": "married"}),
    "reunion": ("/relationship", {"type": "reunion"}),
    "mate": ("/mate", {}),
    "wealth": ("/gold", {"type": "wealth"}),
    "business": ("/gold", {"type": "business"}),
    "job": ("/gold", {"type": "job"}),
    "jobchange": ("/gold", {"type": "jobchange"}),
    "jamidusu": ("/myluck", {"type": "jamidusu"}),
    "tarot": ("/myluck", {"type": "tarot"}),
    "today": ("/myluck", {"type": "today"}),
    "trip": ("/myluck", {"type": "trip"}),
    "premium": ("/premium", {}),
    "saju": ("/", {}),
}
SERVICE_KEYS = tuple(SERVICE_LINKS) + ("consult",)


def service_url(key: str, source: str = "threads", base: Optional[str] = None) -> str:
    """서비스 key의 딥링크(+UTM). consult는 카톡 채널 주소(UTM 없음). 알 수 없는 key는 홈(saju)."""
    if key == "consult":
        return KAKAO_CHAT_URL
    path, query = SERVICE_LINKS.get(key) or SERVICE_LINKS["saju"]
    key = key if key in SERVICE_LINKS else "saju"
    root = (base or SITE_BASE).rstrip("/")
    params = list(query.items()) + [
        ("utm_source", source), ("utm_medium", "social"), ("utm_campaign", f"cta_{key}"),
    ]
    qs = "&".join(f"{k}={v}" for k, v in params)
    return f"{root}{path}?{qs}"


# (key, 제목/태그에서 매칭할 단어, 본문에서 매칭할 강한 단어) — 순서가 우선순위.
_SERVICE_RULES: List[Tuple[str, Tuple[str, ...], Tuple[str, ...]]] = [
    ("crush", ("짝사랑", "외사랑", "고백", "썸"), ("짝사랑", "외사랑", "썸남", "썸녀")),
    ("reunion", ("재회", "전남친", "전여친", "전애인", "전 애인", "헤어진", "헤어지고", "헤어졌", "이별", "연락 올"),
     ("재회", "전남친", "전여친", "전애인", "전 애인")),
    ("married", ("부부", "남편", "아내", "신혼"), ("부부 궁합", "신혼 궁합")),
    ("marriage", ("결혼", "배우자", "웨딩", "혼인"), ("결혼 궁합", "배우자 궁합")),
    ("mate", ("캐릭터", "메이트", "치이카와", "찐친", "친구 궁합"), ("말랑 사주", "사주 메이트", "치이카와")),
    ("couple", ("궁합", "케미", "커플", "연애", "애인", "남친", "여친", "소개팅", "권태기"), ("궁합 분석",)),
    ("business", ("창업", "사업", "사장", "가게", "장사"), ()),
    ("jobchange", ("이직", "퇴사"), ()),
    ("job", ("취업", "취직", "면접", "합격", "승진"), ()),
    ("wealth", ("돈", "재물", "월급", "부자", "통장", "재테크", "금전", "재운"), ()),
    ("jamidusu", ("자미두수", "수호별", "명궁"), ("자미두수", "수호별")),
    ("tarot", ("타로",), ("타로",)),
    ("trip", ("여행",), ("여행지",)),
    ("today", ("오늘 운세", "오늘의 운세", "오늘 운"), ()),
    ("premium", ("3년", "대운", "내년", "새해", "신년", "정미년", "전환기"), ()),
]

_HINT_ALIASES = {
    "kakao": "consult", "카톡": "consult", "상담": "consult", "home": "saju", "홈": "saju", "만세력": "saju",
    "자미두수": "jamidusu", "3년": "premium", "리포트": "premium", "오늘운세": "today", "오늘의운세": "today",
}


def _match_rules(text: str, idx: int) -> str:
    for rule in _SERVICE_RULES:
        if any(w in text for w in rule[idx]):
            return rule[0]
    return ""


def classify_service(text: str, category: str = "", hint_key: str = "", topic_tag: str = "") -> str:
    """글(본문 전체)과 카테고리/태그/시트 '서비스 연결' 힌트로 연결할 서비스 key를 정한다.

    우선순위: hint_key > 제목(첫 줄)+태그의 키워드 > 본문의 강한 키워드 > 'saju'(홈 무료 만세력).
    본문 전체에서 '돈 됨', '창업' 같은 곁다리 단어로 오분류하지 않도록 본문은 짝사랑/재회/타로 등 주제 단어만 쓴다.
    """
    hint = (hint_key or "").strip()
    if hint:
        h = hint.lower().replace(" ", "")
        h = _HINT_ALIASES.get(h, _HINT_ALIASES.get(hint, h))
        if h in SERVICE_KEYS:
            return h
        hit = _match_rules(hint, 1)
        if hit:
            return hit
    body = (text or "").strip()
    title = f"{body.splitlines()[0] if body else ''} {topic_tag or ''}"
    return _match_rules(title, 1) or _match_rules(f"{body} {topic_tag or ''}", 2) or (
        "tarot" if (category or "").strip() == "타로" else "saju")


def key_from_url(url: str) -> str:
    """URL이 가리키는 서비스 key. 카톡이면 consult, mbtiju.com 외 URL은 ''."""
    u = (url or "").strip().rstrip(".,)")
    if "pf.kakao.com" in u:
        return "consult"
    pu = urlparse(u)
    host = pu.netloc.lower()
    if host not in ("mbtiju.com", "www.mbtiju.com"):
        return ""
    path = pu.path.rstrip("/") or "/"
    typ = (parse_qs(pu.query).get("type") or [""])[0]
    if path == "/":
        return "saju"
    if path in ("/mate", "/premium"):
        return path[1:]
    if path == "/myluck":
        return typ if typ in ("today", "tarot", "trip", "jamidusu", "mate") else "today"
    if path in ("/relationship", "/gold"):
        for k, (pth, q) in SERVICE_LINKS.items():
            if pth == path and q.get("type") == typ:
                return k
        return "couple" if path == "/relationship" else "wealth"
    return "saju"


_URL_RE = re.compile(r"https?://[^\s]+")


def extract_urls(text: str) -> List[str]:
    return [m.group(0).rstrip(".,)") for m in _URL_RE.finditer(text or "")]


def normalize_links(text: str, source: str = "threads") -> str:
    """텍스트 안의 mbtiju.com 링크를 정규 딥링크 + UTM으로 바꾼다(카톡/외부 링크는 그대로)."""
    def _sub(m):
        raw = m.group(0).rstrip(".,)")
        tail = m.group(0)[len(raw):]
        key = key_from_url(raw)
        if not key or key == "consult":
            return m.group(0)
        return service_url(key, source) + tail
    return _URL_RE.sub(_sub, text or "")


# 서비스별 Threads CTA 답글 템플릿 — 반말, 이모지 0, 가격 없음, 마지막 줄 URL.
# '무료'는 실제 무료인 곳(오늘의 운세, 만세력·사주 미리보기, 메이트 미리보기)에만 쓴다. 나머지는 '회원가입 없이 바로'.
SERVICE_THREADS_CTAS: Dict[str, List[str]] = {
    "crush": [
        "그 사람이랑 나 사이에 가능성 있는지 궁금하면\n짝사랑 사주로 회원가입 없이 바로 확인해봐\n{url}",
        "혼자 속앓이만 하지 말고 그 사람이랑 나의 인연 흐름부터 봐\n회원가입 없이 짝사랑 사주에서 바로 볼 수 있음\n{url}",
        "고백을 해도 될지 말지 고민이면\n생년월일 넣고 짝사랑 사주부터 확인해봐\n{url}",
    ],
    "couple": [
        "우리 둘 궁합이 진짜 궁금하면\n회원가입 없이 연인 궁합에서 바로 확인해봐\n{url}",
        "싸우는 패턴이랑 잘 맞는 포인트가 궁금하면\n생년월일만 넣고 연인 궁합부터 봐\n{url}",
    ],
    "marriage": [
        "결혼 상대로 이 사람이 맞는지, 결혼 타이밍이 궁금하면\n회원가입 없이 결혼 궁합에서 바로 확인해봐\n{url}",
        "결혼 인연이랑 타이밍은 사주로 한 번 짚어볼 만함\n생년월일 넣고 결혼 궁합 바로 확인해봐\n{url}",
    ],
    "married": [
        "우리 부부 궁합은 어떤지 궁금하면\n회원가입 없이 부부 궁합에서 바로 확인해봐\n{url}",
        "같이 사는데도 왜 이렇게 안 맞나 싶으면\n부부 궁합으로 둘의 결부터 확인해봐\n{url}",
    ],
    "reunion": [
        "그 사람이랑 다시 이어질 흐름이 있는지 궁금하면\n재회 사주로 회원가입 없이 바로 확인해봐\n{url}",
        "미련만 붙잡고 있기 전에 둘의 인연 흐름부터 봐\n회원가입 없이 재회 사주에서 바로 볼 수 있음\n{url}",
        "다시 연락해도 될지 고민이면\n생년월일 넣고 재회 사주부터 확인해봐\n{url}",
    ],
    "mate": [
        "내 사주가 9마리 말랑 메이트 중 누군지 궁금하면\n회원가입 없이 생년월일이랑 MBTI만 넣고 무료로 확인해봐\n{url}",
        "나랑 찰떡인 메이트, 상극인 메이트까지 바로 나옴\n가입 없이 생년월일만 넣으면 무료 미리보기 가능\n{url}",
    ],
    "wealth": [
        "내 돈이 들어오고 새는 흐름이 궁금하면\n회원가입 없이 재물 사주에서 바로 확인해봐\n{url}",
        "돈 모이는 시기가 언제인지 궁금하면\n생년월일 넣고 재물 사주부터 봐\n{url}",
    ],
    "business": [
        "창업이나 사업 해도 될지 고민이면\n회원가입 없이 창업 사주에서 바로 확인해봐\n{url}",
        "내 사주에 사업 기질이 있는지 궁금하면\n생년월일 넣고 사업 사주부터 봐\n{url}",
    ],
    "job": [
        "취업 운이 언제 열리는지 궁금하면\n회원가입 없이 취업 사주에서 바로 확인해봐\n{url}",
        "나한테 맞는 일이랑 합격 흐름이 궁금하면\n생년월일 넣고 취업 사주부터 봐\n{url}",
    ],
    "jobchange": [
        "이직이나 퇴사 타이밍 고민이면\n회원가입 없이 이직 사주에서 바로 확인해봐\n{url}",
        "지금 옮겨도 될지 계속 다녀야 할지 헷갈리면\n생년월일 넣고 이직 사주부터 봐\n{url}",
    ],
    "jamidusu": [
        "내 수호별이 궁금하면\n회원가입 없이 자미두수 풀이에서 바로 확인할 수 있음\n{url}",
        "사주랑 또 다른 관점으로 내 명궁이 궁금하면\n자미두수로 내 수호별 찾아봐\n{url}",
    ],
    "tarot": [
        "지금 고민의 답이 궁금하면\n회원가입 없이 타로에서 바로 카드 뽑아봐\n{url}",
        "3택 말고 내 상황 그대로 뽑아보고 싶으면\n타로에서 내 카드 바로 확인해봐\n{url}",
    ],
    "today": [
        "오늘 조심할 포인트가 궁금하면\n회원가입 없이 오늘의 운세 무료로 바로 확인해봐\n{url}",
        "요즘 흐름이 헷갈리면 오늘의 운세부터 체크해봐\n가입 없이 무료로 볼 수 있음\n{url}",
    ],
    "trip": [
        "내 사주에 맞는 행운의 여행지가 궁금하면\n회원가입 없이 여행지 분석에서 바로 확인할 수 있음\n{url}",
        "다음 여행지 못 정했으면 사주로 방향부터 잡아봐\n행운의 여행지 분석에서 바로 확인 가능\n{url}",
    ],
    "premium": [
        "특징만 알면 반쪽이고 앞으로 3년 흐름까지 봐야 계획이 섬\n올해 남은 기간부터 3년 치 재물·커리어·인연·건강 점수표는 신청 화면에서 무료로 볼 수 있음\n{url}",
        "앞으로 3년 중 언제 밟고 언제 조심할지 궁금하면\n좋은 달 조심할 달까지 담은 3년 심층 사주 리포트 확인해봐\n{url}",
    ],
    "saju": [
        "내 사주 8글자에 뭐가 깔려 있는지부터 봐야 패턴이 보임\n회원가입 없이 생년월일만 넣으면 만세력 원국표랑 기본 풀이 무료로 바로 나옴\n{url}",
        "MBTI는 알아도 내 일간이 뭔지 모르면 반쪽임\n가입 없이 무료 만세력 원국부터 뽑아봐\n{url}",
    ],
}


# 간접(URL 없음) CTA 답글 템플릿 — 프로필 링크로만 안내하되 주제에 맞는 서비스 이름을 한글로 명시한다.
# 반말, 이모지 0, 가격 없음, URL 없음. '무료'는 오늘의 운세·만세력·메이트·3년 점수표 미리보기에만 쓴다.
SERVICE_LABELS_KO: Dict[str, str] = {
    "crush": "짝사랑 사주", "couple": "연인 궁합", "marriage": "결혼 궁합", "married": "부부 궁합",
    "reunion": "재회 사주", "wealth": "재물 사주", "business": "창업 사주", "job": "취업 사주",
    "jobchange": "이직 사주", "jamidusu": "자미두수", "tarot": "타로", "today": "오늘의 운세",
    "trip": "여행 운세", "mate": "말랑 사주 메이트", "premium": "3년 사주 리포트",
}

SERVICE_INDIRECT_CTAS: Dict[str, List[str]] = {
    "crush": [
        "그 사람이랑 나 사이 궁금하면 프로필 링크에서 짝사랑 사주 봐봐",
        "고백할지 말지 고민이면 프로필 링크에서 짝사랑 사주부터 확인하고 가",
    ],
    "couple": [
        "우리 둘 궁합이 진짜 궁금하면 프로필 링크에서 연인 궁합 봐봐",
        "싸우는 패턴이랑 잘 맞는 포인트는 프로필 링크의 연인 궁합에서 확인하고 가",
    ],
    "marriage": [
        "결혼 타이밍이랑 배우자 인연이 궁금하면 프로필 링크에서 결혼 궁합 봐봐",
        "이 사람이랑 결혼해도 될지 헷갈리면 프로필 링크의 결혼 궁합부터 확인하고 가",
    ],
    "married": [
        "우리 부부 결이 어떤지 궁금하면 프로필 링크에서 부부 궁합 봐봐",
        "같이 사는데도 안 맞는 이유가 궁금하면 프로필 링크의 부부 궁합에서 확인하고 가",
    ],
    "reunion": [
        "다시 이어질 흐름이 있는지 궁금하면 프로필 링크에서 재회 사주 봐봐",
        "미련만 붙잡고 있기 전에 프로필 링크에서 재회 사주부터 확인하고 가",
    ],
    "wealth": [
        "내 돈이 들어오고 새는 흐름이 궁금하면 프로필 링크에서 재물 사주 봐봐",
        "돈 모이는 시기가 언제인지 프로필 링크의 재물 사주에서 확인하고 가",
    ],
    "business": [
        "창업이나 사업 해도 될지 고민이면 프로필 링크에서 창업 사주 봐봐",
        "내 사주에 사업 기질이 있는지 프로필 링크의 창업 사주에서 확인하고 가",
    ],
    "job": [
        "취업 운이 언제 열리는지 궁금하면 프로필 링크에서 취업 사주 봐봐",
        "나한테 맞는 일이랑 합격 흐름은 프로필 링크의 취업 사주에서 확인하고 가",
    ],
    "jobchange": [
        "이직이나 퇴사 타이밍 고민이면 프로필 링크에서 이직 사주 봐봐",
        "지금 옮겨도 될지 헷갈리면 프로필 링크의 이직 사주부터 확인하고 가",
    ],
    "jamidusu": [
        "내 수호별이 궁금하면 프로필 링크에서 자미두수 봐봐",
        "사주랑 또 다른 관점의 내 명궁은 프로필 링크의 자미두수에서 확인하고 가",
    ],
    "tarot": [
        "지금 고민의 답이 궁금하면 프로필 링크에서 타로 카드 뽑아봐",
        "내 상황 그대로 뽑아보고 싶으면 프로필 링크의 타로에서 확인하고 가",
    ],
    "today": [
        "오늘 조심할 포인트가 궁금하면 프로필 링크에서 무료 오늘의 운세 봐봐",
        "요즘 흐름이 헷갈리면 프로필 링크의 무료 오늘의 운세부터 체크하고 가",
    ],
    "trip": [
        "내 사주에 맞는 행운의 여행지가 궁금하면 프로필 링크에서 여행 운세 봐봐",
        "다음 여행지 못 정했으면 프로필 링크의 여행 운세로 방향부터 잡고 가",
    ],
    "mate": [
        "내 사주가 9마리 중 누구랑 닮았는지 궁금하면 프로필 링크에서 무료 말랑 사주 메이트 봐봐",
        "나랑 찰떡인 메이트가 궁금하면 프로필 링크의 무료 말랑 사주 메이트 미리보기 찍고 가",
    ],
    "premium": [
        "앞으로 3년 흐름이 궁금하면 프로필 링크에서 3년 사주 리포트 봐봐\n올해 남은 기간부터 점수표 미리보기는 무료로 볼 수 있음",
        "언제 밟고 언제 조심할지 궁금하면 프로필 링크의 3년 사주 리포트부터 확인하고 가",
    ],
}


def service_indirect_cta(key: str, seed: Optional[int] = None) -> str:
    """서비스 key에 맞는 간접(URL 없음) CTA 답글. 템플릿이 없는 key(saju/consult)는 빈 문자열."""
    tpls = SERVICE_INDIRECT_CTAS.get(key)
    if not tpls:
        return ""
    rng = random.Random(seed) if seed is not None else random
    return rng.choice(tpls)


def retarget_indirect_cta(main_post: str, cta_text: str, category: str = "", topic_tag: str = "",
                          hint_key: str = "") -> Tuple[str, str]:
    """링크 없는 간접 CTA를 주제 서비스 이름이 들어간 문구로 맞춘다(URL 추가 없음). 반환: (텍스트, 결정 로그)."""
    old = cta_text or ""
    key = classify_service(main_post, category, hint_key, topic_tag)
    if key in ("saju", "consult"):
        return old, f"keep(indirect, classified={key})"
    label = SERVICE_LABELS_KO.get(key, "")
    if not label or label in old:
        return old, f"keep(indirect already names {label or key})"
    seed = sum(ord(c) for c in (main_post or "")[:60])
    new = service_indirect_cta(key, seed=seed)
    return (new or old), f"indirect -> {key} ({label})"


def service_threads_cta(key: str, seed: Optional[int] = None, source: str = "threads",
                        base: Optional[str] = None, kakao_url: Optional[str] = None) -> str:
    """서비스 key에 맞는 Threads CTA 답글 본문(마지막 줄 URL). consult는 카톡 상담 템플릿."""
    rng = random.Random(seed) if seed is not None else random
    if key == "consult":
        _, _, tpl = rng.choice(CTA_PLANS["consult"])
        return tpl.format(url=kakao_url or KAKAO_CHAT_URL)
    tpl = rng.choice(SERVICE_THREADS_CTAS.get(key) or SERVICE_THREADS_CTAS["saju"])
    return tpl.format(url=service_url(key, source, base=base))


def retarget_threads_cta(main_post: str, cta_text: str, category: str = "", topic_tag: str = "",
                         cta_kind: str = "", hint_key: str = "", source: str = "threads"
                         ) -> Tuple[str, str]:
    """게시 직전 CTA 답글을 글 주제에 맞게 재조정한다. 반환: (새 CTA 텍스트, 결정 로그).

    - 카톡 상담 CTA(유형/링크)는 유지
    - 링크 없는 간접 CTA(프로필 유도)는 URL 없이 주제 서비스 이름만 맞춤(retarget_indirect_cta)
    - 분류가 구체 서비스이고 기존 링크가 다른 서비스/홈이면 서비스 템플릿으로 교체
    - 이미 같은 서비스면 UTM만 정규화, 분류가 saju(기본)면 문구 유지 + 링크 정규화
    """
    old = cta_text or ""
    urls = extract_urls(old)
    cur_keys = [k for k in (key_from_url(u) for u in urls) if k]
    if "카톡" in (cta_kind or "") or "consult" in cur_keys:
        return old, "keep(kakao consult)"
    if not urls:
        if not old.strip() or "카톡" in old:
            return old, "keep(empty / kakao indirect)"
        return retarget_indirect_cta(main_post, old, category, topic_tag, hint_key)
    key = classify_service(main_post, category, hint_key, topic_tag)
    cur = cur_keys[0] if cur_keys else ""
    if key == "saju":
        return normalize_links(old, source), f"keep text, normalize link (classified=saju, current={cur or '-'})"
    if cur == key:
        return normalize_links(old, source), f"same service {key}, utm only"
    seed = sum(ord(c) for c in (main_post or "")[:60])
    return service_threads_cta(key, seed=seed, source=source), f"retarget {cur or '-'} -> {key}"


# ─────────────────────────────────────────────────────────────
# Threads 직접 링크 정책 (2026-12-15 실측 기반 복원)
# 12/12 강제 직접 링크 전환 이후 실제 발행 18건 중 16건(88.9%)에 URL 답글이 달리며
# 조회수 중앙값이 185 -> 77뷰(-58%), 좋아요가 148 -> 0개로 급락했다.
# 유형별 조회수 중앙값(TEXT_POST): 간접 유도(링크 없음) 596뷰 > 순수 무CTA 203뷰 > 카톡 161뷰 > 직접 링크 87뷰.
# 따라서 기본값은 꺼두고(THREADS_DIRECT_LINK=0, THREADS_NOCTA_LINK_RATIO=0),
# 구글 시트의 황금 비율(직접 링크 ~20% / 간접 유도 ~30% / 순수 무CTA ~50%)을 그대로 존중한다.
# 강제 실험이 필요할 때만 THREADS_DIRECT_LINK=1 로 켠다.
# ─────────────────────────────────────────────────────────────
def _env_on(name: str, default: str) -> bool:
    return (os.getenv(name, default) or "").strip().lower() not in ("0", "false", "off", "no", "")


def apply_direct_link_policy(posts: List[str], has_cta: bool, category: str = "", topic_tag: str = "",
                             cta_kind: str = "", hint_key: str = "", source: str = "threads"
                             ) -> Tuple[List[str], bool, str]:
    """반환: (posts, has_cta, 결정 로그). posts[0]은 본문, has_cta면 마지막 글이 CTA 답글."""
    if not posts or not _env_on("THREADS_DIRECT_LINK", "0"):
        return posts, has_cta, "off"
    main = posts[0]
    key = classify_service(main, category, hint_key, topic_tag)
    if key == "consult":
        key = "saju"
    seed = sum(ord(c) for c in (main or "")[:60])
    out = list(posts)
    if has_cta and len(out) >= 2:
        last = out[-1] or ""
        if extract_urls(last):
            return out, True, "keep(already has link)"
        if "카톡" in (cta_kind or "") or "카톡" in last:
            return out, True, "keep(kakao consult)"
        out[-1] = service_threads_cta(key, seed=seed, source=source)
        return out, True, f"indirect -> direct {key}"
    try:
        ratio = float(os.getenv("THREADS_NOCTA_LINK_RATIO", "0.0"))
    except ValueError:
        ratio = 0.0
    if (seed % 100) < int(ratio * 100):
        out.append(service_threads_cta(key, seed=seed, source=source))
        return out, True, f"none -> direct {key}"
    return out, has_cta, "keep(no cta, ratio skip)"


# kind -> [(릴스 마지막 씬 나레이션, 인스타 캡션 CTA, Threads 답글 CTA 템플릿({url}))]
# Threads 템플릿의 {url}은 kind에 따라 kakao chat, premium 또는 메인 주소로 채워진다(pick_threads_cta).
CTA_PLANS = {
    "consult": [
        ("혼자 끙끙 앓던 고민의 답이 궁금하면 댓글에 상담 남기거나 프로필 링크에서 카톡 일대일 상담을 확인해보세요!",
         "💬 댓글에 [상담] 남겨주세요!\n👉 프로필 링크에서 카톡 1:1 상담으로 내 고민을 바로 물어보세요!",
         "혼자 끙끙 앓던 고민 하나, 사주랑 MBTI로 바로 풀어봐\n카톡 1:1 상담, 지금 질문 1회는 무료로 먼저 받아볼 수 있음\n전문가가 검증하는 사주·MBTI 답변을 평일 기준 24시간 이내 보내줌\n{url}"),
        ("내 연애와 이직 고민의 진짜 해답은 댓글에 상담 남기거나 프로필 링크에서 카톡 일대일 상담으로 확인해보세요!",
         "💬 댓글에 [상담] 남기거나\n👉 혼자 끙끙 앓지 말고, 프로필 링크에서 카톡 1:1 상담으로 바로 확인하세요!",
         "지금 제일 답답한 그 고민 하나만 짚어서 물어봐\n카톡 채널 1:1 사주·MBTI 상담, 질문 1회 무료로 가볍게 먼저 물어볼 수 있음\n전문가가 검증하는 사주·MBTI 답변을 평일 기준 24시간 이내 전달 (24시간 접수 가능, 회원가입 불필요)\n{url}"),
        ("지금 내 고민의 결정적 타이밍이 궁금하면 댓글에 상담 남기거나 프로필 링크에서 카톡 일대일 상담으로 물어보세요!",
         "💬 댓글에 [상담] 남겨주세요!\n👉 프로필 링크에서 카톡 1:1 사주·MBTI 상담으로 답답한 고민의 답을 찾아보세요!",
         "재회, 썸, 이직... 답답한 고민 있다면\n카톡 1:1 상담으로 부담 없이 질문 1회 무료로 먼저 물어봐\n전문가가 검증하는 사주·MBTI 답변을 평일 24시간 이내 채팅방으로 보내줌\n{url}"),
    ],
    "report3y": [
        ("댓글에 사주라고 남기거나 프로필 링크에서 올해부터 삼 년 치 내 운의 점수표를 무료로 먼저 확인해보세요!",
         "💬 댓글에 [사주] 남겨주세요!\n👉 급하신 분은 프로필 링크에서 올해 남은 기간 + 3개년 점수표를 무료로 먼저 확인하세요! (재물·커리어·인연·건강)",
         "성격 특징만 알면 반쪽임\n올해 남은 기간부터 3년 치 재물·커리어·인연·건강 점수표는 신청 화면에서 무료로 볼 수 있음\n{url}"),
        ("댓글에 사주 남기거나 프로필 링크의 삼 년 심층 사주 리포트에서 내 앞으로 삼 년 흐름을 확인해보세요!",
         "💬 댓글에 [사주] 남기거나\n👉 프로필 링크에서 내 앞으로 3년 흐름, 3년 심층 사주 리포트를 바로 확인하세요!",
         "특징만 알면 반쪽이고 앞으로 3년 흐름까지 봐야 계획이 섬\n좋은 달 조심할 달까지 담은 3년 심층 사주 리포트\n{url}"),
        ("내 일간이 뭔지 궁금하면 댓글에 사주 남기거나 프로필 링크에서 회원가입 없이 바로 확인해보세요!",
         "💬 댓글에 [사주] 남겨주세요!\n👉 프로필 링크에서 가입 없이 바로 내 일간부터 확인하세요!",
         "내 일간이 뭔지부터 궁금하면\n번거로운 회원가입 없이 생년월일만으로 바로 확인해봐\n{url}"),
    ],
    "couple": [
        ("우리 둘의 진짜 궁합이 궁금하면 댓글에 궁합 남기거나 프로필 링크에서 연인 궁합을 확인해보세요!",
         "💬 댓글에 [궁합] 남기거나\n👉 프로필 링크에서 우리 둘의 연인 궁합을 바로 확인하세요!",
         "우리 둘 궁합이 진짜 궁금하면\n회원가입 없이 연인 궁합이랑 3년 리포트에서 바로 확인 가능함\n{url}"),
    ],
    "career": [
        ("내 일과 돈이 풀리는 타이밍은 댓글에 사주 남기거나 프로필 링크에서 직업 사주로 확인해보세요!",
         "💬 댓글에 [사주] 남기거나\n👉 프로필 링크에서 재물·취직·이직 사주를 바로 확인하세요!",
         "이직이나 일 고민 있으면\n회원가입 없이 재물·취직·이직 사주랑 3년 흐름에서 바로 확인해봐\n{url}"),
    ],
    "travel": [
        ("내 사주에 맞는 행운의 여행지는 댓글에 사주 남기거나 프로필 링크에서 확인해보세요!",
         "💬 댓글에 [사주] 남기거나\n👉 프로필 링크에서 내 행운의 여행지를 바로 확인하세요!",
         "내 사주에 맞는 행운의 여행지가 궁금하면\n회원가입 없이 여행지 분석에서 바로 확인할 수 있음\n{url}"),
    ],
    "mbti_saju": [
        ("내 생년월일과 MBTI 조합의 삼 년 운세와 솔루션은 댓글에 분석 남기거나 프로필 링크에서 확인해보세요!",
         "💬 댓글에 [분석] 남겨주세요!\n👉 프로필 링크에서 가입 없이 내 생년월일 x MBTI 조합의 3년 운세와 솔루션을 확인하세요!",
         "내 생년월일이랑 MBTI를 결합한 진짜 사주 분석\n회원가입 없이 앞으로 3년 운의 흐름과 맞춤 솔루션을 바로 확인해봐\n{url}"),
        ("내 사주와 MBTI를 겹쳐 본 분석은 댓글에 분석 남기거나 프로필 링크에서 회원가입 없이 바로 확인해보세요!",
         "💬 댓글에 [분석] 남기거나\n👉 프로필 링크에서 가입 없이 내 사주 x MBTI 분석을 바로 확인하세요!",
         "사주만 봐도, MBTI만 봐도 반쪽임\n회원가입 없이 두 가지를 겹쳐 보는 분석, 앞으로 3년 운세와 솔루션 바로 확인해봐\n{url}"),
    ],
    "jamidosu": [
        ("내 수호별이 궁금하면 댓글에 사주 남기거나 프로필 링크에서 자미두수를 확인해보세요!",
         "💬 댓글에 [사주] 남기거나\n👉 프로필 링크에서 내 수호별, 자미두수를 바로 확인하세요!",
         "내 수호별이 궁금하면\n회원가입 없이 자미두수 풀이에서 바로 확인할 수 있음\n{url}"),
    ],
    "tarot": [
        ("지금 내 고민의 답이 궁금하면 댓글에 타로 남기거나 프로필 링크에서 타로를 확인해보세요!",
         "💬 댓글에 [타로] 남기거나\n👉 프로필 링크에서 내 타로 리딩을 바로 확인하세요!",
         "지금 고민의 답이 궁금하면\n회원가입 없이 타로에서 연애·이직 고민별 카드를 바로 뽑아봐\n{url}"),
    ],
}

# 고민형 주제 판별 키워드 (재회, 이별, 썸, 연락, 짝사랑, 결혼 고민, 이직/퇴사 고민, 어떡해 등)
_CONSULT_WORDS = ("재회", "이별", "헤어", "썸", "연락", "답장", "짝사랑", "고민", "퇴사", "어떡해", "미련", "속마음")

_COUPLE_WORDS = ("궁합", "어울", "케미")
_CAREER_WORDS = ("직업", "직장", "커리어", "이직", "적성", "취직", "재물", "돈")
_TRAVEL_WORDS = ("여행",)
_FLOW_WORDS = ("3년", "삼년", "흐름", "대운")


def _consult_ratio() -> float:
    """고민형 주제에서 상담 CTA를 붙일 확률(0~1). A/B 실험용으로 CONSULT_CTA_RATIO 환경변수(기본 1.0 = 항상)로 조절한다."""
    try:
        return min(max(float(os.getenv("CONSULT_CTA_RATIO", "1.0")), 0.0), 1.0)
    except ValueError:
        return 1.0


def _is_consult_topic(series: str = "", topic: str = "", category: str = "") -> bool:
    """주제가 구체적 고민형(재회, 이별, 썸, 연락, 짝사랑, 이직/퇴사/결혼 고민 등)인지 판별."""
    s = (series or "").upper()
    t = f"{topic or ''}"
    if s == "CONSULT":
        return True
    return any(w in t for w in _CONSULT_WORDS)


def infer_cta_kind(series: str = "", topic: str = "", category: str = "",
                   use_consult: Optional[bool] = None) -> str:
    """주제/시리즈에서 CTA 종류를 추론. (기획안 DB에 pillar 컬럼이 없어도 동작하도록 텍스트 기반)"""
    s = (series or "").upper()
    t = f"{topic or ''}"
    if s == "JAMIDOSU" or "자미두수" in t:
        return "jamidosu"
    if s == "TAROT" or "타로" in t:
        return "tarot"

    # 고민형 주제(재회, 이별, 썸, 연락, 짝사랑, 결혼 고민, 이직/퇴사 고민 등)는 카톡 1:1 상담으로 연결
    if _is_consult_topic(series, topic, category):
        if use_consult is None:
            use_consult = (random.random() < _consult_ratio())
        if use_consult:
            return "consult"

    if any(w in t for w in _FLOW_WORDS):
        return "report3y"
    if any(w in t for w in _COUPLE_WORDS) or ("남자" in t and "여자" in t):
        return "mbti_saju" if (s == "MBTI" or "MBTI" in t.upper()) else "couple"
    if any(w in t for w in _TRAVEL_WORDS):
        return "travel"
    if any(w in t for w in _CAREER_WORDS):
        return "career"
    if s == "MBTI" or category == "MBTI":
        return "mbti_saju"
    return "report3y"


# kind -> [(나레이션 공유 유도, 캡션 공유 유도)]. 릴스는 공유(DM sends)와 저장이 확산 신호 1순위.
SHARE_LINES = {
    "consult": [
        ("요즘 혼자 고민 많은 친구한테 지금 바로 이 영상을 보내주세요.", "📩 요즘 혼자 고민 많은 친구한테 지금 바로 공유해보세요!"),
        ("이 고민으로 힘들어하는 친구가 떠올랐다면 바로 보내주세요.", "📩 딱 이런 고민 중인 친구한테 지금 바로 DM으로 보내주세요!"),
    ],
    "report3y": [
        ("주변에 딱 이런 친구 떠올랐다면 지금 바로 공유해보세요.", "📩 딱 이런 친구 떠오르면 지금 바로 DM으로 보내주세요!"),
        ("이거 내 얘기다 싶으면 저장해두고 그 친구한테도 보내주세요.", "📩 까먹기 전에 저장해두고 딱 맞는 친구한테 공유해보세요!"),
    ],
    "couple": [
        ("이 조합 커플이라면 상대한테 지금 바로 이 영상을 보내주세요.", "📩 이 조합인 내 연인·썸남썸녀한테 바로 보내주세요!"),
    ],
    "career": [
        ("요즘 이직이나 돈 고민 중인 친구한테 이 영상을 보내주세요.", "📩 일·이직 고민하는 친구한테 지금 바로 보내주세요!"),
    ],
    "travel": [
        ("이번에 같이 여행 갈 친구한테 이 영상을 보내주세요.", "📩 같이 여행 갈 친구 @태그하거나 공유해보세요!"),
    ],
    "mbti_saju": [
        ("이 MBTI 친구가 떠올랐다면 지금 바로 보내주세요.", "📩 이 MBTI 친구한테 지금 바로 보내주세요!"),
    ],
    "jamidosu": [
        ("내 명궁이 궁금한 친구한테 지금 바로 보내주세요.", "📩 별자리 말고 명궁이 궁금한 친구한테 보내주세요!"),
    ],
    "tarot": [
        ("지금 이 카드가 꼭 필요한 친구한테 보내주세요.", "📩 지금 이 말이 필요한 친구한테 보내주세요!"),
    ],
}


def pick_share_line(kind: str) -> Tuple[str, str]:
    """(나레이션 공유 유도, 캡션 공유 유도)"""
    return random.choice(SHARE_LINES.get(kind) or SHARE_LINES["report3y"])


def pick_reel_cta(series: str = "", topic: str = "", use_consult: Optional[bool] = None) -> Tuple[str, str]:
    """(나레이션 CTA, 캡션 CTA) = 공유 유도 한 줄 + 댓글/프로필 링크 CTA"""
    kind = infer_cta_kind(series, topic, use_consult=use_consult)
    narr, cap, _ = random.choice(CTA_PLANS[kind])
    share_narr, share_cap = pick_share_line(kind)
    return f"{share_narr} {narr}", f"{share_cap}{chr(10)}{cap}"


# Threads 무료 진입 CTA: 처음 보는 사람에게 유료 상세(/premium)부터 보여주지 않고
# 말랑 사주 메이트(/mate) 또는 홈 무료 만세력 원국으로 보낸다.
THREADS_FREE_CTAS = {
    "mate": [
        "내 사주가 9마리 말랑 메이트 중 누군지 궁금하면\n회원가입 없이 생년월일이랑 MBTI만 넣고 무료로 확인해봐\n{url}",
        "나랑 찰떡인 메이트, 상극인 메이트까지 바로 나옴\n가입 없이 생년월일만 넣으면 무료 미리보기 가능\n{url}",
    ],
    "natal": [
        "내 사주 8글자에 뭐가 깔려 있는지부터 봐야 패턴이 보임\n회원가입 없이 생년월일만 넣으면 만세력 원국표랑 기본 풀이 무료로 바로 나옴\n{url}",
        "MBTI는 알아도 내 일간이 뭔지 모르면 반쪽임\n가입 없이 무료 만세력 원국부터 뽑아봐\n{url}",
    ],
}


def _mate_ratio() -> float:
    """무료 CTA 중 /mate로 보낼 비율(0~1). MATE_CTA_RATIO 환경변수(기본 0.5)."""
    try:
        return min(max(float(os.getenv("MATE_CTA_RATIO", "0.5")), 0.0), 1.0)
    except ValueError:
        return 0.5


def pick_threads_cta(url: str, topic: str = "", category: str = "", kakao_url: Optional[str] = None) -> str:
    """Threads용 CTA (주제 맞춤 딥링크 + UTM).

    - 주제가 특정 서비스(짝사랑·재회·재물·이직·타로 등)면 그 서비스 페이지로 (classify_service)
    - 그 외 고민형(consult): 카톡 채널 주소
    - 서비스 미분류 기본: 무료 진입(말랑 사주 메이트 /mate 또는 홈 무료 만세력 원국)
    `url`은 호스트(base) 결정에만 쓰인다(/premium 이하는 제거).
    """
    base = url.rsplit("/premium", 1)[0].rstrip("/")
    key = classify_service(topic, category)
    if key not in ("saju", "premium"):
        return service_threads_cta(key, base=base)
    series = {"MBTI": "MBTI", "운세": ""}.get(category, "")
    kind = infer_cta_kind(series, topic, category)
    if kind == "consult":
        _, _, tpl = random.choice(CTA_PLANS[kind])
        return tpl.format(url=kakao_url or KAKAO_CHAT_URL)
    if key == "premium" or (kind == "report3y" and any(w in (topic or "") for w in _FLOW_WORDS)):
        return service_threads_cta("premium", seed=0, base=base)
    if random.random() < _mate_ratio():
        return random.choice(THREADS_FREE_CTAS["mate"]).format(url=service_url("mate", base=base))
    return random.choice(THREADS_FREE_CTAS["natal"]).format(url=service_url("saju", base=base))


def adapt_caption_for_youtube(
    caption: str,
    kakao_url: Optional[str] = None,
    service_key: str = "",
    episode_id: str = "",
) -> str:
    """인스타그램용 캡션의 '프로필 링크' 유도를 유튜브 설명란에 맞게 서비스 딥링크(+UTM)로 변환합니다."""
    if not caption:
        return caption
    k_url = kakao_url or KAKAO_CHAT_URL
    yt_base = "https://mbtiju.com"

    def _yt_url(key: str) -> str:
        u = service_url(key, source="yt_shorts", base=yt_base)
        if key != "consult" and episode_id:
            ep = re.sub(r"[^a-zA-Z0-9_-]", "", episode_id.strip().lower())
            if ep:
                u = f"{u}&utm_content={ep}"
        return u

    resolved_key = classify_service(caption, hint_key=service_key)
    site_url = _yt_url(resolved_key) if resolved_key != "consult" else _yt_url("saju")
    site_premium = _yt_url("premium")

    text = caption
    # 1. 카톡 1:1 상담 안내 변환
    if resolved_key == "consult" or "카톡" in text or "상담" in text:
        text = re.sub(r"프로필\s*링크에서\s*카톡\s*1:1\s*상담", f"카톡 1:1 상담 링크({k_url})", text)
        text = re.sub(r"프로필\s*링크에서\s*카톡\s*일대일\s*상담", f"카톡 1:1 상담 링크({k_url})", text)
        text = re.sub(r"프로필\s*링크의\s*카톡", f"카톡 상담({k_url})", text)

    # 2. 3년 리포트 / 점수표 안내 변환
    if "3년" in text or "리포트" in text:
        text = re.sub(r"프로필\s*링크(?:의|에서)?\s*(내\s*앞으로\s*3년\s*흐름|삼\s*년\s*심층|3년\s*심층|올해\s*남은)",
                      rf"3년 심층 사주 리포트({site_premium}) \1", text)

    # 3. 그 외 남은 '프로필 링크'를 주제 맞춤 서비스 딥링크(+UTM)로 대체
    text = re.sub(r"프로필\s*링크에서", f"공식 사이트({site_url})에서", text)
    text = re.sub(r"프로필\s*링크", f"공식 사이트 링크({site_url})", text)

    return text


_REEL_ENDCARDS: Dict[str, str] = {
    "crush": "내 짝사랑·상대 속마음은? 프로필 링크",
    "couple": "우리 둘 사주·MBTI 궁합? 프로필 링크",
    "marriage": "우리 결혼 궁합·타이밍은? 프로필 링크",
    "married": "우리 부부 사주 궁합은? 프로필 링크",
    "reunion": "재회 타이밍·상대 속마음은? 프로필 링크",
    "mate": "나랑 닮은 말랑 메이트 찾기 · 프로필 링크",
    "premium": "내 2027·3년 대운 무료 점수표 · 프로필 링크",
    "wealth": "내 재물운·무료 만세력 원국 · 프로필 링크",
    "business": "내 사업·재물 사주 무료 확인 · 프로필 링크",
    "job": "내 적성·취업운 무료 만세력 · 프로필 링크",
    "jobchange": "내 이직 타이밍 무료 확인 · 프로필 링크",
    "jamidusu": "내 자미두수 수호별 찾기 · 프로필 링크",
    "tarot": "오늘 내 타로 카드 뽑기 · 프로필 링크",
    "today": "오늘 내 무료 운세 확인 · 프로필 링크",
    "trip": "내 사주 행운 여행지 · 프로필 링크",
    "consult": "내 고민 카톡 1:1 상담 · 프로필 링크",
    "saju": "내 사주·오행 무료 만세력 · 프로필 링크",
}

_REEL_BRIDGE_HINTS: Dict[str, str] = {
    "crush": "같은 유형이라도 사주 기운에 따라 짝사랑 성공률이 갈린다는 호기심을 남기며, 짝사랑 중인 친구 소환이나 가능/불가능 댓글을 유도",
    "couple": "MBTI가 같아도 사주 궁합에 따라 연애 온도가 정반대라는 호기심을 남기며, 연인·친구 태그나 댓글을 유도",
    "marriage": "결혼 후엔 MBTI보다 타고난 사주 기운 차이가 더 크게 드러난다는 여운을 남기며, 댓글 투표나 친구 소환을 유도",
    "married": "부부 사이는 사주 오행 조합을 알면 싸움이 줄어든다는 여운을 남기며, 공감 댓글이나 공유를 유도",
    "reunion": "재회 타이밍은 사주 흐름에 따라 갈린다는 여운을 남기며, 공감 댓글을 유도",
    "mate": "나랑 똑 닮은 말랑 메이트와 찰떡 궁합이 궁금해지게 만들며, 단짝 친구 태그를 유도",
    "premium": "2027년 정미년 내 대운 흐름이 궁금해지게 만들며, 기대감이나 본인 생년·성향 댓글을 유도",
    "saju": "내 사주에 어떤 오행·기운이 깔려 있는지 궁금해지게 만들며, 딱 떠오르는 친구를 댓글로 소환 유도",
}


def reel_endcard_for_service(service_key: str = "", kind: str = "", is_world: bool = False) -> str:
    """서비스 key에 맞춘 릴스/숏츠 엔드카드 1줄(URL·가격 없음)."""
    key = (service_key or "").strip().lower()
    if key in _REEL_ENDCARDS:
        return _REEL_ENDCARDS[key]
    if is_world:
        return "내 일간·MBTI 무료 확인 · 프로필 링크"
    if kind == "gan":
        return "내 사주 궁합 무료 확인 · 프로필 링크"
    return "내 MBTI·사주 무료 확인 · 프로필 링크"


def reel_bridge_hint(service_key: str = "", kind: str = "") -> str:
    """whatif 마지막 tag 씬에서 서비스 유입 호기심 + 댓글 참여를 동시에 만드는 프롬프트 힌트."""
    key = (service_key or "").strip().lower()
    if key in _REEL_BRIDGE_HINTS:
        return _REEL_BRIDGE_HINTS[key]
    if kind == "gan":
        return _REEL_BRIDGE_HINTS["saju"]
    return _REEL_BRIDGE_HINTS["couple"]


def _short_next_label(next_title: str) -> str:
    t = re.sub(r"\s+", " ", (next_title or "").strip()).rstrip("?")
    m = re.search(r"([IE][NS][TF][JP])", t)
    if "짝사랑" in t and m:
        return f"{m.group(1)} 짝사랑"
    return t[:11]


def reel_cta_strategy(
    service_key: str = "",
    kind: str = "",
    topic: str = "",
    next_title: str = "",
) -> Dict[str, str]:
    """목적별 단일 CTA 전략 (2027-01-02 Meta Muse 실측 분석 반영).

    반환: {'goal': follow|shares|saves|bio_link, 'chapter', 'tag_instruction', 'tag_fallback', 'endcard'}
    - 댓글 CTA 기본값 폐지 (실측 Comments 72 vs Shares 3,473 / Saves 1,857).
    - 한 콘텐츠에 목적별 단일 CTA만 사용한다.
    """
    key = (service_key or "").strip().lower()
    t = (topic or "").strip()
    nt = (next_title or "").strip()

    # A. 단일 MBTI 짝사랑 콘텐츠 -> 팔로우 전환 (실제 다음 대기 편이 있을 때만 편명 예고)
    if kind == "solo" and (key == "crush" or "짝사랑" in t):
        if nt:
            short_nt = _short_next_label(nt)
            return {
                "goal": "follow",
                "chapter": "다음 편",
                "tag_instruction": (
                    f"다음 편이 '{nt}'임을 정확히 예고하고, 놓치지 않으려면 팔로우하라고 한 문장으로 유도 "
                    "(댓글·공유·프로필 링크 중복 요구 금지, 다른 MBTI 지어내기 금지)"
                ),
                "tag_fallback": f"다음 편은 {nt} 편이에요. 놓치기 싫으면 팔로우해 두세요.",
                "endcard": f"다음 편: {short_nt} · 팔로우"[:24],
            }
        return {
            "goal": "follow",
            "chapter": "다음 편",
            "tag_instruction": (
                "다음 짝사랑 유형 편을 예고하며 놓치지 않으려면 팔로우하라고 한 문장으로 유도 "
                "(임의의 MBTI를 지어내지 말고, 댓글·공유 중복 요구 금지)"
            ),
            "tag_fallback": "다음 짝사랑 유형 편도 곧 올라와요. 놓치기 싫으면 팔로우해 두세요.",
            "endcard": "다음 짝사랑 편 예고 · 팔로우",
        }

    # D-1. 사주 연결 실험 / 3년 리포트 -> 무료 만세력·미리보기(bio_link) 우선
    if key in ("saju", "premium"):
        return {
            "goal": "bio_link",
            "chapter": "무료 확인",
            "tag_instruction": (
                "MBTI와 사주가 겹칠 때의 차이를 떠올리게 하며 저장을 유도 "
                "(영상 본문에서 프로필 링크 클릭을 반복 요구하지 말 것)"
            ),
            "tag_fallback": "내 사주와 MBTI가 어떻게 겹치는지, 헷갈릴 때 다시 보려면 저장해 두세요.",
            "endcard": "무료 만세력·사주 미리보기 · 프로필 링크",
        }

    # B. 커플·결혼 궁합 콘텐츠 -> Shares 극대화
    if key in ("couple", "marriage", "married") or kind in ("mbti4", "mbti") or any(
        w in t for w in ("커플", "결혼", "연애", "동거", "부부")
    ):
        return {
            "goal": "shares",
            "chapter": "같이 보기",
            "tag_instruction": (
                "상대방과 함께 확인할 구체적 포인트를 짚으며, 연인이나 친구에게 보내서 같이 골라보라고 공유를 유도 "
                "(단순 '공유해주세요'나 기계적 '가능 vs 불가능' 댓글 금지)"
            ),
            "tag_fallback": "우리 커플은 어느 쪽인지, 상대에게 보내서 같이 확인해 보세요.",
            "endcard": "우리 둘 사주·MBTI 미리보기 · 프로필 링크",
        }

    # C. 시의성 연애 사건 / 재회 / 신호·체크리스트형 -> Saves 극대화
    if key in ("reunion", "consult") or any(
        w in t
        for w in (
            "전 애인", "전애인", "재회", "이별", "기념일", "명절",
            "설날", "설 연휴", "발렌타인", "연말", "새해", "신호", "특징", "순간",
        )
    ):
        is_consult = key == "consult"
        return {
            "goal": "saves",
            "chapter": "1:1 상담" if is_consult else "저장 추천",
            "tag_instruction": (
                "헷갈릴 때 다시 꺼내 볼 구체적 이유를 짚으며 저장을 유도 "
                "(댓글·공유 중복 요구 금지)"
            ),
            "tag_fallback": "헷갈릴 때 다시 꺼내 보려면 저장해 두세요.",
            "endcard": "내 고민 카톡 1:1 상담 · 프로필 링크" if is_consult else "내 사주·MBTI 미리보기 · 프로필 링크",
        }

    # D. 기본 (사주 연결 / 기타)
    return {
        "goal": "bio_link",
        "chapter": "무료 확인",
        "tag_instruction": (
            "MBTI와 사주가 겹칠 때의 차이를 떠올리게 하며 저장을 유도 "
            "(영상 본문에서 프로필 링크 클릭을 반복 요구하지 말 것)"
        ),
        "tag_fallback": "내 사주와 MBTI가 어떻게 겹치는지, 헷갈릴 때 다시 보려면 저장해 두세요.",
        "endcard": "무료 만세력·사주 미리보기 · 프로필 링크",
    }


def _share_ratio() -> float:
    """공유 CTA를 붙일 확률(0~1). A/B 실험용으로 SHARE_CTA_RATIO 환경변수(기본 1.0 = 항상)로 조절한다."""
    try:
        return min(max(float(os.getenv("SHARE_CTA_RATIO", "1.0")), 0.0), 1.0)
    except ValueError:
        return 1.0


def has_share_line(scenes: list) -> bool:
    """씬 나레이션에 공유 유도 문구(SHARE_LINES)가 들어 있는지 (A/B 변형 기록용)."""
    texts = {n for lines in SHARE_LINES.values() for n, _ in lines}
    return any((getattr(sc, "narration", "") or "") in texts for sc in scenes)


def detect_cta_kind(scenes: list, default: str = "report3y") -> str:
    """씬 나레이션에서 실제 적용된 CTA kind를 찾는다 (A/B 변형 기록용)."""
    for sc in reversed(scenes):
        body = (getattr(sc, "narration", "") or "").strip()
        for kind, plans in CTA_PLANS.items():
            for narr, _, _ in plans:
                if narr == body or narr in body or body in narr:
                    return kind
    return default


def apply_reel_cta(scenes: list, caption: str, series: str = "", topic: str = "",
                   use_share: Optional[bool] = None,
                   use_consult: Optional[bool] = None) -> Tuple[str, str]:
    """릴스 끝에 [공유/저장 유도 씬] + [댓글 키워드 & 프로필 링크 씬]을 각각 짧은 별도 씬으로 붙인다(빠른 전개 유지).
    LLM이 쓴 마지막 씬(결론/반전)은 그대로 보존한다. 마지막 씬에 이미 '프로필' 안내가 있으면 그 문장만 걷어낸다.
    use_share=None이면 SHARE_CTA_RATIO 확률로 공유 씬을 붙인다(A/B). 반환: (CTA 나레이션 전체, CTA 캡션)."""
    kind = infer_cta_kind(series, topic, use_consult=use_consult)
    link_narr, link_cap, _ = random.choice(CTA_PLANS[kind])
    share_narr, share_cap = pick_share_line(kind)
    if use_share is None:
        use_share = random.random() < _share_ratio()
    parts = ([(share_narr, 3)] if use_share else []) + [(link_narr, 4)]
    if scenes:
        last = scenes[-1]
        body = (last.narration or "").strip()
        if "프로필" in body:
            head = body[: body.find("프로필")]
            ends = [m.end() for m in re.finditer(r"[.!?]", head)]
            body = head[: ends[-1]].strip() if ends else ""
        if body:
            last.narration = body
        else:  # 결론 씬이 CTA뿐이었다면 첫 CTA 문장이 그 씬을 대신한다
            last.narration, last.duration_estimate = parts[0]
            parts = parts[1:]
        nid = last.scene_id
        cta_visuals = [
            "Vertical 9:16 portrait candid shot of two young Korean women in their late 20s at a trendy Seoul cafe looking at a smartphone together with an amazed and relatable expression, natural daylight, no text, no watermark",
            "Vertical 9:16 portrait candid close-up of a young Korean woman in her late 20s holding a smartphone by a warm window with a subtle curious smile, different framing, shallow depth of field, natural lighting, no text, no watermark",
        ]
        for idx_p, (text, dur) in enumerate(parts):
            nid += 1
            vp = cta_visuals[idx_p % len(cta_visuals)]
            scenes.append(last.model_copy(update={
                "scene_id": nid, "narration": text, "duration_estimate": dur,
                "visual_prompt": vp, "media_type": "image",
            }))
    narr = f"{share_narr} {link_narr}" if use_share else link_narr
    cap = f"{share_cap}{chr(10)}{link_cap}" if use_share else link_cap
    return narr, cap
