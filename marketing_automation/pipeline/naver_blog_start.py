"""구글 시트(30일 무중복 계획) 기반 네이버 블로그 일일 자동 실행기.

하루 2편 (1편 '즉시' + 1편 '예약' 19:30 KST)을 순서대로 생성·그림 제작·임시저장하고,
시트 상태와 로그를 업데이트한 뒤 텔레그램으로 알린다. (최종 '발행' 버튼은 사람이 확인 후 클릭)

사용법:
    python -m pipeline.naver_blog_start                 # 오늘(또는 가장 빠른 대기 날짜) 2편(즉시+예약) 실행
    python -m pipeline.naver_blog_start --slot 즉시      # 즉시 슬롯 1편만
    python -m pipeline.naver_blog_start --slot 예약      # 예약 슬롯 1편만
    python -m pipeline.naver_blog_start --list          # 남은 시트 계획 보기
    python -m pipeline.naver_blog_start --generate-only # 원고+그림 생성·Drive 업로드만 (에디터 입력 생략)
    python -m pipeline.naver_blog_start --keep-open     # 마지막 글 입력 후 브라우저 창 유지
"""
from __future__ import annotations

import argparse
import html
import sys
from pathlib import Path
from typing import Dict, List

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv()

from pipeline.naver_blog_runner import (  # noqa: E402
    build_one,
    drive_log_pull,
    drive_log_push,
    load_log,
    merge_logs,
    save_log,
    upload,
)
from pipeline.naver_blog_sheet import (  # noqa: E402
    BlogPlanRow,
    get_kst_ts_str,
    load_blog_plan,
    pick_batch_rows,
    update_blog_row,
)


def _notify_summary(items: List[Dict], folder_link: str | None) -> None:
    try:
        from pipeline.threads_runner import tg_notify

        lines = ["📝 <b>[네이버 블로그 오늘 2편 준비 완료]</b>", ""]
        for it in items:
            row: BlogPlanRow = it["row"]
            badge = f"⏰ 예약 {row.schedule_at_label}" if row.is_reserved else "⚡ 즉시"
            status = it["status"]
            title = html.escape(it.get("title") or row.keyword)
            extra = f"\n   ⚠️ {html.escape(it['note'])}" if it.get("note") else ""
            lines.append(f"• [{badge}] <b>{title}</b>\n   {row.episode_id} · {status}{extra}")
        if folder_link:
            lines += ["", f"📂 Drive: {folder_link}"]
        lines += ["", "블로그 '임시저장 글'에서 그림·문장 확인 후 발행(예약 글은 표시된 시각 선택)하세요."]
        tg_notify("\n".join(lines))
    except Exception as e:  # noqa: BLE001
        print(f"[WARN] 텔레그램 알림 실패: {e}")


