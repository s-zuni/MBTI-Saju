"""
구글 시트(30일_게시계획) 소진 시 새로운 30일치(90행) Threads 게시 계획을
자동 생성하여 시트에 이어쓰는 모듈.

설계 원칙 (Meta Muse 60일 분석 반영 — v3):
1. 포트폴리오 비중 (10개 단위 기본 4:3:2:1, 30일=90행 = 9사이클):
   - 분류형 40% (36/90): 발견 극대화. 16유형 4그룹 또는 특정 4유형 + '행동 + 상대가 느끼는 결과' + 판정 1줄 + 5초 질문.
   - 단일 유형 서사형 30% (27/90): 공감·답글·팔로우 극대화. 반전 제목 + 겉모습→속마음→관계 피해→구체 대입 질문 + 다음 편 예고.
   - 신호 확인·테스트형 20% (18/90): 저장·프로필·클릭. 시간/숫자 압박 + 유형별 행동 + 3단계 판정 결과 + 질문.
   - 사주 심화형 10% (9/90): 충성 독자·클릭. 일상 연애·관계 상황 제목, 사주 용어는 후반부 해석에만 짧게.
2. CTA & 작성자 답글 정책 (무료 진입 중심, 가격 표기 0건):
   - 링크 CTA(reply3): 오직 **신호 확인형(20%) + 사주 심화형(10%) = 30% 이하**에만 진짜 타래 답글로 배치.
   - 분류형(40%)·서사형(30%): 링크/홍보 CTA 0건 ('없음').
   - 작성자 첫 답글(reply1): 모든 포맷에 추가 사례 1줄 또는 판정 보충 기준을 링크·홍보 없이 1~2줄 반말로 배치.
   - 폐지 정책('크레딧', '가입 무료', '첫 분석 무료', '회원가입 필수')·가격('원')·이모지·존댓말·한자·해시태그 절대 금지.
3. 무중복 보장: 기존 시트의 모든 제목 + 이미 생성된 배치 제목과 정규화/2-gram/토큰 대조하여 중복 제거.
"""
import datetime
import os
import re
from dataclasses import dataclass
from typing import Callable, Dict, List, Optional, Sequence, Tuple

from pydantic import BaseModel, Field

from pipeline.script_gen import _generate_json_gemini, _generate_json_openai, generate_json
from pipeline.threads_content import (
    DEFAULT_THREADS_MODEL,
    STYLE_GUIDE,
    _clean_post,
    _ensure_bracket_title,
    _has_polite_ending,
    _sanitize_tag,
    format_threads_readability,
)
from pipeline.threads_sheet import (
    DEFAULT_THREADS_SHEET_ID,
    DEFAULT_THREADS_SHEET_TAB,
    ScheduledSheetPost,
    _load_sheets_credentials,
    _normalize_for_dedup,
    count_pending_posts,
    extract_bracket_title,
    get_kst_today_str,
    load_sheet_rows,
)

DEFAULT_REFILL_DAYS = 30
BATCH_DAYS = 5  # 5일(15개) x 6배치 = 30일(90개)
DEFAULT_THREADS_OPENAI_FALLBACK = "gpt-5.5"

BASE_SITE = "https://www.mbtiju.com"

SAJU_MATE_IMAGE_SETS: List[List[str]] = [
    [f"{BASE_SITE}/images/saju-mates/mochi.jpg", f"{BASE_SITE}/images/saju-mates/bory.jpg", f"{BASE_SITE}/images/saju-mates/ttokki.jpg"],
    [f"{BASE_SITE}/images/saju-mates/yuzu.jpg", f"{BASE_SITE}/images/saju-mates/dori.jpg"],
    [f"{BASE_SITE}/images/saju-mates/horang.jpg", f"{BASE_SITE}/images/saju-mates/sori.jpg"],
    [f"{BASE_SITE}/images/saju-mates/maru.jpg", f"{BASE_SITE}/images/saju-mates/poni.jpg"],
    [f"{BASE_SITE}/images/saju-mates/mochi.jpg", f"{BASE_SITE}/images/saju-mates/horang.jpg", f"{BASE_SITE}/images/saju-mates/yuzu.jpg"],
    [f"{BASE_SITE}/images/saju-mates/bory.jpg", f"{BASE_SITE}/images/saju-mates/dori.jpg", f"{BASE_SITE}/images/saju-mates/poni.jpg"],
]

SERVICE_CTA_IMAGES = {
    "natal": f"{BASE_SITE}/assets/premium/report-natal.jpg",
    "year": f"{BASE_SITE}/assets/premium/report-year.jpg",
    "summary": f"{BASE_SITE}/assets/premium/report-summary.jpg",
    "map": f"{BASE_SITE}/assets/premium/report-map.jpg",
    "cover": f"{BASE_SITE}/assets/premium/report-cover.jpg",
    "og": f"{BASE_SITE}/og-image.png",
}

_BANNED_PHRASES = (
    "크레딧",
    "가입 무료",
    "첫 분석 무료",
    "회원가입 필수",
    "1,000만",
    "만족도 99",
    "실시간 상담",
    "AI 분석",
    "AI분석",
)

# ─────────────────────────────────────────────────────────────
# Meta Muse 60일 분석 기반 4:3:2:1 포트폴리오 (10슬롯 순환)
# - 분류형 4 (40%): MBTI, 링크 CTA 없음
# - 서사형 3 (30%): MBTI, 링크 CTA 없음
# - 신호확인 2 (20%): MBTI, 링크 CTA 있음 (타래 답글)
# - 사주심화 1 (10%): 사주, 링크 CTA 있음 (타래 답글)
# ─────────────────────────────────────────────────────────────
# (format_type, category, topic_tag, cta_mode)
_TEN_SLOT_MUSE_PATTERN: List[Tuple[str, str, str, str]] = [
    ("분류형", "MBTI", "MBTI", "none"),
    ("서사형", "MBTI", "MBTI", "none"),
    ("신호확인", "MBTI", "MBTI", "direct"),
    ("분류형", "MBTI", "MBTI", "none"),
    ("서사형", "MBTI", "MBTI", "none"),
    ("분류형", "MBTI", "MBTI", "none"),
    ("신호확인", "MBTI", "MBTI", "direct"),
    ("서사형", "MBTI", "MBTI", "none"),
    ("분류형", "MBTI", "MBTI", "none"),
    ("사주심화", "사주", "사주", "direct"),
]

# 14일 실험 14슬롯 단위 (6:4:3:1 × 3사이클 = 42행)
_FOURTEEN_SLOT_EXPERIMENT_PATTERN: List[Tuple[str, str, str, str]] = [
    ("분류형", "MBTI", "MBTI", "none"),
    ("신호확인", "MBTI", "MBTI", "direct"),
    ("서사형", "MBTI", "MBTI", "none"),
    ("분류형", "MBTI", "MBTI", "none"),
    ("분류형", "MBTI", "MBTI", "none"),
    ("서사형", "MBTI", "MBTI", "none"),
    ("신호확인", "MBTI", "MBTI", "direct"),
    ("분류형", "MBTI", "MBTI", "none"),
    ("서사형", "MBTI", "MBTI", "none"),
    ("분류형", "MBTI", "MBTI", "none"),
    ("신호확인", "MBTI", "MBTI", "direct"),
    ("서사형", "MBTI", "MBTI", "none"),
    ("분류형", "MBTI", "MBTI", "none"),
    ("사주심화", "사주", "사주", "direct"),
]

_SLOT_ORDER = ("morning", "afternoon", "evening")

_FORMAT_GUIDE_PREFIX = {
    "분류형": (
        "[포맷: 분류형 | 8~11줄] 16유형 전체를 4그룹으로 묶거나 제목에 특정 4유형을 명시. "
        "각 줄은 반드시 '행동 + 상대가 느끼는 결과'로 작성. 분류 뒤 판정 문장 1줄 + 5초 안에 답할 2~3택 질문 + 다음 글 예고. "
        "reply1은 추가 사례 1~2줄(링크·홍보 절대 금지). 주제: "
    ),
    "서사형": (
        "[포맷: 단일 유형 서사형] 반전 제목('<착한 {MBTI}가 갑자기 손절하는 진짜 이유>' 스타일) → 겉모습 설명 → 속마음 폭로 → "
        "관계에서 생기는 피해 → 구체적 경험 대입 2~3택 질문 + 다음 편 유형 예고. "
        "reply1은 이 유형 다룰 때 현실 팁/추가 사례 1~2줄(링크·홍보 절대 금지). 주제: "
    ),
    "신호확인": (
        "[포맷: 신호 확인·테스트형 | 8~11줄] 시간/숫자 압박이 있는 독자 불안 제시 → 상대 유형별(E/I 또는 3~4유형) 확인 행동 → "
        "반드시 3단계 판정 결과('행동A = 관심 / 행동B = 보류 / 행동C = 정리' 형태) → 자기 상황 대입 질문. "
        "reply1은 헷갈리는 애매한 신호의 판정 보충 기준 1~2줄(링크·홍보 절대 금지). 주제: "
    ),
    "사주심화": (
        "[포맷: 사주 심화형 | 8~11줄] 제목은 반드시 일상 연애·관계 상황으로 열 것(사주 전문용어 제목 금지). "
        "초중반은 행동 패턴과 공감으로 풀고, 후반부 마지막 20%에서만 사주 기질 원리를 쉬운 말로 짧게 붙여 판정 + 5초 질문. "
        "reply1은 태어난 계절·성향별 추가 힌트 1~2줄(링크·홍보 절대 금지). 주제: "
    ),
}

