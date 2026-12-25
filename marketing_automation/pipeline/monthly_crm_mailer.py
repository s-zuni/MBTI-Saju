"""
월운·입춘 개인화 이메일 CRM 자동 발송기 (비용 0원: Resend 무료 티어 월 3,000통 + GitHub Actions 크론).
- Supabase `fortune_alert_subscriptions` 활성 구독자 중 이번 달(last_sent_ym != YYYY-MM) 미발송 대상 조회
- 외부 유료 API 없이 결정론적 60갑자 일간 계산 + `saju_knowledge.STEMS`로 깔끔한 HTML 뉴스레터 렌더링
- UTM 링크(utm_source=crm_email&utm_medium=email)로 무료 오늘의 운세 / 3,900원 올인원 패스 / 29,000원 3년 리포트 연결

사용법:
    python -m pipeline.monthly_crm_mailer --dry-run
    python -m pipeline.monthly_crm_mailer --ym 2027-02
"""
from __future__ import annotations

import argparse
import datetime
import html
import os
import sys
from pathlib import Path
from typing import Any, Dict, List

import requests
from dotenv import load_dotenv

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

load_dotenv()

from pipeline.saju_knowledge import STEMS  # noqa: E402

STEM_KEYS = ["갑목", "을목", "병화", "정화", "무토", "기토", "경금", "신금", "임수", "계수"]
BRANCH_KO = ["자", "축", "인", "묘", "진", "사", "오", "미", "신", "유", "술", "해"]
RESEND_URL = "https://api.resend.com/emails"

# 검증된 기준일: 1900-01-01 = 갑술일(60갑자 인덱스 10)
EPOCH_DATE = datetime.date(1900, 1, 1)
EPOCH_GAPJA_IDX = 10

MONTH_THEMES = {
    1: "겨울의 기운을 정돈하고 새해 방향을 설계하는 달",
    2: "입춘과 함께 2027년 정미년 새 흐름이 본격 시작되는 달",
    3: "초봄의 추진력이 붙어 새로운 시도와 인맥이 열리기 좋은 달",
    4: "벌여 둔 일을 현실적인 계획과 수익 구조로 다듬는 달",
    5: "표현력과 활동 반경이 커지는 만큼 체력 배분이 중요한 달",
    6: "상반기를 점검하고 관계·계약의 기준을 다시 세우는 달",
    7: "열기가 강한 시기로 감정적 결정과 충동 지출을 조심할 달",
    8: "하반기 전환점을 앞두고 실속과 기반을 챙기기 좋은 달",
    9: "결단과 정리가 힘을 얻어 불필요한 소모를 줄이기 좋은 달",
    10: "그동안 쌓은 노력이 평가와 결과로 이어지기 쉬운 달",
    11: "속도를 조금 늦추고 다음 해를 위한 준비를 시작하는 달",
    12: "한 해를 차분히 회고하며 에너지를 회복하고 비우는 달",
}


def compute_day_stem_key(birth_date_str: str) -> str:
    """생년월일(YYYY-MM-DD) 기준 일간(천간 한글명)을 결정론적으로 산출."""
    y, m, d = map(int, birth_date_str.strip().split("-"))
    target = datetime.date(y, m, d)
    delta_days = (target - EPOCH_DATE).days
    idx = (EPOCH_GAPJA_IDX + delta_days) % 60
    stem_idx = idx % 10
    return STEM_KEYS[stem_idx]


