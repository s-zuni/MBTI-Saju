"""mbtiju.com GA4 지표 리포트 (Data API v1beta, 읽기 전용).

필요:
  - GA4_PROPERTY_ID: GA4 '속성 ID'(숫자, 관리 > 속성 설정). 측정 ID(G-...)가 아님.
  - 서비스 계정: GOOGLE_SERVICE_ACCOUNT_JSON(내용) 또는 GA4_SA_FILE / GOOGLE_SHEETS_SA_FILE(경로).
    이 계정 이메일을 GA4 관리 > 속성 액세스 관리에 '뷰어'로 추가해야 한다(실행 시 이메일을 출력).

사용:
  python -m pipeline.ga4_report                  # 최근 7일 vs 직전 7일, 콘솔
  python -m pipeline.ga4_report --days 14 --telegram
  python -m pipeline.ga4_report --whoami         # 인증 주체(서비스 계정 이메일)만 출력
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import requests

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

SCOPES = ["https://www.googleapis.com/auth/analytics.readonly"]

# 사이트 퍼널 순서 (docs/GTM_GA4_ANALYTICS_DESIGN.md §3)
FUNNEL_EVENTS = [
    ("landing_view", "랜딩 조회"),
    ("free_preview_calculate", "무료 만세력 계산"),
    ("first_result_view", "무료 결과 조회"),
    ("free_preview_more_analysis_pay_click", "분석 더보기(결제창)"),
    ("begin_checkout", "결제 시작"),
    ("purchase", "결제 완료"),
]
LEAD_EVENTS = [
    ("generate_lead", "리드(카톡상담·점수표)"),
    ("kakao_consult_click", "카톡 상담 클릭"),
    ("funnel_bottom_report_click", "3년 리포트 클릭"),
    ("saju_mate_landing_view", "사주 메이트 랜딩"),
]


def _service_account_info() -> Optional[Dict[str, Any]]:
    raw = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON", "").strip()
    if not raw:
        for env in ("GA4_SA_FILE", "GOOGLE_SHEETS_SA_FILE"):
            path = os.getenv(env, "").strip()
            if path and os.path.isfile(path):
                raw = Path(path).read_text(encoding="utf-8")
                break
    if not raw:
        return None
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return None


def _client():
    from google.oauth2.service_account import Credentials
    from googleapiclient.discovery import build

    info = _service_account_info()
    if not info:
        raise RuntimeError("서비스 계정 키가 없습니다 (GOOGLE_SERVICE_ACCOUNT_JSON 또는 GA4_SA_FILE).")
    creds = Credentials.from_service_account_info(info, scopes=SCOPES)
    return build("analyticsdata", "v1beta", credentials=creds, cache_discovery=False), info.get("client_email", "?")


def _run(svc, prop: str, body: Dict[str, Any]) -> List[Dict[str, Any]]:
    res = svc.properties().runReport(property=f"properties/{prop}", body=body).execute()
    dims = [d["name"] for d in res.get("dimensionHeaders", [])]
    mets = [m["name"] for m in res.get("metricHeaders", [])]
    rows = []
    for r in res.get("rows", []):
        row = {d: v["value"] for d, v in zip(dims, r.get("dimensionValues", []))}
        for m, v in zip(mets, r.get("metricValues", [])):
            try:
                row[m] = float(v["value"])
            except (TypeError, ValueError):
                row[m] = 0.0
        rows.append(row)
    return rows


def _ranges(days: int) -> List[Dict[str, str]]:
    return [
        {"startDate": f"{days}daysAgo", "endDate": "today", "name": "cur"},
        {"startDate": f"{days * 2}daysAgo", "endDate": f"{days + 1}daysAgo", "name": "prev"},
    ]


def _split(rows: List[Dict[str, Any]], key_dims: Tuple[str, ...]) -> Dict[Tuple[str, ...], Dict[str, Dict[str, float]]]:
    """dateRange 차원별로 나눈다 -> {key: {'cur': {...}, 'prev': {...}}}"""
    out: Dict[Tuple[str, ...], Dict[str, Dict[str, float]]] = {}
    for r in rows:
        k = tuple(r.get(d, "") for d in key_dims)
        out.setdefault(k, {})[r.get("dateRange", "cur")] = r
    return out


def _delta(cur: float, prev: float) -> str:
    if prev <= 0:
        return "신규" if cur > 0 else "-"
    return f"{(cur - prev) / prev * 100:+.0f}%"


def collect(prop: str, days: int = 7) -> Dict[str, Any]:
    svc, who = _client()
    rng = _ranges(days)
    totals = _run(svc, prop, {
        "dateRanges": rng,
        "metrics": [{"name": n} for n in ("activeUsers", "sessions", "engagementRate", "keyEvents", "purchaseRevenue")],
    })
    by_source = _run(svc, prop, {
        "dateRanges": rng,
        "dimensions": [{"name": "sessionSource"}, {"name": "sessionMedium"}],
        "metrics": [{"name": "sessions"}, {"name": "engagementRate"}, {"name": "keyEvents"}],
        "orderBys": [{"metric": {"metricName": "sessions"}, "desc": True}],
        "limit": 40,
    })
    threads = _run(svc, prop, {
        "dateRanges": rng[:1],
        "dimensions": [{"name": "sessionCampaignName"}, {"name": "landingPage"}],
        "metrics": [{"name": "sessions"}, {"name": "keyEvents"}],
        "dimensionFilter": {"filter": {"fieldName": "sessionSource", "stringFilter": {"matchType": "CONTAINS", "value": "threads"}}},
        "orderBys": [{"metric": {"metricName": "sessions"}, "desc": True}],
        "limit": 15,
    })
    names = [e for e, _ in FUNNEL_EVENTS + LEAD_EVENTS]
    events = _run(svc, prop, {
        "dateRanges": rng,
        "dimensions": [{"name": "eventName"}],
        "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
        "dimensionFilter": {"filter": {"fieldName": "eventName", "inListFilter": {"values": names}}},
    })
    pages = _run(svc, prop, {
        "dateRanges": rng[:1],
        "dimensions": [{"name": "landingPage"}],
        "metrics": [{"name": "sessions"}, {"name": "engagementRate"}, {"name": "keyEvents"}],
        "orderBys": [{"metric": {"metricName": "sessions"}, "desc": True}],
        "limit": 10,
    })
    return {"who": who, "days": days, "totals": totals, "by_source": by_source, "threads": threads,
            "events": events, "pages": pages}


def summarize(d: Dict[str, Any]) -> str:
    days = d["days"]
    lines: List[str] = [f"mbtiju.com GA4 · 최근 {days}일 (직전 {days}일 대비)"]
    t = {r.get("dateRange", "cur"): r for r in d["totals"]}
    cur, prev = t.get("cur", {}), t.get("prev", {})
    for m, label, fmt in (("activeUsers", "활성 사용자", "{:,.0f}"), ("sessions", "세션", "{:,.0f}"),
                          ("engagementRate", "참여율", "{:.0%}"), ("keyEvents", "주요 이벤트", "{:,.0f}"),
                          ("purchaseRevenue", "매출(원)", "{:,.0f}")):
        lines.append(f"- {label}: {fmt.format(cur.get(m, 0))} ({_delta(cur.get(m, 0), prev.get(m, 0))})")

    lines.append("\n[유입 채널 TOP 8] 세션 / 참여율 / 주요이벤트")
    src = _split(d["by_source"], ("sessionSource", "sessionMedium"))
    ranked = sorted(src.items(), key=lambda kv: -kv[1].get("cur", {}).get("sessions", 0))[:8]
    for (s, m), v in ranked:
        c, p = v.get("cur", {}), v.get("prev", {})
        lines.append(f"- {s}/{m}: {c.get('sessions', 0):,.0f} ({_delta(c.get('sessions', 0), p.get('sessions', 0))}) · "
                     f"{c.get('engagementRate', 0):.0%} · {c.get('keyEvents', 0):,.0f}")

    lines.append("\n[Threads 유입: 캠페인 / 랜딩] 세션 / 주요이벤트")
    if not d["threads"]:
        lines.append("- (없음)")
    for r in d["threads"][:8]:
        lines.append(f"- {r.get('sessionCampaignName') or '(no campaign)'} {r.get('landingPage', '')}: "
                     f"{r.get('sessions', 0):,.0f} / {r.get('keyEvents', 0):,.0f}")

    ev = _split(d["events"], ("eventName",))
    lines.append("\n[퍼널] 사용자 수 (직전 대비) · 이전 단계 대비 전환")
    prev_users = None
    for name, label in FUNNEL_EVENTS:
        c = ev.get((name,), {}).get("cur", {}).get("totalUsers", 0)
        p = ev.get((name,), {}).get("prev", {}).get("totalUsers", 0)
        conv = f" · {c / prev_users:.0%}" if prev_users else ""
        lines.append(f"- {label}: {c:,.0f} ({_delta(c, p)}){conv}")
        prev_users = c or None
    lines.append("\n[리드·기타]")
    for name, label in LEAD_EVENTS:
        c = ev.get((name,), {}).get("cur", {}).get("eventCount", 0)
        p = ev.get((name,), {}).get("prev", {}).get("eventCount", 0)
        lines.append(f"- {label}: {c:,.0f}회 ({_delta(c, p)})")

    lines.append("\n[랜딩 페이지 TOP 10] 세션 / 참여율 / 주요이벤트")
    for r in d["pages"]:
        lines.append(f"- {r.get('landingPage', '')}: {r.get('sessions', 0):,.0f} · {r.get('engagementRate', 0):.0%} · "
                     f"{r.get('keyEvents', 0):,.0f}")
    return "\n".join(lines)


def send_telegram(text: str) -> None:
    tok, chat = os.getenv("TELEGRAM_BOT_TOKEN", "").strip(), os.getenv("TELEGRAM_CHAT_ID", "").strip()
    if not tok or not chat:
        print("[GA4] 텔레그램 설정 없음 - 전송 생략")
        return
    requests.post(f"https://api.telegram.org/bot{tok}/sendMessage",
                  json={"chat_id": chat, "text": f"[GA4 주간 리포트]\n\n{text}"[:4000]}, timeout=15)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--telegram", action="store_true")
    ap.add_argument("--json", help="원자료 JSON 저장 경로")
    ap.add_argument("--whoami", action="store_true")
    args = ap.parse_args()

    try:
        from dotenv import load_dotenv

        load_dotenv(PROJECT_ROOT / ".env")
    except Exception:  # noqa: BLE001
        pass

    info = _service_account_info() or {}
    who = info.get("client_email", "(서비스 계정 키 없음)")
    print(f"[GA4] 인증 주체(GA4 속성에 '뷰어'로 추가할 이메일): {who}")
    if args.whoami:
        return 0
    prop = os.getenv("GA4_PROPERTY_ID", "").strip()
    if not prop.isdigit():
        print("[GA4] GA4_PROPERTY_ID(숫자 속성 ID)가 없습니다. GA4 관리 > 속성 설정에서 확인해 설정하세요.")
        return 2
    try:
        data = collect(prop, args.days)
    except Exception as e:  # noqa: BLE001
        msg = str(e)
        hint = ""
        if "SERVICE_DISABLED" in msg or "has not been used" in msg or "is disabled" in msg:
            hint = "\n-> 이 서비스 계정의 GCP 프로젝트에서 'Google Analytics Data API'를 사용 설정하세요."
        elif "403" in msg or "PERMISSION" in msg.upper():
            hint = f"\n-> GA4 관리 > 속성 액세스 관리에 {who} 를 '뷰어'로 추가하세요."
        print(f"[GA4] 조회 실패: {msg[:400]}{hint}")
        if args.telegram:
            send_telegram(f"조회 실패: {msg[:200]}{hint}")
        return 1
    if args.json:
        Path(args.json).write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    text = summarize(data)
    print(text)
    if args.telegram:
        send_telegram(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