_MUSE_ANGLE_POOLS: Dict[str, List[str]] = {
    "분류형": [
        "정 떨어졌을 때 헤어지기 전 3일 동안 나오는 MBTI별 마지막 행동 (16유형 4그룹)",
        "연인이 기념일 까먹었을 때 1시간 안에 갈리는 MBTI별 손절 vs 용서 반응 (16유형 4그룹)",
        "썸 타다 답장 텀 3배 늘었을 때 MBTI별 진짜 속마음 (16유형 4그룹)",
        "싸우고 24시간 지났을 때 먼저 연락하는 vs 끝까지 버티는 MBTI (16유형 4그룹)",
        "연인이 핸드폰 화면 뒤집어 놓았을 때 10초 만에 달라지는 MBTI 행동 (16유형 4그룹)",
        "고백받기 1분 전, 관심 없을 때 MBTI별 철벽 치는 방식 (16유형 4그룹)",
        "전 애인한테 새벽 2시 '자니?' 왔을 때 MBTI별 1초 반응 (16유형 4그룹)",
        "소개팅 첫 만남 30분 만에 애프터 접는 MBTI별 결정적 순간 (16유형 4그룹)",
        "좋아하는 사람 스토리만 보고 답장 안 하는 MBTI별 진짜 이유 (16유형 4그룹)",
        "연인이 이성 친구랑 단둘이 밥 먹는다고 했을 때 MBTI별 컷 기준 (16유형 4그룹)",
        "이별 통보받고 1주일 뒤 MBTI별 무너지는 타이밍 (16유형 4그룹)",
        "썸 상대가 '우리 무슨 사이야?' 물었을 때 MBTI별 도망 vs 직진 반응 (16유형 4그룹)",
        "연인이 갑자기 '나 요즘 좀 지쳐' 보냈을 때 MBTI별 오해 포인트 (16유형 4그룹)",
        "첫 싸움 뒤 사과하는 문장 하나로 갈리는 MBTI별 진심 (16유형 4그룹)",
        "연애 100일 지나고 권태기 올 때 제일 먼저 빼는 MBTI별 행동 (16유형 4그룹)",
        "좋아하면 오히려 밀어내고 못 다가가는 MBTI 4유형(INTJ·ISTP·INFJ·INFP 명시)",
        "카톡 'ㅇㅇ' 두 글자에 1시간 동안 의미 부여하는 MBTI vs 바로 덮는 MBTI (16유형 4그룹)",
        "연인이 약속 10분 전 지각 연락 보냈을 때 MBTI별 속마음 (16유형 4그룹)",
        "전 애인 결혼 소식 들었을 때 5분 안에 나오는 MBTI별 반응 (16유형 4그룹)",
        "단체 자리에서 썸 상대가 다른 사람이랑 웃고 있을 때 MBTI별 질투 방식 (16유형 4그룹)",
        "연인이 큰맘 먹고 준 선물이 취향 아닐 때 MBTI별 표정 관리 (16유형 4그룹)",
        "헤어지고 카톡 프사 바로 내리는 vs 6개월 그대로 두는 MBTI (16유형 4그룹)",
        "좋아하는 사람 생겼을 때 2주 안에 주변에 다 티 나는 MBTI (16유형 4그룹)",
        "연애할 때 먼저 다 퍼주고 3개월 만에 지치는 MBTI 4유형(ENFJ·ESFJ·ISFJ·INFP 명시)",
        "단둘이 술 마실 때 호감 있는 사람 옆자리에서 MBTI별 무의식 신호 (16유형 4그룹)",
        "상대가 읽씹 6시간째일 때 카톡 한 번 더 보내는 vs 바로 차단하는 MBTI (16유형 4그룹)",
        "화났을 때 바로 터지는 사람 vs 밤에 몰아서 터지는 사람 MBTI (16유형 4그룹)",
        "연인이 내 비밀을 친구한테 말한 걸 알았을 때 MBTI별 손절 속도 (16유형 4그룹)",
        "재회하자고 먼저 매달렸다가 1달 만에 또 후회하는 MBTI (16유형 4그룹)",
        "좋아하는데도 자존심 때문에 먼저 연락 못 하는 MBTI 4유형(ENTJ·ESTJ·ISTJ·INTJ 명시)",
        "연애 초반 1달과 6개월 뒤 연락 빈도 제일 크게 바뀌는 MBTI (16유형 4그룹)",
        "썸 상대가 다른 사람 얘기 꺼냈을 때 MBTI별 기분 상한 티 내는 법 (16유형 4그룹)",
        "명절·연말에 연인이 연락 뜸해졌을 때 MBTI별 참는 한계선 (16유형 4그룹)",
        "연인과 여행 계획 짤 때 20분 만에 싸움 나는 MBTI 충돌 포인트 (16유형 4그룹)",
        "이별 뒤 상대 SNS 몰래 정주행하다 실수로 좋아요 누르는 MBTI (16유형 4그룹)",
        "다정한 연인 만나면 오히려 3주 만에 식는 MBTI 4유형(ENTP·INTP·ESTP·ISFP 명시)",
        "썸 3주차인데도 손도 안 잡을 때 MBTI별 진짜 속마음 (16유형 4그룹)",
        "싸우고 나서 말로 이기려다 상대 잃는 MBTI vs 입 닫다 놓치는 MBTI (16유형 4그룹)",
    ],
    "서사형": [
        "착한 INFP가 갑자기 말도 없이 손절하는 진짜 이유",
        "무뚝뚝한 ISTP가 사실 제일 오래 미련 남기는 이유",
        "쿨해 보이는 ENTP가 밤마다 전 애인 프사 보는 진짜 이유",
        "완벽해 보이는 INTJ가 좋아하는 사람 앞에서 바보 되는 순간",
        "다정한 ENFJ가 연애 끝내고 제일 빨리 차가워지는 이유",
        "조용한 INFJ가 10번 참고 1번에 관계 끊는 결정적 이유",
        "자신감 넘치는 ESTP가 진짜 좋아하는 사람한테만 조심스러운 이유",
        "책임감 강한 ISTJ가 싸움에서 절대 먼저 사과 안 하는 속마음",
        "밝아 보이는 ENFP가 연애에서 갑자기 연락 끊고 숨는 이유",
        "차분한 ISFJ가 참고 참다 폭발하면 제일 무서운 이유",
        "냉정해 보이는 ENTJ가 한 사람한테만 져주는 의외의 순간",
        "편해 보이는 ISFP가 썸 2주 만에 갑자기 거리 두는 이유",
        "똑똑한 INTP가 감정 표현 서툴러서 연애를 놓치는 패턴",
        "잘 챙겨주는 ESFJ가 정 떨어졌을 때 더 친절해지는 이유",
        "단단해 보이는 ESTJ가 이별 뒤 3개월 지나서 무너지는 이유",
        "분위기 메이커 ESFP가 진지한 연애만 시작하면 도망가는 이유",
        "착한 INFP가 다정한 연인 만나고도 오히려 숨 막혀하는 이유",
        "연락 귀찮아하는 ISTP가 하루에 10번 먼저 톡 보내면 생기는 일",
        "말 잘하는 ENTP가 싸울 때 제일 후회하는 치명적 말버릇",
        "계획 철저한 INTJ가 짝사랑 6개월 동안 고백 못 하는 진짜 이유",
        "눈치 빠른 INFJ가 상대 마음 식은 거 3일 전에 아는 순간",
        "헌신하는 ENFJ가 정작 자기 힘든 건 끝까지 숨기다 망가지는 이유",
        "쿨한 척하는 ESTP가 질투 나면 제일 먼저 하는 유치한 행동",
        "현실적인 ISTJ가 재회 절대 안 한다면서 유일하게 흔들리는 경우",
        "애정 표현 많은 ENFP가 갑자기 단답으로 바뀌면 이미 끝난 이유",
        "거절 못 하는 ISFJ가 연애하면서 몰래 정 떼는 3단계",
        "독립적인 ISFP가 헤어지고 나서 절대 먼저 연락 안 하는 속마음",
        "합리적인 ENTJ가 감정 없는 사람처럼 보여서 손해 보는 연애 장면",
    ],
    "신호확인": [
        "읽씹 2시간째, 관심 없는 건지 진짜 바쁜 건지 3가지로 갈리는 신호",
        "짝사랑 상대가 나한테 관심 있는지 3일 안에 확인하는 법 (E vs I)",
        "헤어진 전 애인이 재회 생각 있는지 7일 안에 가르는 연락 신호",
        "썸 상대가 나를 1순위인지 어장인지 2번의 약속으로 확인하는 법",
        "답장 길이 2배 vs 단답 3번, 썸 식었는지 24시간 안에 판정하는 법",
        "연인이 권태기인지 그냥 지친 건지 3가지 행동으로 구분하는 법",
        "소개팅 상대가 애프터 생각 있는지 귀가 후 3시간 안에 확인하는 법",
        "먼저 연락 안 하는 회피형, 관심이 남은 건지 끝난 건지 가르는 기준 3개",
        "좋아하는 사람이 나를 친구로 보는지 이성으로 보는지 5초 만에 갈리는 질문",
        "연인이 이별 준비 시작했을 때 2주 전부터 보내는 경고 신호 3가지",
        "단둘이 보자고 했을 때 3가지 답변으로 상대 호감도 정확히 판정하는 법",
        "싸우고 48시간 침묵, 아직 미련 있는지 정리 끝났는지 가르는 신호",
        "짝사랑 3개월째, 더 밀어도 되는지 여기서 멈춰야 하는지 판정 기준",
        "연락은 매일 오는데 안 만나는 사람, 진짜 마음 3가지로 구분하는 법",
        "전 애인이 내 스토리만 매번 볼 때 미련인지 습관인지 3일 판정법",
        "새해·기념일 앞둔 연락 한 줄로 상대 진심 3단계 판정하는 법",
        "회피형 연인이 시간 갖자고 할 때 돌아올 확률 3가지로 체크하는 법",
        "남자친구·여자친구가 나한테 식기 직전 7일 안에 바뀌는 사소한 말투 3개",
    ],
    "사주심화": [
        "처음엔 미친 듯이 끌리는데 6개월 지나면 제일 크게 싸우는 연애 패턴",
        "연락 잘 안 하는데도 막상 만나면 3시간 만에 다 녹아버리는 커플 특징",
        "착한 사람만 골라 만나는데 왜 매번 연애가 1년 안에 끝나는지 진짜 이유",
        "헤어지고 나서 3개월 뒤 꼭 다시 연락 오는 연애 패턴의 공통점",
        "싸울 때 화내는 게 아니라 입 닫고 버티는 커플이 오래 가는 조건",
        "돈·타이밍은 다 맞는데 이상하게 사람한테만 계속 데이는 시기 특징",
        "남들한텐 다정한데 유독 내 연인한테만 차가워지는 속마음 구조",
        "이별 뒤 1달 안에 새 연애 시작하는 사람 vs 2년 동안 못 잊는 사람 차이",
        "좋아하는 사람 생길 때마다 내가 먼저 을이 되는 연애 패턴 끊는 법",
        "같은 MBTI인데 누구는 연애가 3년 가고 누구는 3달 만에 깨지는 이유",
    ],
}

# 기존 시즌 테마(_pattern_for) 호환용 유지
_FIVE_DAY_PATTERN: List[List[Tuple[str, str, str, str, str, bool]]] = [
    # offset 0: (slot, category, topic_tag, format_hint, cta_mode, is_mate)
    [
        ("morning", "사주", "사주", "일간/십성/신살 기반 직장·인간관계 팩폭 단독 글", "indirect", False),
        ("afternoon", "MBTI", "MBTI", "같은 MBTI라도 사주 기질에 따라 갈리는 반전 또는 연애 속마음 비교 단독 글", "indirect", False),
        ("evening", "사주", "사주", "재회·이별·썸·연애 사주 급소 고민 처방 단독 글", "direct", False),
    ],
    # offset 1
    [
        ("morning", "사주", "사주", "재물운·돈 습관·사업/창업/이직 사주 팩폭 단독 글", "indirect", False),
        ("afternoon", "운세", "타로", "타로 3택 선택형 글 (본문에 1번/2번/3번 선택지, reply1에 1번 해석, reply2에 2번·3번 해석)", "indirect", False),
        ("evening", "사주", "사주", "대운·내년 흐름·3년 전환기 징조 사주 단독 글", "direct", False),
    ],
    # offset 2
    [
        ("morning", "사주", "사주", "특정 일간(갑을병정무기경신임계 중 택1) 또는 신살 일상 증거 팩폭 단독 글", "none", False),
        ("afternoon", "MBTI", "MBTI", "연애·카톡·질투·권태기 상황별 MBTI 3~4유형 리얼 반응 비교 단독 글", "indirect", False),
        ("evening", "사주", "사주", "남녀 극단 궁합·계절생 케미·부부/연인 궁합 포인트 단독 글", "direct", False),
    ],
    # offset 3 — 말랑 사주 메이트(오리지널 캐릭터) 본문 사진 슬롯 포함
    [
        ("morning", "사주", "사주", "말랑 사주 메이트 캐릭터(모찌·보리·토끼링·유자·도리·호랑·소리·마루·포니 중 2~3종 활용)와 사주 오행·일간 성격 매칭 팩폭 단독 글", "indirect", True),
        ("afternoon", "운세", "자미두수", "자미두수 12궁(명궁·부처궁·재백궁·천이궁·복덕궁·관록궁 중 택1) 일상 풀이 단독 글", "indirect", False),
        ("evening", "운세", "운세", "올해·이번 달 운세 흐름·인간관계 정리·개운 루틴·대운 징조 단독 글", "direct", False),
    ],
    # offset 4
    [
        ("morning", "사주", "사주", "역발상 통념 파괴(착해서가 아니라 ~/무재 사주/무관 사주 등) 사주 팩폭 단독 글", "indirect", False),
        ("afternoon", "MBTI", "MBTI", "남녀 MBTI 조합 궁합 또는 짝사랑/이별 심리 해부 단독 글", "none", False),
        ("evening", "사주", "사주", "이직·퇴사·짝사랑·결혼 타이밍·반복 고민 등 현실 고민 처방 단독 글", "direct", False),
    ],
]