def build_newsletter_html(sub: Dict[str, Any], ym: str) -> tuple[str, str]:
    year, month = map(int, ym.split("-"))
    stem_key = compute_day_stem_key(sub["birth_date"])
    info = STEMS[stem_key]
    month_theme = MONTH_THEMES.get(month, "흐름을 차분히 점검하기 좋은 달")

    subject = f"[MBTIJU] {year}년 {month}월 {stem_key}({info['hanja']}) 일간 맞춤 월운 도착"
    campaign = f"crm_{ym.replace('-', '')}"
    today_url = f"https://www.mbtiju.com/myluck?type=today&utm_source=crm_email&utm_medium=email&utm_campaign={campaign}"
    bundle_url = f"https://www.mbtiju.com/pricing?utm_source=crm_email&utm_medium=email&utm_campaign={campaign}"
    report_url = f"https://www.mbtiju.com/premium?utm_source=crm_email&utm_medium=email&utm_campaign={campaign}"
    wiki_stem_map = {
        "갑목": "gapmok", "을목": "eulmok", "병화": "byeonghwa", "정화": "jeonghwa", "무토": "muto",
        "기토": "gito", "경금": "gyeonggeum", "신금": "singeum", "임수": "imsu", "계수": "gyesu",
    }
    wiki_url = f"https://www.mbtiju.com/wiki/2027-{wiki_stem_map[stem_key]}?utm_source=crm_email&utm_medium=email&utm_campaign={campaign}"

    html_body = f"""<!doctype html>
<html lang="ko">
<body style="margin:0;padding:0;background:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#0F172A;">
  <div style="max-width:560px;margin:0 auto;padding:32px 16px;">
    <div style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:20px;padding:32px 26px;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#6D28D9;">MBTIJU 월운 안내 · {year}년 {month}월</p>
      <h1 style="margin:0 0 14px;font-size:22px;line-height:1.4;color:#0F172A;">
        {html.escape(stem_key)}({info['hanja']}) 일간의<br/>{month}월 흐름 요약
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#475569;">
        이번 달은 <strong>{html.escape(month_theme)}</strong>입니다. {html.escape(stem_key)}의 기질인 ‘{html.escape(info['core'])}’을 중심으로 한 달의 리듬을 가볍게 점검해 보세요.
      </p>

      <div style="background:#FAF7F0;border:1px solid #E6DFD1;border-radius:14px;padding:18px;margin-bottom:20px;">
        <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#0F172A;">이달의 실천 기준</p>
        <p style="margin:0 0 6px;font-size:13px;line-height:1.65;color:#334155;">• 강점 살리기: {html.escape(info['strength'])}</p>
        <p style="margin:0 0 6px;font-size:13px;line-height:1.65;color:#334155;">• 조심할 패턴: {html.escape(info['weak'])}</p>
        <p style="margin:0;font-size:13px;line-height:1.65;color:#0F172A;"><strong>• 한 줄 팁:</strong> {html.escape(info['tip'])}</p>
      </div>

      <a href="{today_url}" style="display:block;text-align:center;background:#0F172A;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:14px 18px;border-radius:12px;margin-bottom:10px;">
        오늘의 운세 무료로 바로 확인하기
      </a>
      <a href="{wiki_url}" style="display:block;text-align:center;background:#F8FAFC;color:#0F172A;border:1px solid #CBD5E1;text-decoration:none;font-size:13px;font-weight:700;padding:12px 18px;border-radius:12px;margin-bottom:22px;">
        2027 정미년 {html.escape(stem_key)} 연간 흐름 보기
      </a>

      <div style="border-top:1px solid #E2E8F0;padding-top:18px;font-size:13px;line-height:1.65;color:#475569;">
        <p style="margin:0 0 6px;font-weight:700;color:#0F172A;">더 깊은 흐름이 궁금하다면</p>
        <p style="margin:0 0 4px;">• <a href="{bundle_url}" style="color:#6D28D9;font-weight:700;text-decoration:none;">2027 신년 사주 5회 올인원 패스 (3,900원)</a> — 재물·연애·이직·궁합 중 5회 자유 이용</p>
        <p style="margin:0;">• <a href="{report_url}" style="color:#6D28D9;font-weight:700;text-decoration:none;">3년 심층 사주 리포트 (29,000원)</a> — 향후 36개월 월별 지도 · A4 20장 PDF</p>
      </div>
    </div>

    <p style="margin:16px 0 0;text-align:center;font-size:11px;line-height:1.6;color:#94A3B8;">
      본 메일은 MBTIJU 월운 무료 알림을 신청하신 분께 매월 1일 발송됩니다.<br/>
      수신거부 문의: www.mbtiju.com/support · 참고용 운세 콘텐츠입니다.
    </p>
  </div>
</body>
</html>"""
    return subject, html_body


def main() -> None:
    parser = argparse.ArgumentParser(description="MBTIJU 월운 이메일 CRM 자동 발송기")
    parser.add_argument("--ym", type=str, default="", help="발송 기준 연월 (예: 2027-01, 기본 KST 현재 연월)")
    parser.add_argument("--dry-run", action="store_true", help="실제 메일 발송 및 DB 갱신 없이 대상과 HTML만 점검")
    parser.add_argument("--limit", type=int, default=90, help="Resend 무료 일일 한도(100통) 대비 1회 최대 발송 수")
    args = parser.parse_args()

    now_kst = datetime.datetime.utcnow() + datetime.timedelta(hours=9)
    ym = args.ym.strip() or now_kst.strftime("%Y-%m")

    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    resend_key = os.getenv("RESEND_API_KEY", "").strip()
    from_email = os.getenv("CRM_FROM_EMAIL", "MBTIJU <onboarding@resend.dev>").strip()

    if not supabase_url or not service_key:
        print("[CRM][SKIP] SUPABASE_URL 또는 SUPABASE_SERVICE_ROLE_KEY가 없습니다.")
        return

    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
    }
    resp = requests.get(
        f"{supabase_url}/rest/v1/fortune_alert_subscriptions",
        params={"select": "*", "is_active": "eq.true", "limit": str(args.limit)},
        headers=headers,
        timeout=15,
    )
    if not resp.ok:
        print(f"[CRM][ERROR] 구독자 조회 실패 ({resp.status_code}): {resp.text}")
        sys.exit(1)

    all_subs: List[Dict[str, Any]] = resp.json()
    targets = [s for s in all_subs if s.get("last_sent_ym") != ym]
    print(f"[CRM] {ym} 기준 활성 구독자 {len(all_subs)}건 / 미발송 대상 {len(targets)}건")

    if args.dry_run:
        for s in targets[:3]:
            subj, _ = build_newsletter_html(s, ym)
            print(f"  [DRY-RUN] {s.get('email')} -> {subj}")
        return

    if not resend_key:
        print("[CRM][SKIP] RESEND_API_KEY 미설정으로 실제 발송을 건너뜁니다.")
        return

    sent = 0
    for s in targets:
        subject, html_body = build_newsletter_html(s, ym)
        try:
            mail_res = requests.post(
                RESEND_URL,
                headers={"Authorization": f"Bearer {resend_key}", "Content-Type": "application/json"},
                json={"from": from_email, "to": [s["email"]], "subject": subject, "html": html_body},
                timeout=15,
            )
            if not mail_res.ok:
                print(f"[CRM][WARN] 발송 실패 {s['email']}: {mail_res.status_code} {mail_res.text}")
                continue
            requests.patch(
                f"{supabase_url}/rest/v1/fortune_alert_subscriptions",
                params={"id": f"eq.{s['id']}"},
                headers=headers,
                json={"last_sent_ym": ym},
                timeout=10,
            )
            sent += 1
        except Exception as exc:
            print(f"[CRM][WARN] 발송 예외 {s['email']}: {exc}")

    print(f"[CRM] {ym} 발송 완료: {sent}/{len(targets)}건")


if __name__ == "__main__":
    main()