def run_blog_batch(
    target_date: str = "",
    slot: str = "",
    episode_id: str = "",
    generate_only: bool = False,
    no_upload: bool = False,
    no_notify: bool = False,
    no_images: bool = False,
    keep_open: bool = False,
    open_publish_drawer: bool = False,
    offline: bool = False,
    headless: bool = False,
) -> List[Dict]:
    rows = load_blog_plan(offline=offline)
    log = load_log()
    if not no_upload and not offline:
        log = merge_logs(log, drive_log_pull())
    used = {str(e.get("keyword") or "").strip() for e in log if e.get("keyword")}

    batch = pick_batch_rows(
        rows,
        target_date=target_date or None,
        slot=slot or None,
        used_keywords=used,
        episode_id=episode_id or None,
    )
    if not batch:
        print("실행할 대기 주제가 없습니다. (시트 상태 또는 중복 로그 확인)")
        return []

    print(f"📋 오늘 실행 대상 ({len(batch)}편):")
    for r in batch:
        print(f"  - {r.episode_id} | {r.scheduled_date} ({r.weekday}) | {r.publish_type} {r.schedule_at_label} | {r.keyword}")

    summary: List[Dict] = []
    built_results = []
    for idx, row in enumerate(batch):
        is_last = idx == len(batch) - 1
        note_parts: List[str] = []
        try:
            res = build_one(row.to_kw_dict(), day=row.scheduled_date or "today", generate_images=not no_images)
            built_results.append(res)
            if res.get("warnings"):
                note_parts.append("경고: " + ", ".join(res["warnings"])[:80])
            if res.get("image_engines"):
                note_parts.append("그림: " + ", ".join(res["image_engines"])[:80])

            status = "임시저장완료" if not row.is_reserved else "예약대기"
            if generate_only:
                status = "생성완료"
            else:
                from pipeline.naver_blog_draft_poster import post_draft

                ok = post_draft(
                    Path(res["dir"]),
                    headless=headless,
                    keep_open=(keep_open and is_last),
                    publish_type=row.publish_type,
                    schedule_at=row.schedule_at_label if row.is_reserved else "",
                    open_publish_drawer=(open_publish_drawer and row.is_reserved),
                )
                if not ok:
                    status = "오류"
                    note_parts.append("에디터 임시저장 실패(로그/스크린샷 확인)")
                elif row.is_reserved:
                    status = "예약설정완료" if open_publish_drawer else "임시저장완료"
                    note_parts.append(f"예약 목표: {row.schedule_at_label} KST")

            note = " | ".join(note_parts)
            update_blog_row(
                row,
                status=status,
                generated_title=res["title"],
                local_dir=str(res["dir"]),
                note=note,
                processed_at=get_kst_ts_str(),
                offline=offline,
            )
            if status != "오류":
                log.append({
                    "keyword": row.keyword,
                    "title": res["title"],
                    "date": row.scheduled_date,
                    "service": res["service"],
                    "episode_id": row.episode_id,
                    "publish_type": row.publish_type,
                })
            summary.append({"row": row, "title": res["title"], "status": status, "dir": str(res["dir"]), "note": note})
        except Exception as e:  # noqa: BLE001
            err = f"{type(e).__name__}: {e}"
            print(f"  ❌ {row.episode_id} ({row.keyword}) 실패: {err}")
            update_blog_row(row, status="오류", note=err[:200], offline=offline)
            summary.append({"row": row, "title": "", "status": "오류", "dir": "", "note": err[:160]})

    folder_link = None
    if built_results and not no_upload and not offline:
        try:
            folder_link = upload(built_results)
        except Exception as e:  # noqa: BLE001
            print(f"[WARN] Drive 업로드 실패: {e}")

    save_log(log)
    if not no_upload and not offline:
        drive_log_push(log)
    if not no_notify and summary:
        _notify_summary(summary, folder_link)
    return summary


def main() -> None:
    ap = argparse.ArgumentParser(description="시트 기반 네이버 블로그 30일 자동화 실행기 (즉시 1 + 예약 1)")
    ap.add_argument("--date", default="", help="특정 예정일 YYYY-MM-DD")
    ap.add_argument("--slot", default="", choices=["", "즉시", "예약"], help="특정 슬롯만 실행")
    ap.add_argument("--id", default="", help="특정 번호만 실행 (예: BL-01)")
    ap.add_argument("--list", action="store_true", help="시트의 대기 목록 보기")
    ap.add_argument("--generate-only", action="store_true", help="원고+그림만 생성 (에디터 입력 생략)")
    ap.add_argument("--no-images", action="store_true", help="그림 생성 생략")
    ap.add_argument("--no-upload", action="store_true", help="Drive 업로드 생략")
    ap.add_argument("--no-notify", action="store_true", help="텔레그램 알림 생략")
    ap.add_argument("--keep-open", action="store_true", help="마지막 글 임시저장 후 브라우저 창 유지")
    ap.add_argument("--open-publish-drawer", action="store_true", help="예약 글은 발행 패널을 열어 태그/시각 세팅(최종 발행 X)")
    ap.add_argument("--headless", action="store_true", help="브라우저 헤드리스 모드")
    ap.add_argument("--offline", action="store_true", help="로컬 CSV 사본 사용(테스트용)")
    args = ap.parse_args()

    if args.list:
        rows = load_blog_plan(offline=args.offline)
        for r in rows:
            if r.status in ("대기", "", "오류"):
                print(f"{r.episode_id:<6} {r.scheduled_date} ({r.weekday}) [{r.publish_type} {r.schedule_time:<5}] {r.keyword:<24} ({r.status})")
        return

    res = run_blog_batch(
        target_date=args.date,
        slot=args.slot,
        episode_id=args.id,
        generate_only=args.generate_only,
        no_upload=args.no_upload,
        no_notify=args.no_notify,
        no_images=args.no_images,
        keep_open=args.keep_open,
        open_publish_drawer=args.open_publish_drawer,
        offline=args.offline,
        headless=args.headless,
    )
    if not res:
        sys.exit(1)
    print(f"\n완료: {len(res)}편 처리됨")


if __name__ == "__main__":
    main()