# ─────────────────────────────────────────────────────────────
# 시즌 테마: 2027 정미년 신년 시리즈 (THREADS_REFILL_THEME=jeongmi 또는 CLI --theme jeongmi)
# 2026-11 실측(최근 60일 156개 글): MBTI 조회 중앙값 496 vs 사주 171 vs 타로 90 / 자미두수 110.
# 최고 글(118,452회)은 '상황 하나 + MBTI 4그룹 한 줄 반응 + 마지막 반말 질문' 형식, 오후 1~2시 발행.
# 그래서 오후 슬롯은 매일 그 검증된 형식으로 고정하고, 타로·자미두수는 이 시즌에 뺀다.
# 5일 15행: MBTI 6(40%) / 사주 7 / 사주 메이트 2
# ─────────────────────────────────────────────────────────────
_MBTI_SITUATION_HINT = (
    "검증된 MBTI 4그룹 반응 형식: 첫 줄 <상황 + MBTI별 진짜 반응> 제목, 빈 줄, 상황을 눈앞에 그리는 공감 한 줄, "
    "빈 줄, 그다음 'ISTJ·INTJ —' 처럼 MBTI 2개씩 묶은 4줄(각 줄은 구체적 행동 하나, 25~45자), 빈 줄, "
    "'니 ○○은 이 중 몇 번이었냐' 같은 반말 질문 한 줄로 끝. 16유형이 모두 자기를 찾을 수 있게 4그룹이 서로 겹치지 않게 묶을 것. 상황: "
)
_JEONGMI_FIVE_DAY_PATTERN: List[List[Tuple[str, str, str, str, str, bool]]] = [
    [
        ("morning", "사주", "사주", "병오년이 끝나기 전에 정리하면 정미년에 확 풀리는 것 3가지 (인간관계·돈 습관·미뤄둔 결정) 사주 단독 글", "indirect", False),
        ("afternoon", "MBTI", "MBTI", _MBTI_SITUATION_HINT + "연말 모임에서 전 애인 소식 들었을 때", "indirect", False),
        ("evening", "사주", "사주", "정미년에 재물·커리어 흐름이 크게 바뀌는 태어난 계절(봄·여름·가을·겨울생) 비교 단독 글, 단정 대신 '흐름이 바뀌는 시기' 톤", "direct", False),
    ],
    [
        ("morning", "사주", "사주", "인생 크게 풀리기 직전에 나타나는 징조를 정미년 입춘(2월 4일) 전후 시기와 엮은 단독 글. 제목은 짧고 결론을 숨길 것", "indirect", False),
        ("afternoon", "MBTI", "MBTI", _MBTI_SITUATION_HINT + "새해 첫날 썸 상대한테 새해 인사 먼저 받았을 때", "indirect", False),
        ("evening", "사주", "사주", "말랑 사주 메이트 캐릭터(모찌·보리·토끼링·유자·도리·호랑·소리·마루·포니 중 2~3종)별로 정미년에 제일 잘 풀리는 메이트와 조심할 메이트 단독 글", "direct", True),
    ],
    [
        ("morning", "MBTI", "MBTI", "한 유형 저격형: '겉으론 착한 <MBTI 1개>, 실은 제일 무서운 이유'처럼 MBTI 하나를 집어 겉과 속 반전 + 그 반전이 사주 일간 기운 때문이라는 한 줄 + '주변에 이런 <MBTI> 하나쯤 있지 않냐'로 끝 (지난번 INFP 편과 다른 유형)", "none", False),
        ("afternoon", "MBTI", "MBTI", _MBTI_SITUATION_HINT + "회사 송년회에서 상사가 2차 가자고 할 때", "indirect", False),
        ("evening", "사주", "사주", "재회·연락 고민을 연말연시 시기와 엮은 처방 단독 글 (지금 절대 하면 안 되는 행동 2가지 + 양자택일 질문)", "direct", False),
    ],
    [
        ("morning", "사주", "사주", "정미년에 유독 사람이 꼬이는 사주 vs 사람을 정리하게 되는 사주 비교 단독 글 (일간·태어난 계절 단서 함께)", "indirect", False),
        ("afternoon", "MBTI", "MBTI", _MBTI_SITUATION_HINT + "새해 목표 세워놓고 3일 만에 무너졌을 때", "indirect", False),
        ("evening", "사주", "사주", "말랑 사주 메이트 9종 중 연애할 때 제일 피곤한 메이트 순위 TOP 3 단독 글 (3위부터 공개)", "direct", True),
    ],
    [
        ("morning", "MBTI", "MBTI", "같은 MBTI인데 정미년 흐름이 완전히 갈리는 이유를 사주 일간 차이로 푸는 단독 글 (예: 같은 ENFP라도 화 기운 강한 사람 vs 수 기운 강한 사람)", "indirect", False),
        ("afternoon", "MBTI", "MBTI", _MBTI_SITUATION_HINT + "연인이 크리스마스·새해 계획 아무것도 안 세웠을 때", "indirect", False),
        ("evening", "사주", "사주", "앞으로 3년 대운 흐름이 정미년부터 바뀌는 사람 특징 단독 글 (올해 하반기에 겪었을 법한 일 3가지로 자기 대입 유도)", "direct", False),
    ],
]

# 같은 패턴을 6번 돌리면 MBTI 상황이 반복되므로, 회차(0~5)별로 상황을 바꿔 끼운다.
_JEONGMI_MBTI_SITUATIONS: List[List[str]] = [
    ["연말 모임에서 전 애인 소식 들었을 때", "새해 첫날 썸 상대한테 새해 인사 먼저 받았을 때", "회사 송년회에서 상사가 2차 가자고 할 때", "새해 목표 세워놓고 3일 만에 무너졌을 때", "연인이 크리스마스·새해 계획 아무것도 안 세웠을 때"],
    ["단톡방에서 나만 빼고 약속 잡힌 걸 알았을 때", "연인이 갑자기 '우리 얘기 좀 해'라고 카톡 보냈을 때", "월급날 통장 보고 현타 왔을 때", "친구가 내 비밀을 다른 사람한테 말한 걸 알았을 때", "좋아하는 사람이 내 스토리만 보고 답장은 안 할 때"],
    ["전 애인한테 새벽 2시에 '자니?' 왔을 때", "소개팅 상대가 첫 만남에 지각했을 때", "상사가 퇴근 10분 전에 일 던졌을 때", "연인이 이성 친구랑 단둘이 밥 먹는다고 할 때", "설 연휴에 친척이 연애·취업 질문할 때"],
    ["썸 상대가 내 카톡에 'ㅇㅇ'만 보냈을 때", "친한 친구가 갑자기 연락 끊었을 때", "연인이 기념일을 까먹었을 때", "회사에서 억울하게 혼났을 때", "헤어지고 일주일 됐을 때"],
    ["좋아하는 사람이 다른 사람이랑 웃고 있는 걸 봤을 때", "모임에서 아무도 내 말에 리액션 안 할 때", "연인이 '나 요즘 좀 지쳐'라고 할 때", "새해 첫 출근날 아침", "전 애인이 결혼한다는 소식 들었을 때"],
    ["연인이 핸드폰 화면 뒤집어 놓을 때", "친구가 내 연애에 훈수 둘 때", "썸 상대가 '우리 무슨 사이야?' 물었을 때", "연차 쓰고 쉬는데 회사 단톡 울릴 때", "입춘 앞두고 올해 운세 보러 갈지 고민될 때"],
]

_THEME_CONTEXT = {
    "jeongmi": (
        "[시즌 컨텍스트: 2027 정미년 신년 시리즈]\n"
        "- 지금은 병오년(2026) 마지막 구간이고, 사주에서 새해(정미년)는 2027년 입춘(2월 4일)부터 시작된다. 1월 1일이 아니라 입춘 기준이라는 점을 자연스럽게 활용해도 좋다.\n"
        "- 정미년의 천간 정(丁)은 촛불·등불 같은 음의 불, 지지 미(未)는 여름 끝의 마른 흙. 이 이상의 구체적 날짜·사건 예언은 지어내지 말 것.\n"
        "- '무조건 대박', '반드시 망함' 같은 단정·공포 조장 금지. '흐름이 바뀌는 시기', '이때 조심하면 좋은 것' 톤.\n"
        "- MBTI 슬롯은 정미년을 억지로 넣지 말고 상황 공감에 집중할 것 (실측상 MBTI 상황형이 가장 멀리 퍼짐).\n"
        "- 본문에 한자 표기 금지 규칙은 그대로 유지(정미년, 병오년처럼 한글만)."
    ),
}


def _active_theme(theme: Optional[str] = None) -> str:
    t = (theme if theme is not None else os.getenv("THREADS_REFILL_THEME", "")).strip().lower()
    return t if t in _THEME_CONTEXT else ""


# 기본 테마 6회차(30일=90슬롯) 비중복 주제 앵글 매트릭스 (기존 Day 1~60 제목과 최대한 겹치지 않게 설계)
# 각 회차 = 5일 x 3슬롯(morning, afternoon, evening)의 format_hint 덮어쓰기
_MBTI4_RULE = "검증된 MBTI 4그룹(16유형 모두 포함, 2~4유형씩 4줄, ' — ' 뒤 구체 행동+숫자/장면 하나) 음슴체 팩폭 단독 글. 상황: "
_DEFAULT_CYCLE_ANGLES: List[List[Tuple[str, str, str]]] = [
    # Cycle 0 (Day +0~4)
    [
        ("직장/학교에서 말 안 해도 결국 실세 되는 사주 특징 (편관·정관·칠살 일상 증거, 음슴체 3줄)", _MBTI4_RULE + "단톡방 읽씹 당했을 때 1초 만에 나오는 본성", "오래 사귄 연인과 권태기 올 때 먼저 무너지는 사주 패턴 + 절대 하면 안 되는 말 2가지"),
        ("월급은 비슷한데 이상하게 목돈 안 새는 인간들 돈 습관 3가지 (정재·편재·식신 일상 증거)", "타로 3택 선택형: 연말~새해 사이 나한테 먼저 손 내밀 사람 유형 (본문 1~3번 선택지, reply1에 1번 풀이, reply2에 2·3번 풀이)", "이사·이직·분위기 전환 직전에 나타나는 기묘한 생활 징조 3가지 (역마·천마 흐름)"),
        ("을목(봄풀·덩굴) 기질 일상 증거 3가지 — 겉으론 부드러운데 절대 안 꺾이는 순간 팩폭", _MBTI4_RULE + "소개팅 첫 만남에서 10분 만에 집 가고 싶어지는 상대 행동", "봄생 vs 가을생 연애 온도 차 — 밀당할 때와 화해할 때 결정적 장면 비교"),
        ("말랑 사주 메이트 3종(보리·토끼링·유자)으로 보는 돈 모으는 스타일과 충동소비 패턴", "자미두수 부처궁 일상 풀이: 유독 나쁜 사람만 꼬이거나 연애가 길어지는 사람들의 공통점", "새해 첫 달 인간관계 피로도 낮추는 사주별 거리두기 루틴 3가지"),
        ("무재(재물 글자 약함) 사주인데 의외로 큰돈 만지는 인간들 역발상 특징 3가지", _MBTI4_RULE + "친한 친구가 갑자기 약속 당일 취소했을 때 진짜 속마음", "회사 계속 다닐까 내 일 시작할까 — 사주로 보는 독립 타이밍 신호 3가지"),
    ],
    # Cycle 1 (Day +5~9)
    [
        ("회의·단체 프로젝트에서 무임승차 빌런 제일 칼같이 거르는 사주 특징 (경금·신금·상관 일상 증거)", _MBTI4_RULE + "상대방이 '우리 나중에 밥 한번 먹자' 빈말 던졌을 때", "썸 타다 연락 텀 2배로 늘어났을 때 사주 기질별로 진짜 식은 건지 바쁜 건지 가르는 기준"),
        ("충동구매 대신 이상한 곳에 큰돈 쓰다 결국 보상받는 사주 소비 패턴 (편인·식상 일상 증거)", "타로 3택 선택형: 지금 붙잡고 있는 고민, 밀고 갈까 놓아줄까 (본문 1~3번 선택지, reply1에 1번 풀이, reply2에 2·3번 풀이)", "인생 반등 직전에 유독 망가지는 생활 리듬 3가지 (수면·식욕·인맥 정리)"),
        ("병화(한낮 태양) 기질 일상 증거 3가지 — 분위기 다 띄워놓고 집에 와서 현타 오는 순간", _MBTI4_RULE + "연인이 핸드폰 화면을 계속 뒤집어 놓기 시작했을 때", "여름생 vs 겨울생 싸우고 난 뒤 사과하는 방식과 먼저 연락하는 타이밍 차이"),
        ("말랑 사주 메이트 3종(호랑·소리·마루)으로 보는 화났을 때 폭발 속도 비교", "자미두수 재백궁 일상 풀이: 벌긴 잘 버는데 통장 잔고 안 남는 사람 습관 폭로", "요즘 유독 악몽 꾸거나 잠 설친다면 체크할 연말연시 컨디션·기운 정리법"),
        ("겁재 강한 사주라 친구 때문에 손해 본다고? 사실 사람 덕으로 대박 나는 조건 3가지", _MBTI4_RULE + "내가 큰맘 먹고 해준 선물에 상대 반응이 미지근했을 때", "연락 끊긴 짝사랑/지인한테 먼저 안부 보내기 전 체크할 사주 타이밍 3가지"),
    ],
    # Cycle 2 (Day +10~14)
    [
        ("남 눈치 안 보고 은근히 자기 의견 다 관철시키는 직장 내 숨은 강자 사주 (무토·기토·인성)", _MBTI4_RULE + "여행 계획 세울 때 딱 30분 만에 갈등 터지는 순간", "결혼 전 꼭 체크할 싸움 패턴 — 말로 이기려는 사주 vs 침묵으로 말리는 사주"),
        ("친구한테 밥·선물은 잘 사는데 정작 본인한텐 짠 인간들 재물 사주 특징 3가지", "타로 3택 선택형: 앞으로 한 달 안에 들어올 제일 반가운 소식 방향 (본문 1~3번 선택지, reply1에 1번 풀이, reply2에 2·3번 풀이)", "올해 안 풀리던 일이 내년 입춘 지나면서 풀리는 사주별 첫 번째 신호 3가지"),
        ("정화(촛불·달빛) 기질 일상 증거 3가지 — 평소 조용하다가 한 사람한테만 집착 켜지는 순간", _MBTI4_RULE + "단체 술자리에서 내 옆자리에 마음에 드는 사람 앉았을 때", "토(흙) 기운 강한 사람과 목(나무) 기운 강한 사람이 오래 사귀는 리얼 일상 장면"),
        ("말랑 사주 메이트 3종(포니·도리·모찌)으로 보는 번아웃 왔을 때 숨는 동굴 유형", "자미두수 천이궁 일상 풀이: 고향 떠나 타지·해외 나가야 오히려 팔자 피는 사람 특징", "유독 남 일까지 떠안아 지치는 사람들을 위한 이번 달 에너지 누수 차단법"),
        ("인성 과다 사주라 실행력 느리다고? 생각 끝난 순간 남들 3배 속도로 뒤집는 이유", _MBTI4_RULE + "카톡 보냈는데 숫자는 사라지고 2시간째 답장 없을 때", "이직 면접·새 프로젝트 시작 전에 꼭 피해야 할 사주별 자폭 습관 2가지"),
    ],
    # Cycle 3 (Day +15~19)
    [
        ("상사·선배한테 아부 안 해도 희한하게 기회 몰리는 사람 사주 특징 (천을귀인·정인·식신)", _MBTI4_RULE + "오랜만에 만난 친구가 나한테 은근히 자랑만 늘어놓을 때", "초반엔 미친 듯이 끌리는데 6개월 지나면 제일 크게 싸우는 사주 상극 장면"),
        ("소액 절약하다가 결정적 순간에 크게 써서 인생 바뀌는 투자·커리어 사주 패턴 3가지", "타로 3택 선택형: 지금 연락할까 기다릴까 헷갈리는 그 사람의 현재 온도 (본문 1~3번 선택지, reply1에 1번 풀이, reply2에 2·3번 풀이)", "직장·전공·연애 중 한 번에 다 뒤집히기 직전 사주에 뜨는 겹침 징조 3가지"),
        ("임수(큰 강·바다) 기질 일상 증거 3가지 — 겉으론 쿨하게 다 넘기는데 속은 제일 깊은 타입", _MBTI4_RULE + "애인이나 썸 상대가 다른 이성 칭찬을 무심코 했을 때", "금(쇠) 기운 강한 사람과 화(불) 기운 강한 사람이 서로 100% 반하는 포인트"),
        ("말랑 사주 메이트 3종(보리·호랑·포니)으로 보는 연애 초반 직진 vs 밀당 본능", "자미두수 관록궁 일상 풀이: 남 밑에선 답답한데 리더 자리 앉으면 폭발하는 타입", "주변 정리·옷장 정리·카톡 차단 중 지금 내 운이 막혀있을 때 먼저 할 1가지"),
        ("상관 강해서 말 많고 싸가지 없다고? 사실 눈치 100단이라 바보인 척 못 하는 사주 특징", _MBTI4_RULE + "회사·모임에서 나 빼고 다른 사람들끼리만 친해진 걸 알았을 때", "결혼할 사람인지 그냥 스쳐갈 인연인지 3번만 만나보면 보이는 사주 신호"),
    ],
    # Cycle 4 (Day +20~24)
    [
        ("조용히 자기 할 일만 하는데 소문나게 팀 에이스 되는 사주 패턴 (정관·신금·계수)", _MBTI4_RULE + "월급 들어온 지 일주일 만에 통장 볼 때 나오는 반응", "재회하고 나서 또 똑같은 이유로 깨지는 커플들의 사주 공통점 3가지"),
        ("돈 모일 만하면 꼭 집안일이나 경조사로 목돈 빠져나가는 사주 현실 특징과 대처법", "타로 3택 선택형: 올 상반기 내 재물·커리어 흐름을 바꿀 열쇠 하나 (본문 1~3번 선택지, reply1에 1번 풀이, reply2에 2·3번 풀이)", "오래 붙어있던 운의 바닥이 끝나갈 때 나타나는 사소한 일상 변화 3가지"),
        ("계수(이슬·빗물) 기질 일상 증거 3가지 — 촉이 무서울 정도로 정확해서 먼저 눈치채는 순간", _MBTI4_RULE + "마음에 안 드는 사람이 계속 선 넘는 부탁할 때 거절 방식", "수(물) 기운 넘치는 사람 vs 화(불) 기운 넘치는 사람의 주말 데이트 온도 차"),
        ("말랑 사주 메이트 3종(토끼링·소리·도리)으로 보는 썸 탈 때 답장 속도·이유 폭로", "자미두수 복덕궁 일상 풀이: 남들이 보기엔 다 가졌는데 혼자 밤마다 허전한 이유", "새벽에 괜히 불안하고 생각이 꼬리를 무는 날, 사주 오행별로 끊어내는 현실 루틴"),
        ("역마살 있어서 정착 못 한다고? 한곳에 묶여 있으면 오히려 운 썩는 팔자 특징 3가지", _MBTI4_RULE + "칭찬 들었을 때 입은 웃는데 속으로 드는 진짜 생각", "퇴사 타이밍 놓쳐서 번아웃 오기 전 사주가 먼저 보내는 경고 3가지"),
    ],
    # Cycle 5 (Day +25~29)
    [
        ("후배·동료들 고민 상담 다 들어주다 정작 자기 커리어 놓치는 사주 특징과 선 긋는 법", _MBTI4_RULE + "친구가 내 전 애인 새 연애 소식을 눈치 없이 전했을 때", "나이 먹을수록 오히려 인연복 터지는 대기만성형 사주 특징 3가지"),
        ("동업하면 꼭 깨지는데 혼자 하면 2배 이상 버는 사주 돈 패턴 (비견·겁재 일상 증거)", "타로 3택 선택형: 지금 내 곁에 남을 진짜 내 편 힌트 (본문 1~3번 선택지, reply1에 1번 풀이, reply2에 2·3번 풀이)", "30대·인생 전환기 앞두고 유독 예전 취향과 인간관계가 낯설어지는 이유"),
        ("기토(논밭·정원) 기질 일상 증거 3가지 — 다 품어주는 척하지만 끝내 자기 실속 다 챙기는 순간", _MBTI4_RULE + "싸우고 나서 24시간 안에 먼저 연락하는지 버티는지", "사주에 토(흙)가 부족한 사람과 넘치는 사람의 현실 갈등 장면 비교"),
        ("말랑 사주 메이트 3종(유자·마루·모찌)으로 보는 직장 내 포지션과 야근 생존법", "자미두수 명궁 일상 풀이: 첫인상은 차가워 보이는데 친해지면 제일 의리 있는 타입", "인연운·재물운이 막힐 때 오히려 하지 말아야 할 섣부른 다짐 3가지"),
        ("도화살 많으면 바람기 있다고? 사실 자기 일·콘텐츠로 판 키우는 치트키 기질 3가지", _MBTI4_RULE + "약속 시간 10분 전 상대가 늦는다고 연락 왔을 때", "연애도 일도 '올해 안엔 결론 내야지' 조급한 사람한테 던지는 현실 팩폭"),
    ],
]

