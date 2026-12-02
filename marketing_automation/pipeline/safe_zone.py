"""
릴스/숏츠 UI 안전영역(Safe Zone) 상수와 레이아웃 점검.

TikTok·Instagram Reels·YouTube Shorts는 화면 가장자리에 계정명, 캡션, 음악, 좋아요 레일을 겹쳐 그린다.
핵심 텍스트가 그 영역에 있으면 가려진다. 아래 값은 두 소스(marketingskills short-form-video-specs,
ig-reel 스킬)의 최악값을 합친 1080x1920 기준 교차 플랫폼 값이다(앱 업데이트로 달라질 수 있어 가끔 재확인).

이 모듈은 '점검'만 한다. 레이아웃을 자동으로 옮기지 않는다
(레이아웃 변경은 compose_reels_frame() 하나만 수정 - marketing_automation/CLAUDE.md).
"""
from typing import List

CANVAS_W = 1080
CANVAS_H = 1920

SAFE_TOP = 230       # 위 계정 행, 탭
SAFE_BOTTOM_Y = 1420  # 이 아래 500px는 캡션/음악/CTA 스택이 덮는다
SAFE_LEFT = 180
SAFE_RIGHT = 230     # 우측 액션 레일(좋아요/댓글/공유)
SAFE_WIDTH = CANVAS_W - SAFE_LEFT - SAFE_RIGHT  # 670


def audit_subtitle_layout(subtitle_top_y: int, font_size: int, max_lines: int,
                          max_width: int) -> List[str]:
    """자막 박스가 안전영역 밖이면 경고 문자열 목록을 반환한다(문제 없으면 빈 리스트)."""
    warnings: List[str] = []
    bottom = subtitle_top_y + int(max_lines * font_size * 1.2)
    if bottom > SAFE_BOTTOM_Y:
        warnings.append(
            f"자막 박스(y={subtitle_top_y}~{bottom})가 하단 UI 영역(y>{SAFE_BOTTOM_Y})과 겹칩니다. "
            "앱 캡션/음악 스택에 가려질 수 있습니다."
        )
    if max_width > SAFE_WIDTH:
        warnings.append(
            f"자막 최대 폭 {max_width}px가 안전 폭 {SAFE_WIDTH}px를 넘습니다(우측 레일 침범 가능)."
        )
    return warnings