# 크리스마스 이브/당일 특집 슬롯 (christmas_special=True 일 때만 적용)
_CHRISTMAS_SLOT_OVERRIDES: Dict[Tuple[str, str], Tuple[str, str, str, str, bool]] = {
    ("2026-12-24", "evening"): (
        "MBTI",
        "MBTI",
        "크리스마스 이브 특집 — 검증된 MBTI 16유형 4그룹(1. INTJ·ISTJ·ISTP·INTP — ... 4줄, 16유형 모두 포함) 음슴체 팩폭: 크리스마스 이브 밤, 호감 있는 사람이나 썸 상대한테 카톡 보낼 때/연락 왔을 때 1초 만에 티 나는 무의식 행동. 기존 '좋아할 때 1초 습관'과 행동 절대 겹치지 않게 이브 밤 약속·카톡·선물·안부 장면으로 구체 묘사",
        "indirect",
        False,
    ),
    ("2026-12-25", "morning"): (
        "사주",
        "사주",
        "크리스마스 당일 특집 — 크리스마스·연말에 억지 모임 안 나가고 혼자 쉬어야 오히려 새해 직전 운이 확 트이는 사주 특징 3가지 (화개·편인·수/금 기운 일상 증거, 음슴체 단문)",
        "none",
        False,
    ),
    ("2026-12-25", "afternoon"): (
        "MBTI",
        "MBTI",
        "크리스마스 당일 특집 — 검증된 MBTI 16유형 4그룹(1. ~ 4. 4줄, 16유형 모두 포함) 음슴체 팩폭: 크리스마스 데이트·선물·약속 자리에서 상대한테 '아 이 사람 진짜 괜찮다' 확 반하거나 반대로 1초 만에 정 떨어지는 결정적 행동",
        "indirect",
        False,
    ),
    ("2026-12-25", "evening"): (
        "사주",
        "사주",
        "크리스마스 밤 특집 — 크리스마스 밤에 괜히 전 애인 생각나서 '잘 지내?' 보낼까 말까 폰 붙잡고 흔들리는 사주·연애 패턴 팩폭 + 지금 절대 하면 안 되는 행동 2가지 + 양자택일 반말 질문",
        "direct",
        False,
    ),
}


def _pattern_for(theme: str, cycle: int) -> List[List[Tuple[str, str, str, str, str, bool]]]:
    if theme != "jeongmi":
        angles = _DEFAULT_CYCLE_ANGLES[cycle % len(_DEFAULT_CYCLE_ANGLES)]
        out = []
        for d, day in enumerate(_FIVE_DAY_PATTERN):
            new_day = []
            for s_idx, (slot, cat, tag, _hint, mode, mate) in enumerate(day):
                new_day.append((slot, cat, tag, angles[d][s_idx], mode, mate))
            out.append(new_day)
        return out
    situations = _JEONGMI_MBTI_SITUATIONS[cycle % len(_JEONGMI_MBTI_SITUATIONS)]
    out = []
    for d, day in enumerate(_JEONGMI_FIVE_DAY_PATTERN):
        new_day = []
        for slot, cat, tag, hint, mode, mate in day:
            if hint.startswith(_MBTI_SITUATION_HINT):
                hint = _MBTI_SITUATION_HINT + situations[d]
            new_day.append((slot, cat, tag, hint, mode, mate))
        out.append(new_day)
    return out


@dataclass(frozen=True)
class SlotBlueprint:
    day_num: int
    scheduled_date: str
    slot: str
    category: str
    topic_tag: str
    format_hint: str
    cta_mode: str  # "direct" | "indirect" | "none"
    is_mate: bool = False
    attach_image: bool = False
    format_type: str = "분류형"  # "분류형" | "서사형" | "신호확인" | "사주심화"


class GeneratedSlotItem(BaseModel):
    day_num: int = Field(..., description="배정된 Day 번호 (정수)")
    slot: str = Field(..., description="morning | afternoon | evening")
    main_post: str = Field(
        ...,
        description="본문 첫 쓰레드. 첫 줄은 반드시 <제목> 꺽새 형식 + 빈 줄 + 100% 반말, 이모지/해시태그/마크다운/한자/가격/URL 금지, 8~11줄(서사형은 220~360자)",
    )
    reply1: str = Field(
        default="",
        description="작성자 첫 답글(추가 사례 1줄 또는 판정 보충 기준 — 링크/홍보/URL/가격 절대 금지, 100% 반말 1~2줄, 140자 이내)",
    )
    reply2: str = Field(
        default="",
        description="사용하지 않음. 반드시 빈 문자열('')",
    )


class GeneratedBatchPlan(BaseModel):
    items: List[GeneratedSlotItem] = Field(..., description="요청된 슬롯 순서대로 정확히 1:1 작성된 글 목록")


def compute_next_plan_anchor(
    existing_rows: Sequence[ScheduledSheetPost],
    today_kst: Optional[str] = None,
    min_start_date: Optional[str] = None,
) -> Tuple[int, datetime.date]:
    """기존 시트의 마지막 Day/예정일을 분석해 다음 30일 계획의 시작 (day_num, start_date)을 계산합니다."""
    max_day = 0
    max_date: Optional[datetime.date] = None

    for row in existing_rows:
        m = re.search(r"(\d+)", row.day_label or "")
        if m:
            max_day = max(max_day, int(m.group(1)))
        ds = (row.scheduled_date or "").strip()
        if ds:
            try:
                d = datetime.date.fromisoformat(ds[:10])
                if max_date is None or d > max_date:
                    max_date = d
            except ValueError:
                pass

    today_str = today_kst or get_kst_today_str()
    floor_str = min_start_date or today_str
    floor_date = datetime.date.fromisoformat(floor_str[:10])

    next_day = max_day + 1
    if max_date is not None:
        candidate = max_date + datetime.timedelta(days=1)
        start_date = max(candidate, floor_date)
    else:
        start_date = floor_date
    return next_day, start_date


MAX_LINK_OR_IMAGE_RATIO = 0.30


def _apply_media_link_cap(plan: List[SlotBlueprint], max_ratio: float = MAX_LINK_OR_IMAGE_RATIO) -> List[SlotBlueprint]:
    """
    노출 최적화 정책: 전체 글 중 링크 또는 사진이 포함된 글을 max_ratio(기본 30%) 이하로 제한합니다.
    - 1순위: 말랑 사주 메이트(is_mate=True) 행은 본문 사진(attach_image=True) 유지
    - 2순위: 남은 예산만큼 evening direct 행을 균등 간격으로 선택해 링크+CTA 사진 유지
    - 그 외 행: 링크 0개 · 사진 0장 순수 텍스트 (간접 유도는 약 20%만 텍스트 1줄 유지, 나머지는 '없음')
    """
    total = len(plan)
    if total == 0:
        return plan
    budget = int(total * max_ratio)

    mate_indices = [i for i, bp in enumerate(plan) if bp.is_mate]
    if len(mate_indices) > budget:
        mate_indices = mate_indices[:budget]
    selected_mate = set(mate_indices)

    rem_budget = max(0, budget - len(selected_mate))
    direct_candidates = [i for i, bp in enumerate(plan) if bp.cta_mode == "direct" and i not in selected_mate]
    selected_direct: set = set()
    if rem_budget > 0 and direct_candidates:
        if len(direct_candidates) <= rem_budget:
            selected_direct = set(direct_candidates)
        else:
            step = len(direct_candidates) / rem_budget
            for k in range(rem_budget):
                selected_direct.add(direct_candidates[min(int(k * step), len(direct_candidates) - 1)])

    # 텍스트 전용 간접 유도는 최대 20% 선으로 제한하고 나머지는 완전 단독 텍스트('none')로 비움
    indirect_candidates = [
        i for i, bp in enumerate(plan)
        if bp.cta_mode == "indirect" and i not in selected_mate and i not in selected_direct
        and bp.format_type not in ("분류형", "서사형")
    ]
    text_indirect_budget = max(0, int(total * 0.20))
    selected_text_indirect: set = set()
    if text_indirect_budget > 0 and indirect_candidates:
        step = max(1.0, len(indirect_candidates) / text_indirect_budget)
        for k in range(min(text_indirect_budget, len(indirect_candidates))):
            selected_text_indirect.add(indirect_candidates[min(int(k * step), len(indirect_candidates) - 1)])

    capped: List[SlotBlueprint] = []
    for i, bp in enumerate(plan):
        if i in selected_mate:
            capped.append(SlotBlueprint(
                day_num=bp.day_num, scheduled_date=bp.scheduled_date, slot=bp.slot,
                category=bp.category, topic_tag=bp.topic_tag, format_hint=bp.format_hint,
                cta_mode=bp.cta_mode, is_mate=True, attach_image=True, format_type=bp.format_type,
            ))
        elif i in selected_direct:
            capped.append(SlotBlueprint(
                day_num=bp.day_num, scheduled_date=bp.scheduled_date, slot=bp.slot,
                category=bp.category, topic_tag=bp.topic_tag, format_hint=bp.format_hint,
                cta_mode="direct", is_mate=False, attach_image=bp.attach_image, format_type=bp.format_type,
            ))
        elif i in selected_text_indirect:
            capped.append(SlotBlueprint(
                day_num=bp.day_num, scheduled_date=bp.scheduled_date, slot=bp.slot,
                category=bp.category, topic_tag=bp.topic_tag, format_hint=bp.format_hint,
                cta_mode="indirect", is_mate=False, attach_image=False, format_type=bp.format_type,
            ))
        else:
            capped.append(SlotBlueprint(
                day_num=bp.day_num, scheduled_date=bp.scheduled_date, slot=bp.slot,
                category=bp.category, topic_tag=bp.topic_tag, format_hint=bp.format_hint,
                cta_mode="none", is_mate=False, attach_image=False, format_type=bp.format_type,
            ))
    return capped


def _build_muse_sequence_blueprint(
    start_day: int,
    start_date: datetime.date,
    total_slots: int,
    pattern: Sequence[Tuple[str, str, str, str]],
    start_slot: str = "morning",
) -> List[SlotBlueprint]:
    """주어진 포맷 패턴(4:3:2:1 또는 6:4:3:1)을 지정된 시작 날짜·슬롯부터 total_slots개 전개합니다."""
    start_slot_idx = _SLOT_ORDER.index(start_slot) if start_slot in _SLOT_ORDER else 0
    counters: Dict[str, int] = {k: 0 for k in _MUSE_ANGLE_POOLS}
    plan: List[SlotBlueprint] = []
    for i in range(total_slots):
        abs_slot = start_slot_idx + i
        day_offset, slot_idx = divmod(abs_slot, 3)
        day_num = start_day + day_offset
        date_str = (start_date + datetime.timedelta(days=day_offset)).isoformat()
        slot = _SLOT_ORDER[slot_idx]
        fmt_type, category, topic_tag, cta_mode = pattern[i % len(pattern)]
        pool = _MUSE_ANGLE_POOLS[fmt_type]
        angle = pool[counters[fmt_type] % len(pool)]
        counters[fmt_type] += 1
        fmt_hint = _FORMAT_GUIDE_PREFIX[fmt_type] + angle
        plan.append(
            SlotBlueprint(
                day_num=day_num,
                scheduled_date=date_str,
                slot=slot,
                category=category,
                topic_tag=topic_tag,
                format_hint=fmt_hint,
                cta_mode=cta_mode,
                is_mate=False,
                attach_image=False,
                format_type=fmt_type,
            )
        )
    return _apply_media_link_cap(plan)


def build_14day_experiment_blueprint(
    start_day: int,
    start_date: datetime.date,
    start_slot: str = "afternoon",
) -> List[SlotBlueprint]:
    """Meta Muse 14일 실험 플랜(42행 = 14일 × 3슬롯, 6:4:3:1 × 3사이클):
    분류형 18(42.9%) / 서사형 12(28.6%) / 신호확인 9(21.4%) / 사주심화 3(7.1%).
    링크 CTA는 오직 신호확인(9) + 사주심화(3) = 12/42 (28.6%)에만 배치.
    """
    return _build_muse_sequence_blueprint(
        start_day=start_day,
        start_date=start_date,
        total_slots=42,
        pattern=_FOURTEEN_SLOT_EXPERIMENT_PATTERN,
        start_slot=start_slot,
    )


def build_30day_blueprint(
    start_day: int,
    start_date: datetime.date,
    days: int = DEFAULT_REFILL_DAYS,
    theme: Optional[str] = None,
    christmas_special: bool = False,
) -> List[SlotBlueprint]:
    """지정한 일수(기본 30일 = 90행)의 슬롯·포맷·CTA 청사진을 생성합니다.
    - 기본 테마: Meta Muse 4:3:2:1 포트폴리오 (분류형 40% / 서사형 30% / 신호확인 20% / 사주심화 10%, 링크 CTA <= 30% 오직 신호확인+사주심화에만)
    - 시즌 테마('jeongmi') 및 christmas_special=True: 기존 특집 패턴 호환 유지
    """
    active = _active_theme(theme)
    if not active and not christmas_special:
        return _build_muse_sequence_blueprint(
            start_day=start_day,
            start_date=start_date,
            total_slots=max(0, int(days) * 3),
            pattern=_TEN_SLOT_MUSE_PATTERN,
            start_slot="morning",
        )

    plan: List[SlotBlueprint] = []
    pinned_cta: Dict[int, str] = {}
    for d_idx in range(days):
        day_num = start_day + d_idx
        date_str = (start_date + datetime.timedelta(days=d_idx)).isoformat()
        if active == "jeongmi":
            pattern = _pattern_for(active, d_idx // 5)
            pattern_day = pattern[d_idx % len(pattern)]
        else:
            base_idx = d_idx * 3
            pattern_day = [
                (
                    _SLOT_ORDER[s_i],
                    _TEN_SLOT_MUSE_PATTERN[(base_idx + s_i) % len(_TEN_SLOT_MUSE_PATTERN)][1],
                    _TEN_SLOT_MUSE_PATTERN[(base_idx + s_i) % len(_TEN_SLOT_MUSE_PATTERN)][2],
                    _FORMAT_GUIDE_PREFIX[_TEN_SLOT_MUSE_PATTERN[(base_idx + s_i) % len(_TEN_SLOT_MUSE_PATTERN)][0]]
                    + _MUSE_ANGLE_POOLS[_TEN_SLOT_MUSE_PATTERN[(base_idx + s_i) % len(_TEN_SLOT_MUSE_PATTERN)][0]][
                        ((base_idx + s_i) // 10) % len(_MUSE_ANGLE_POOLS[_TEN_SLOT_MUSE_PATTERN[(base_idx + s_i) % len(_TEN_SLOT_MUSE_PATTERN)][0]])
                    ],
                    _TEN_SLOT_MUSE_PATTERN[(base_idx + s_i) % len(_TEN_SLOT_MUSE_PATTERN)][3],
                    False,
                )
                for s_i in range(3)
            ]
        for s_i, (slot, category, topic_tag, fmt_hint, cta_mode, is_mate) in enumerate(pattern_day):
            fmt_type = _TEN_SLOT_MUSE_PATTERN[(d_idx * 3 + s_i) % len(_TEN_SLOT_MUSE_PATTERN)][0] if not active else ("분류형" if category == "MBTI" else "사주심화")
            if christmas_special and (date_str, slot) in _CHRISTMAS_SLOT_OVERRIDES:
                ov_cat, ov_tag, ov_hint, ov_mode, ov_mate = _CHRISTMAS_SLOT_OVERRIDES[(date_str, slot)]
                idx = len(plan)
                pinned_cta[idx] = ov_mode
                plan.append(
                    SlotBlueprint(
                        day_num=day_num,
                        scheduled_date=date_str,
                        slot=slot,
                        category=ov_cat,
                        topic_tag=ov_tag,
                        format_hint=ov_hint,
                        cta_mode=ov_mode,
                        is_mate=ov_mate,
                        attach_image=False,
                        format_type="분류형" if ov_mode == "indirect" else ("사주심화" if ov_mode == "direct" else "서사형"),
                    )
                )
            else:
                plan.append(
                    SlotBlueprint(
                        day_num=day_num,
                        scheduled_date=date_str,
                        slot=slot,
                        category=category,
                        topic_tag=topic_tag,
                        format_hint=fmt_hint,
                        cta_mode=cta_mode,
                        is_mate=is_mate,
                        attach_image=False,
                        format_type=fmt_type,
                    )
                )
    capped = _apply_media_link_cap(plan)
    if not christmas_special or not pinned_cta:
        return capped

    budget = int(len(capped) * MAX_LINK_OR_IMAGE_RATIO)
    adjusted = list(capped)
    for idx, ov_mode in pinned_cta.items():
        bp = adjusted[idx]
        adjusted[idx] = SlotBlueprint(
            day_num=bp.day_num, scheduled_date=bp.scheduled_date, slot=bp.slot,
            category=bp.category, topic_tag=bp.topic_tag, format_hint=bp.format_hint,
            cta_mode=ov_mode, is_mate=bp.is_mate, attach_image=False, format_type=bp.format_type,
        )

    def _count_link_or_img(items: List[SlotBlueprint]) -> int:
        return sum(1 for x in items if x.cta_mode == "direct" or x.attach_image)

    for idx in range(len(adjusted) - 1, -1, -1):
        if _count_link_or_img(adjusted) <= budget:
            break
        if idx in pinned_cta:
            continue
        bp = adjusted[idx]
        if bp.cta_mode == "direct" or (bp.attach_image and not bp.is_mate):
            adjusted[idx] = SlotBlueprint(
                day_num=bp.day_num, scheduled_date=bp.scheduled_date, slot=bp.slot,
                category=bp.category, topic_tag=bp.topic_tag, format_hint=bp.format_hint,
                cta_mode="none", is_mate=False, attach_image=False, format_type=bp.format_type,
            )
    return adjusted


def pick_service_images_for_row(
    cta_type: str,
    cta_text: str,
    is_mate: bool = False,
    day_num: int = 1,
    slot: str = "morning",
    attach_image: bool = True,
) -> Tuple[str, str]:
    """
    글 유형에 맞춰 (image_urls_str, image_target_label)을 반환합니다.
    - attach_image=False: ('', '') (링크·사진 30% 상한 정책)
    - 말랑 사주 메이트 글: 본문('본문')에 캐릭터 이미지 2~3장 캐러셀 첨부
    - 그 외 CTA 답글이 있는 행: CTA 답글('CTA')에 실제 서비스 이미지 1장 첨부
    - CTA 답글이 없는 순수 글('없음'): ('', '')
    """
    if not attach_image:
        return "", ""
    if is_mate:
        img_set = SAJU_MATE_IMAGE_SETS[day_num % len(SAJU_MATE_IMAGE_SETS)]
        return ", ".join(img_set), "본문"

    if not cta_text or cta_type == "없음":
        return "", ""

    slot_offset = {"morning": 0, "afternoon": 1, "evening": 2}.get(slot, 0)
    seed = day_num * 3 + slot_offset

    if "3년점수표" in cta_type:
        pool = [SERVICE_CTA_IMAGES["year"], SERVICE_CTA_IMAGES["map"], SERVICE_CTA_IMAGES["summary"]]
    elif "카톡1:1" in cta_type:
        pool = [SERVICE_CTA_IMAGES["og"], SERVICE_CTA_IMAGES["natal"]]
    elif "오늘운세" in cta_type:
        pool = [SERVICE_CTA_IMAGES["summary"], SERVICE_CTA_IMAGES["og"]]
    else:
        pool = [SERVICE_CTA_IMAGES["natal"], SERVICE_CTA_IMAGES["summary"], SERVICE_CTA_IMAGES["cover"]]

    return pool[seed % len(pool)], "CTA"


# ─────────────────────────────────────────────────────────────
# 무료 분석 중심 주제별 1:1 맞춤형 CTA 빌더 (가격 표기 0건)
# ─────────────────────────────────────────────────────────────
_SERVICE_LABELS = {
    "crush": "짝사랑", "couple": "연인궁합", "marriage": "결혼궁합", "married": "부부궁합", "reunion": "재회",
    "wealth": "재물", "business": "창업", "job": "취업", "jobchange": "이직", "jamidusu": "자미두수",
    "tarot": "타로", "today": "오늘운세", "trip": "여행",
}


def _classify_row_service(main_post: str, category: str, topic_tag: str, is_mate: bool = False) -> str:
    """시트 '서비스 연결' 컬럼 값(서비스 key)."""
    if is_mate:
        return "mate"
    from pipeline.cta import classify_service
    return classify_service(main_post, category, topic_tag=topic_tag)


def build_v2_custom_cta(
    main_post: str,
    category: str,
    topic_tag: str,
    cta_mode: str,
    day_num: int = 1,
    slot: str = "morning",
    is_mate: bool = False,
    format_type: Optional[str] = None,
) -> Tuple[str, str]:
    """
    가격 언급 없이 실제 무료 진입 축(무료 만세력·미리보기 / 카톡 1:1 질문 1개 무료 /
    3년 점수표 무료 미리보기 / 무료 오늘의 운세 / 사주 메이트 무료 미리보기) 중심으로
    (cta_type, reply3_text)를 반환합니다.
    - Meta Muse 규칙: 분류형·서사형에는 링크/홍보 CTA를 붙이지 않음('없음', '').
    - 신호확인형·사주심화형에만 본문 판정과 직결된 링크 답글을 붙임.
    """
    if cta_mode == "none" or format_type in ("분류형", "서사형"):
        return "없음", ""

    text = f"{main_post or ''} {topic_tag or ''} {category or ''}"
    first_line = extract_bracket_title(main_post or "")
    t_title = first_line + " " + (topic_tag or "")
    slot_offset = {"morning": 0, "afternoon": 1, "evening": 2}.get(slot, 0)
    v_seed = day_num * 3 + slot_offset

    is_3y = any(k in t_title for k in ("3년", "대운", "내년", "전환기", "징조", "공망", "정미년", "새해", "신년", "2027")) or ("3년" in text and "대운" in text)
    is_reunion = any(k in text for k in ("재회", "전 애인", "헤어지", "이별", "연락 올"))
    is_crush = "짝사랑" in text
    is_job = any(k in t_title for k in ("이직", "퇴사", "직장", "취직", "승진", "창업", "사업", "회사", "상사", "일머리"))
    is_couple_worry = any(k in t_title for k in ("썸", "답장", "속마음", "권태기", "남자복", "소개팅", "고민"))
    is_tarot = topic_tag == "타로" or "타로" in t_title

    if cta_mode == "direct":
        if is_mate:
            return (
                "직접-사주메이트무료",
                "회원가입 없이 생년월일이랑 MBTI만 넣으면 무료 만세력 4주 원국표랑 내 말랑 사주 메이트 무료 미리보기 바로 확인됨\nhttps://www.mbtiju.com/mate",
            )
        if format_type == "신호확인":
            from pipeline.cta import classify_service, service_url
            svc_key = classify_service(main_post, category, topic_tag=topic_tag)
            if is_reunion or "재회" in t_title:
                target_url = service_url("reunion", "threads")
                return (
                    "직접-신호확인-재회",
                    f"상대 MBTI랑 내 사주 흐름까지 같이 보면, 이 신호가 일시적인지 패턴인지 구분됨\n회원가입 없이 무료 만세력·미리보기 확인은 여기서 바로 가능함\n{target_url}",
                )
            if is_crush or "짝사랑" in t_title:
                target_url = service_url("crush", "threads")
                return (
                    "직접-신호확인-짝사랑",
                    f"상대 MBTI랑 내 사주 흐름까지 같이 보면, 이 신호가 일시적인지 패턴인지 구분됨\n회원가입 없이 무료 만세력·미리보기 확인은 여기서 바로 가능함\n{target_url}",
                )
            if svc_key in ("couple", "marriage", "married", "reunion", "crush"):
                target_url = service_url(svc_key, "threads")
                label = _SERVICE_LABELS.get(svc_key, svc_key)
                return (
                    f"직접-신호확인-{label}",
                    f"상대 MBTI랑 내 사주 흐름까지 같이 보면, 이 신호가 일시적인지 패턴인지 구분됨\n회원가입 없이 무료 만세력·미리보기 확인은 여기서 바로 가능함\n{target_url}",
                )
            return (
                "직접-신호확인-만세력",
                "상대 MBTI랑 내 사주 흐름까지 같이 보면, 이 신호가 일시적인지 패턴인지 구분됨\n회원가입 없이 무료 만세력 원국표·미리보기 확인은 여기서 바로 가능함\nhttps://www.mbtiju.com",
            )
        if format_type == "사주심화":
            if is_3y or (day_num % 2 == 0):
                return (
                    "직접-사주심화-3년점수표",
                    "내 사주 8글자랑 앞으로 3년 흐름까지 같이 보면 반복되는 관계 패턴이 보임\n회원가입 없이 무료 만세력 원국표랑 3년 점수표 미리보기 바로 확인 가능함\nhttps://www.mbtiju.com/premium",
                )
            return (
                "직접-사주심화-만세력",
                "내 사주 8글자에 어떤 오행·신살이 깔려 있는지부터 보면 왜 같은 관계가 반복되는지 보임\n회원가입 없이 무료 만세력 4주 원국표·미리보기 바로 확인 가능함\nhttps://www.mbtiju.com",
            )
        # 주제가 특정 서비스(짝사랑·재회·재물·이직·타로 등)면 그 서비스 페이지로 직결 (cta.classify_service, 러너 재조정과 동일 매퍼)
        from pipeline.cta import classify_service, service_threads_cta
        svc_key = classify_service(main_post, category, topic_tag=topic_tag)
        if svc_key not in ("saju", "premium", "mate"):
            return (f"직접-{_SERVICE_LABELS.get(svc_key, svc_key)}연결", service_threads_cta(svc_key, seed=v_seed))
        if is_reunion or is_crush or is_couple_worry:
            return (
                "직접-카톡1:1무료",
                "혼자 끙끙 앓던 그 고민 하나, 사주랑 MBTI 같이 넣고 카톡으로 짚어봐\n회원가입 없이 카톡 채널 1:1 사주·MBTI 상담에서 질문 1개 무료로 먼저 물어볼 수 있음\n전문가가 검증하는 사주·MBTI 답변을 평일 기준 24시간 이내 보내줌\nhttps://pf.kakao.com/_xcdXJX/chat",
            )
        if is_3y or (is_job and day_num % 2 == 0):
            return (
                "직접-3년점수표무료",
                "앞으로 3년 중 언제 밟고 언제 조심해야 할지 대운 타이밍부터 숫자로 찍어봐\n회원가입 없이 올해 남은 기간+3년 치 재물·커리어·인연·건강 점수표를 무료로 먼저 확인할 수 있음\nhttps://www.mbtiju.com/premium",
            )
        if category == "운세" and not ("자미두수" in text):
            return (
                "직접-무료오늘운세",
                "요즘 흐름이 헷갈리면 오늘 조심해야 할 포인트부터 매일 체크해봐\n회원가입 없이 오늘의 운세랑 만세력 4주 원국 분석 모두 무료로 바로 확인할 수 있음\nhttps://www.mbtiju.com/myluck?type=today",
            )
        return (
            "직접-무료만세력",
            "내 사주 8글자에 어떤 오행·신살이 깔려 있는지부터 알아야 패턴이 보임\n회원가입 없이 생년월일만으로 무료 만세력 4주 원국 분석이랑 사주 프리뷰 바로 확인해봐\nhttps://www.mbtiju.com",
        )

    # ── cta_mode == "indirect" (URL 절대 금지, 무료 분석 중심 프로필 유입 유도) ──
    # 주제가 특정 서비스(짝사랑·재회·재물·이직·타로 등)면 URL 없이 그 서비스 이름을 명시 (카톡 상담 고민형은 아래 기존 분기 유지)
    if not is_mate and not (is_reunion or is_crush or is_couple_worry):
        from pipeline.cta import classify_service, service_indirect_cta
        ind_key = classify_service(main_post, category, topic_tag=topic_tag)
        ind_text = service_indirect_cta(ind_key, seed=v_seed) if ind_key not in ("saju", "consult") else ""
        if ind_text:
            return (f"간접-{_SERVICE_LABELS.get(ind_key, ind_key)}명시", ind_text)
    if is_mate:
        return (
            "간접-사주메이트무료",
            "내 사주랑 똑 닮은 말랑 사주 메이트가 뭔지 궁금하면 프로필에서 무료 만세력 분석이랑 메이트 무료 미리보기 찍고 가",
        )
    if is_reunion or is_crush or is_couple_worry:
        variants = [
            ("간접-카톡1:1무료", "혼자 밤새 고민하다 지치지 말고 프로필 카톡 1:1 상담에서 질문 1개 무료로 먼저 물어보고 가\n회원가입 없이 바로 접수됨"),
            ("간접-카톡1:1무료", "지금 답답한 연애·속마음 고민 하나만 프로필 카톡 1:1 상담에서 질문 1개 무료로 먼저 받아보고 가"),
        ]
        return variants[v_seed % len(variants)]
    if is_tarot:
        variants = [
            ("간접-무료오늘운세", "오늘 내 운 흐름이 어느 쪽으로 열리는지 프로필에서 무료 오늘의 운세랑 무료 만세력 분석부터 보고 가"),
            ("간접-카톡1:1무료", "3택 말고 내 상황 그대로 짚어서 물어보려면 프로필 카톡 1:1 상담에서 질문 1개 무료로 먼저 물어보고 가"),
        ]
        return variants[v_seed % len(variants)]
    if is_3y:
        return (
            "간접-3년점수표무료",
            "내 앞으로 3년 대운 흐름이 어떤지 궁금하면 프로필에서 무료 만세력 분석이랑 3년 운세 점수표 무료 미리보기 찍고 가",
        )
    if category == "MBTI":
        variants = [
            ("간접-무료만세력", "같은 MBTI라도 사주 오행 따라 성향이 완전 갈림\n프로필에서 회원가입 없이 무료 만세력 분석부터 하고 가"),
            ("간접-무료만세력", "겉 MBTI랑 다른 내 진짜 속기질 궁금하면 프로필에서 무료 만세력 분석부터 찍고 가"),
        ]
        return variants[v_seed % len(variants)]

    base_variants = [
        ("간접-무료만세력", "내 사주에 이 글자 있는지 아직 모르면 프로필에서 무료 만세력 분석 하고 가\n회원가입 없이 생년월일만 넣으면 4주 원국표 바로 나옴"),
        ("간접-무료만세력", "본인 일간이랑 부족한 오행이 뭔지 모르면 프로필에서 무료 만세력 분석부터 찍고 가\n회원가입 없이 바로 확인됨"),
        ("간접-무료만세력", "내 사주 원국에 어떤 신살·십성 깔려 있는지 프로필에서 무료 만세력 분석 하고 가\n가입 절차 없이 바로 볼 수 있음"),
    ]
    return base_variants[v_seed % len(base_variants)]


_HANJA_RE = re.compile(r"[一-鿿]")
MIN_BODY_CHARS = 120  # 제목 제외 본문 최소 글자 수 (제목만 있는 글이 발행되던 문제 방지)


def _sanitize_generated_body(text: str) -> str:
    cleaned = _ensure_bracket_title(_clean_post(text or ""))
    cleaned = re.sub(r"https?://\S+", "", cleaned).strip()
    # 괄호 한자 병기 '목(木)', '정미(丁未)' 는 괄호째 제거
    cleaned = re.sub(r"\s?\([一-鿿\s,·]+\)", "", cleaned)
    return format_threads_readability(_clean_post(cleaned), is_main=True)


# 설명체(해체) 종결: '~해.' '~야.' '~거야.' '~있어.' '~돼.' 등 마침표로 끝나는 친절한 해설 말투.
# (조회 5만~52만 글은 '~함/~임' 음슴체 + 마침표 거의 없음, 12월 중순 저조 글은 전부 이 설명체였음)
_EXPLAIN_TONE_LINE_RE = re.compile(r"(?:[해야어아워줘봐돼]|거야|있어|없어|이야|할까|같아|거지|되지)\s*[.]+\s*$")
_EXPLAIN_TONE_ASK_RE = re.compile(r"(?:생각해|어때|있어|어떻게 .{0,12}(?:할까|필요할까|생각해))\s*\?\s*$")
_LABEL_TITLE_RE = re.compile(r"(?:하기|고르기|비교|매칭|처방하기|알아보기|살펴보기)\s*>?\s*$")
_BAIT_PHRASES = ("to be continued", "해석은 아래", "아래에!", "해석은 다음 글에서")
_BANNED_TITLE_SAJU_TERMS = (
    "병화", "계수", "경금", "갑목", "을목", "정화", "무토", "기토", "신금", "임수",
    "재백궁", "부처궁", "관록궁", "천이궁", "복덕궁", "공망", "편관", "식신", "상관", "겁재", "도화살",
)
_BANNED_TITLE_MASCOT_TERMS = ("말랑이", "보리", "호랑", "포니", "모찌", "토끼링")
_RANKING_TITLE_RE = re.compile(r"(?:TOP\s*\d+|(?<![\d선])순위)", re.IGNORECASE)


def _title_muse_issue(title: str) -> str:
    """Meta Muse 제목 금지 규칙 위반 여부를 반환(문제 없으면 빈 문자열)."""
    clean = (title or "").strip("<>").strip()
    if not clean:
        return ""
    if _RANKING_TITLE_RE.search(clean):
        return f"순위형 제목 금지({clean})"
    for term in _BANNED_TITLE_SAJU_TERMS:
        if term in clean:
            return f"사주 전문용어 제목 금지({term})"
    for term in _BANNED_TITLE_MASCOT_TERMS:
        if term in clean:
            return f"맥락 없는 고유명사 제목 금지({term})"
    return ""


def _tone_issue(body: str) -> str:
    """조회수 상위 글의 음슴체 단문 톤 및 Muse 제목 규칙에서 벗어난 글을 가려냅니다."""
    lines = [l.strip() for l in (body or "").strip().splitlines() if l.strip()]
    if not lines:
        return ""
    title = lines[0]
    if _LABEL_TITLE_RE.search(title.strip("<>").strip() + ">"):
        return "주제 라벨형 제목(~하기/~비교)"
    muse_title_err = _title_muse_issue(title)
    if muse_title_err:
        return muse_title_err
    low = (body or "").lower()
    if any(p in low for p in _BAIT_PHRASES):
        return "낚시성 예고 문구"
    rest = lines[1:]
    explain = sum(1 for l in rest if _EXPLAIN_TONE_LINE_RE.search(l))
    if explain >= 2:
        return f"설명체 문체(~해./~야./~거야. {explain}줄)"
    if rest and _EXPLAIN_TONE_ASK_RE.search(rest[-1]):
        return "의견 묻기형 마무리(~생각해?/~어때?)"
    return ""


def _body_quality_issue(body: str) -> str:
    """발행 불가 사유를 반환(문제 없으면 빈 문자열)."""
    tone = _tone_issue(body)
    if tone:
        return tone
    lines = (body or "").strip().splitlines()
    rest = "\n".join(lines[1:]).strip()
    if len(rest) < MIN_BODY_CHARS:
        return f"본문 부족({len(rest)}자)"
    if _HANJA_RE.search(body or ""):
        return "한자 포함"
    if _has_polite_ending([body]):
        return "존댓말 포함"
    non_empty_rest = [l.strip() for l in lines[1:] if l.strip()]
    if len(non_empty_rest) < 3:
        return f"줄바꿈 부족({len(non_empty_rest)}줄)"
    if max((len(l) for l in non_empty_rest), default=0) > 120:
        return "과도하게 긴 줄(120자 초과)"
    return ""


_TOPIC_STOPWORDS = {
    "사주", "특징", "이유", "사람", "사람들", "유형", "mbti", "진짜", "제일", "가장",
    "공통점", "방법", "방식", "순간", "때", "있는", "없는", "하는", "되는", "보는",
}


def _extract_content_tokens(title: str) -> set:
    words = re.findall(r"[가-힣a-zA-Z0-9]{2,}", (title or "").lower())
    return {w for w in words if w not in _TOPIC_STOPWORDS}


def _char_bigrams(norm: str) -> set:
    if len(norm) < 2:
        return {norm} if norm else set()
    return {norm[i : i + 2] for i in range(len(norm) - 1)}


def _is_near_duplicate_title(title: str, existing_titles: Sequence[str]) -> bool:
    """정규화 완전 일치, 문자 2-gram Jaccard >= 0.45, 핵심 토큰 2개+ 중복률 >= 0.60이면 유사 중복으로 판단."""
    norm = _normalize_for_dedup(title)
    if len(norm) < 4:
        return True
    bigrams = _char_bigrams(norm)
    tokens = _extract_content_tokens(title)
    for ex in existing_titles:
        ex_norm = _normalize_for_dedup(ex)
        if not ex_norm:
            continue
        if norm == ex_norm:
            return True
        ex_bigrams = _char_bigrams(ex_norm)
        if bigrams and ex_bigrams:
            union = len(bigrams | ex_bigrams)
            if union and (len(bigrams & ex_bigrams) / union) >= 0.45:
                return True
        ex_tokens = _extract_content_tokens(ex)
        if tokens and ex_tokens:
            shared = len(tokens & ex_tokens)
            if shared >= 2 and (shared / min(len(tokens), len(ex_tokens))) >= 0.60:
                return True
    return False


def _has_banned_phrase(text: str) -> bool:
    return any(bw in (text or "") for bw in _BANNED_PHRASES)


def _call_threads_llm_strict(
    system_prompt: str,
    user_prompt: str,
    model_name: str,
    temperature: float = 0.9,
) -> GeneratedBatchPlan:
    """gemini-4-helium(또는 지정 모델) 우선 호출, 실패 시 gpt-5.5 명시 폴백 (gpt-4o-mini 저하 방지)."""
    gemini_err: Optional[Exception] = None
    try:
        res = _generate_json_gemini(system_prompt, user_prompt, GeneratedBatchPlan, temperature, model_name)
        if isinstance(res, dict):
            res = GeneratedBatchPlan.model_validate(res)
        print(f"[SHEET-REFILL][LLM] gemini/{model_name} 성공 ({len(res.items)}건)")
        return res
    except Exception as e:
        gemini_err = e
        print(f"[SHEET-REFILL][WARN] gemini/{model_name} 실패 → OpenAI 상위 모델 폴백 시도: {str(e)[:200]}")

    oa_model = os.getenv("THREADS_OPENAI_MODEL") or DEFAULT_THREADS_OPENAI_FALLBACK
    try:
        res = _generate_json_openai(system_prompt, user_prompt, GeneratedBatchPlan, temperature, oa_model)
        if isinstance(res, dict):
            res = GeneratedBatchPlan.model_validate(res)
        print(f"[SHEET-REFILL][LLM] openai/{oa_model} 폴백 성공 ({len(res.items)}건)")
        return res
    except Exception as oa_err:
        raise RuntimeError(f"Gemini({model_name}) 및 OpenAI({oa_model}) 모두 실패: {gemini_err} | {oa_err}")


def _generate_batch_with_llm(
    batch: Sequence[SlotBlueprint],
    avoid_titles: Sequence[str],
    llm_caller: Optional[Callable] = None,
    theme: Optional[str] = None,
) -> Dict[Tuple[int, str], GeneratedSlotItem]:
    """배치를 LLM Structured JSON으로 생성합니다."""
    slot_spec_lines = []
    for bp in batch:
        slot_spec_lines.append(
            f"- Day {bp.day_num} ({bp.scheduled_date}) | slot={bp.slot} | 포맷={bp.format_type} | 카테고리={bp.category} | 태그={bp.topic_tag} | 가이드={bp.format_hint} "
            "[reply1=작성자 첫 답글(추가 사례/판정 보충 기준 1~2줄, 링크/홍보 절대 금지), reply2='']"
        )

    avoid_sample = list(avoid_titles)[-250:]
    avoid_block = "\n".join(f"- {t}" for t in avoid_sample) if avoid_sample else "(없음)"

    system_prompt = (
        f"{STYLE_GUIDE}\n\n"
        "[배치 생성 추가 규칙 — Meta Muse 60일 데이터 검증]\n"
        "- 본문 첫 줄 <제목>은 `연애 상황 + 시간/숫자 + 반전 또는 판정` 공식으로 쓰고, 사주 전문용어·순위형(TOP 3/순위)·맥락 없는 고유명사(말랑이/보리/호랑/포니/모찌/토끼링)를 제목에 절대 넣지 마라.\n"
        "- 분류형·신호확인·사주심화는 8~11줄(제목+공감 훅+빈 줄+핵심 3~4줄+빈 줄+판정 1줄+5초 2~3택 질문+필요 시 다음 글 예고).\n"
        "- 단일 유형 서사형은 반전 제목 + 겉모습→속마음→관계 피해→구체 경험 대입 질문 + 다음 편 예고.\n"
        "- 본문(main_post)과 reply1에 서비스 홍보, URL, 가격(원), '프로필 링크', 'AI 분석' 언급 절대 금지 (CTA는 시스템이 별도 reply3 컬럼에 자동 매핑함).\n"
        "- reply1은 독자 대화를 열거나 본문 판정을 보강하는 작성자 첫 답글(추가 사례 1~2줄, 100% 반말, 이모지 0개, 한자 0개, 링크 0개)을 반드시 작성해라. reply2는 반드시 빈 문자열('').\n"
        "- 아래 기존 제목 목록에 있는 문장을 말만 바꿔 재탕하지 마라. 같은 MBTI 조합 + 같은 사건 반복 금지.\n"
        "- 모든 글은 100% 반말(음슴체), 이모지 0개, 한자 0개, 해시태그 0개."
    )
    active = _active_theme(theme)
    if active:
        system_prompt += "\n\n" + _THEME_CONTEXT[active]

    user_prompt = (
        f"아래 {len(batch)}개 슬롯에 맞춰 Threads 게시용 글을 JSON으로 정확히 {len(batch)}개 작성해라.\n"
        "각 항목의 day_num과 slot은 아래 목록과 정확히 일치해야 한다.\n"
        "main_post에는 <제목> 한 줄 + 빈 줄 + 본문(7~12줄, 공백 포함 220~350자)을 모두 넣어라. 제목만 쓰면 실패로 처리된다.\n\n"
        "[생성할 슬롯 목록]\n"
        + "\n".join(slot_spec_lines)
        + "\n\n[기존에 이미 작성·발행된 제목 목록 — 절대 주제나 제목이 겹치거나 말만 바꿔 재탕하지 말 것]\n"
        + avoid_block
    )

    # 릴스용 기본값(GEMINI_TEXT_MODEL=flash)이 아니라 Threads 전용 상위 모델(gemini-4-helium)을 쓴다.
    # flash/gpt-4o-mini는 '~해./~야.' 설명체로 흘러 조회수가 5~100대로 급락했음(2026-12 실측).
    model_name = os.getenv("THREADS_REFILL_MODEL") or DEFAULT_THREADS_MODEL
    last_err: Optional[Exception] = None
    for attempt in range(3):
        try:
            if llm_caller is not None:
                result = llm_caller(
                    system_prompt,
                    user_prompt,
                    GeneratedBatchPlan,
                    temperature=0.9,
                    model_name=model_name,
                )
            else:
                result = _call_threads_llm_strict(
                    system_prompt,
                    user_prompt,
                    model_name=model_name,
                    temperature=0.9,
                )
            if isinstance(result, dict):
                result = GeneratedBatchPlan.model_validate(result)
            mapped: Dict[Tuple[int, str], GeneratedSlotItem] = {}
            for item in result.items:
                key = (int(item.day_num), (item.slot or "").strip().lower())
                if key not in mapped and (item.main_post or "").strip():
                    mapped[key] = item
            if len(mapped) >= len(batch):
                return mapped
            if attempt == 2 and mapped:
                return mapped
            last_err = RuntimeError(f"배치 슬롯 부족: {len(mapped)}/{len(batch)}")
        except Exception as e:
            last_err = e
            print(f"[SHEET-REFILL][WARN] 배치 생성 재시도 ({attempt + 1}/3): {e}")

    raise RuntimeError(f"30일 시트 배치 생성 실패: {last_err}")


def _sanitize_reply1(text: str) -> str:
    """작성자 첫 답글(reply1): URL·한자·이모지·마크다운 제거 + 반말/가독성 정제."""
    raw = (text or "").strip()
    if not raw:
        return ""
    cleaned = re.sub(r"https?://\S+", "", raw)
    cleaned = re.sub(r"\s?\([一-鿿\s,·]+\)", "", cleaned)
    cleaned = re.sub(r"[一-鿿]+", "", cleaned)
    cleaned = _clean_post(cleaned)
    return format_threads_readability(cleaned, is_main=False)[:220].strip()


def _build_validated_row(bp: SlotBlueprint, item: GeneratedSlotItem) -> List[str]:
    """검증된 GeneratedSlotItem 하나를 시트 16컬럼(A:P) 행으로 변환합니다."""
    main_clean = _sanitize_generated_body(item.main_post)
    r1_clean = _sanitize_reply1(item.reply1)
    if r1_clean and (_has_banned_phrase(r1_clean) or "프로필 링크" in r1_clean or re.search(r"\d[\d,]*\s*원", r1_clean)):
        r1_clean = ""
    r2_clean = ""

    cta_type, cta_text = build_v2_custom_cta(
        main_post=main_clean,
        category=bp.category,
        topic_tag=bp.topic_tag,
        cta_mode=bp.cta_mode,
        day_num=bp.day_num,
        slot=bp.slot,
        is_mate=bp.is_mate,
        format_type=bp.format_type,
    )
    cta_clean = _clean_post(cta_text) if cta_text else ""
    img_urls_str, img_target = pick_service_images_for_row(
        cta_type=cta_type,
        cta_text=cta_clean,
        is_mate=bp.is_mate,
        day_num=bp.day_num,
        slot=bp.slot,
        attach_image=bp.attach_image,
    )

    for check_txt in (main_clean, r1_clean, r2_clean, cta_clean):
        if check_txt and _has_banned_phrase(check_txt):
            raise RuntimeError(f"금지어 감지됨 (Day {bp.day_num} {bp.slot})")
    if cta_clean and _has_polite_ending([cta_clean]):
        raise RuntimeError(f"CTA 존댓말 감지됨 (Day {bp.day_num} {bp.slot})")

    return [
        f"Day {bp.day_num}",
        bp.scheduled_date,
        bp.slot,
        bp.category,
        _sanitize_tag(bp.topic_tag) or bp.category,
        "대기",
        main_clean,
        r1_clean,
        r2_clean,
        cta_clean,
        cta_type,
        "",
        "",
        img_urls_str,
        img_target,
        _classify_row_service(main_clean, bp.category, bp.topic_tag, bp.is_mate),
    ]


def generate_single_slot_row(
    day_num: int,
    scheduled_date: str,
    slot: str,
    category: str,
    topic_tag: str,
    format_hint: str,
    cta_mode: str = "indirect",
    is_mate: bool = False,
    attach_image: bool = False,
    existing_titles: Optional[Sequence[str]] = None,
    llm_caller: Optional[Callable] = None,
    theme: Optional[str] = None,
) -> List[str]:
    """단일 특집 슬롯(예: 크리스마스 이브 evening) 1행을 품질/중복 검증 후 생성합니다."""
    bp = SlotBlueprint(
        day_num=day_num,
        scheduled_date=scheduled_date,
        slot=slot,
        category=category,
        topic_tag=topic_tag,
        format_hint=format_hint,
        cta_mode=cta_mode,
        is_mate=is_mate,
        attach_image=attach_image,
    )
    used_titles = list(existing_titles or [])
    last_reason = ""
    for attempt in range(4):
        try:
            gen_map = _generate_batch_with_llm([bp], used_titles, llm_caller=llm_caller, theme=theme)
        except Exception as e:
            last_reason = str(e)
            continue
        item = gen_map.get((bp.day_num, bp.slot))
        if item is None:
            last_reason = "응답 항목 누락"
            continue
        body = _sanitize_generated_body(item.main_post)
        title = extract_bracket_title(body)
        q_issue = _body_quality_issue(body)
        if not body:
            last_reason = "빈 본문"
        elif _has_banned_phrase(body):
            last_reason = "금지어 포함"
        elif q_issue:
            last_reason = q_issue
        elif _is_near_duplicate_title(title, used_titles):
            last_reason = f"유사 중복 제목: {title}"
        else:
            return _build_validated_row(bp, item)
        print(f"[SHEET-REFILL][WARN] 단일 슬롯 재시도 ({attempt + 1}/4): {last_reason}")
    raise RuntimeError(f"Day {bp.day_num} {bp.slot} 단일 슬롯 생성 실패: {last_reason}")


def generate_rows_from_blueprint(
    blueprint: Sequence[SlotBlueprint],
    existing_rows: Sequence[ScheduledSheetPost],
    batch_size: int = 10,
    llm_caller: Optional[Callable] = None,
    theme: Optional[str] = None,
    extra_avoid_titles: Optional[Sequence[str]] = None,
) -> List[List[str]]:
    """임의의 SlotBlueprint 리스트를 LLM 배치 생성·중복/품질 검증 후 시트 16컬럼 행으로 변환합니다."""
    used_titles: List[str] = []
    for row in existing_rows:
        if row.posts:
            t = extract_bracket_title(row.posts[0])
            if t:
                used_titles.append(t)
    for t in (extra_avoid_titles or []):
        if t and t.strip():
            used_titles.append(t.strip())

    rows_values: List[List[str]] = []
    step = max(1, int(batch_size))
    for offset in range(0, len(blueprint), step):
        batch = list(blueprint[offset : offset + step])
        generated_map = _generate_batch_with_llm(batch, used_titles, llm_caller=llm_caller, theme=theme)

        missing: List[SlotBlueprint] = []
        accepted: Dict[Tuple[int, str], GeneratedSlotItem] = {}
        for bp in batch:
            item = generated_map.get((bp.day_num, bp.slot))
            if item is None:
                missing.append(bp)
                continue
            body = _sanitize_generated_body(item.main_post)
            title = extract_bracket_title(body)
            if not body or _has_banned_phrase(body) or _body_quality_issue(body) or _is_near_duplicate_title(title, used_titles):
                missing.append(bp)
                continue
            accepted[(bp.day_num, bp.slot)] = item
            used_titles.append(title)

        for _retry in range(3):
            if not missing:
                break
            retry_map: Dict[Tuple[int, str], GeneratedSlotItem] = {}
            for j in range(0, len(missing), 3):
                try:
                    retry_map.update(_generate_batch_with_llm(missing[j : j + 3], used_titles, llm_caller=llm_caller, theme=theme))
                except RuntimeError as e:
                    print(f"[SHEET-REFILL][WARN] 재생성 실패: {e}")
            still: List[SlotBlueprint] = []
            for bp in missing:
                item = retry_map.get((bp.day_num, bp.slot))
                body = _sanitize_generated_body(item.main_post) if item else ""
                title = extract_bracket_title(body)
                if not body or _has_banned_phrase(body) or _body_quality_issue(body) or _is_near_duplicate_title(title, used_titles):
                    still.append(bp)
                    continue
                accepted[(bp.day_num, bp.slot)] = item
                used_titles.append(title)
            missing = still
        if missing:
            bp = missing[0]
            raise RuntimeError(f"Day {bp.day_num} {bp.slot} 슬롯 품질 검증 실패 (재시도 3회)")

        for bp in batch:
            rows_values.append(_build_validated_row(bp, accepted[(bp.day_num, bp.slot)]))
    return rows_values


def generate_30day_sheet_rows(
    existing_rows: Sequence[ScheduledSheetPost],
    days: int = DEFAULT_REFILL_DAYS,
    today_kst: Optional[str] = None,
    min_start_date: Optional[str] = None,
    batch_days: int = BATCH_DAYS,
    llm_caller: Optional[Callable] = None,
    theme: Optional[str] = None,
    christmas_special: bool = False,
    override_start_date: Optional[datetime.date] = None,
    extra_avoid_titles: Optional[Sequence[str]] = None,
) -> Tuple[List[List[str]], int, int]:
    """
    기존 시트와 겹치지 않는 새 N일치(기본 30일 = 90행) 시트 행(16컬럼 A:P)을 생성합니다.
    반환: (rows_values, start_day_num, end_day_num)
    """
    start_day, start_date = compute_next_plan_anchor(
        existing_rows=existing_rows,
        today_kst=today_kst,
        min_start_date=min_start_date,
    )
    if override_start_date is not None:
        start_date = override_start_date
    blueprint = build_30day_blueprint(
        start_day=start_day,
        start_date=start_date,
        days=days,
        theme=theme,
        christmas_special=christmas_special,
    )
    rows_values = generate_rows_from_blueprint(
        blueprint=blueprint,
        existing_rows=existing_rows,
        batch_size=max(1, batch_days) * 3,
        llm_caller=llm_caller,
        theme=theme,
        extra_avoid_titles=extra_avoid_titles,
    )
    end_day = start_day + days - 1
    return rows_values, start_day, end_day


def append_rows_to_sheet(
    rows_values: List[List[str]],
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
) -> int:
    """생성된 행들을 구글 시트 하단에 안전하게 추가(INSERT_ROWS)합니다."""
    if not rows_values:
        return 0
    creds = _load_sheets_credentials()
    if creds is None:
        raise RuntimeError("구글 시트 쓰기 인증(GOOGLE_SERVICE_ACCOUNT_JSON / OAuth)이 없어 새 30일 계획을 저장할 수 없습니다.")

    sid = (sheet_id or os.getenv("THREADS_SHEET_ID") or DEFAULT_THREADS_SHEET_ID).strip()
    tab = (tab_name or os.getenv("THREADS_SHEET_TAB") or DEFAULT_THREADS_SHEET_TAB).strip()

    from googleapiclient.discovery import build
    svc = build("sheets", "v4", credentials=creds, cache_discovery=False)
    svc.spreadsheets().values().append(
        spreadsheetId=sid,
        range=f"'{tab}'!A:P",
        valueInputOption="RAW",
        insertDataOption="INSERT_ROWS",
        body={"values": rows_values},
    ).execute()
    return len(rows_values)


def replenish_sheet_if_exhausted(
    recent_published_texts: Optional[List[str]] = None,
    days: int = DEFAULT_REFILL_DAYS,
    threshold: int = 0,
    force: bool = False,
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
    today_kst: Optional[str] = None,
    min_start_date: Optional[str] = None,
    slot_to_check: Optional[str] = None,
    llm_caller: Optional[Callable] = None,
    theme: Optional[str] = None,
) -> Dict[str, object]:
    """
    시트의 대기 글이 모두 소진(pending <= threshold)되었을 때(또는 force=True일 때)
    새 30일치(90행) 계획을 자동 생성해 구글 시트에 추가합니다.
    """
    existing_rows = load_sheet_rows(sheet_id=sheet_id, tab_name=tab_name)
    pending_total = count_pending_posts(existing_rows, recent_published_texts=recent_published_texts)
    pending_slot = (
        count_pending_posts(existing_rows, recent_published_texts=recent_published_texts, slot=slot_to_check)
        if slot_to_check
        else pending_total
    )

    needs_refill = force or (pending_total <= threshold) or (slot_to_check is not None and pending_slot <= 0)
    if not needs_refill:
        return {
            "refilled": False,
            "pending_total": pending_total,
            "pending_slot": pending_slot,
            "added_rows": 0,
        }

    print(
        f"[SHEET-REFILL] 📋 시트 대기 글 소진 감지 (전체 대기 {pending_total}건"
        + (f", {slot_to_check} 슬롯 {pending_slot}건" if slot_to_check else "")
        + f") → 새 {days}일치({days * 3}행) 자동 작성 시작..."
    )

    rows_values, start_day, end_day = generate_30day_sheet_rows(
        existing_rows=existing_rows,
        days=days,
        today_kst=today_kst,
        min_start_date=min_start_date,
        llm_caller=llm_caller,
        theme=theme,
    )

    if not force:
        latest_rows = load_sheet_rows(sheet_id=sheet_id, tab_name=tab_name)
        latest_pending = count_pending_posts(latest_rows, recent_published_texts=recent_published_texts)
        latest_slot = (
            count_pending_posts(latest_rows, recent_published_texts=recent_published_texts, slot=slot_to_check)
            if slot_to_check
            else latest_pending
        )
        if latest_pending > threshold and (slot_to_check is None or latest_slot > 0):
            print(f"[SHEET-REFILL] ℹ️ 다른 실행에서 이미 보충됨 (현재 대기 {latest_pending}건). 중복 추가를 건너뜁니다.")
            return {
                "refilled": False,
                "pending_total": latest_pending,
                "pending_slot": latest_slot,
                "added_rows": 0,
            }

    added = append_rows_to_sheet(rows_values, sheet_id=sheet_id, tab_name=tab_name)
    start_date_str = rows_values[0][1] if rows_values else ""
    end_date_str = rows_values[-1][1] if rows_values else ""
    print(f"[SHEET-REFILL] ✅ 새 30일 계획 추가 완료: Day {start_day}~Day {end_day} ({start_date_str} ~ {end_date_str}, {added}행)")

    return {
        "refilled": True,
        "added_rows": added,
        "start_day": start_day,
        "end_day": end_day,
        "start_date": start_date_str,
        "end_date": end_date_str,
        "pending_total": pending_total,
    }


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Threads 30일 구글 시트 자동 보충 CLI")
    parser.add_argument("--days", type=int, default=DEFAULT_REFILL_DAYS, help="생성할 일수 (기본 30일 = 90행)")
    parser.add_argument("--force", action="store_true", help="남은 대기 글이 있어도 강제로 새 계획을 시트 하단에 추가")
    parser.add_argument("--sheet-id", type=str, default="", help="구글 시트 ID 덮어쓰기 (선택)")
    parser.add_argument("--theme", type=str, default=None, help="시즌 테마 (jeongmi = 2027 정미년 신년 시리즈). 미지정 시 THREADS_REFILL_THEME")
    parser.add_argument("--dry-run", action="store_true", help="시트에 쓰지 않고 생성 결과만 CSV로 저장")
    parser.add_argument("--out", type=str, default="threads_refill_preview.csv", help="--dry-run 결과 CSV 경로")
    args = parser.parse_args()

    if args.dry_run:
        import csv
        existing = load_sheet_rows(sheet_id=args.sheet_id or None)
        rows, s_day, e_day = generate_30day_sheet_rows(existing_rows=existing, days=args.days, theme=args.theme)
        with open(args.out, "w", encoding="utf-8-sig", newline="") as f:
            w = csv.writer(f)
            w.writerow(["Day", "예정일", "슬롯", "카테고리", "태그", "상태", "본문", "답글1", "답글2", "CTA", "CTA종류",
                        "발행시각", "링크", "이미지URL", "이미지위치"])
            w.writerows(rows)
        print(f"[SHEET-REFILL] dry-run: Day {s_day}~{e_day} {len(rows)}행 → {args.out}")
    else:
        res = replenish_sheet_if_exhausted(
            days=args.days,
            force=args.force,
            sheet_id=args.sheet_id or None,
            theme=args.theme,
        )
        print(res)
