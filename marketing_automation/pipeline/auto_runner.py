"""
Automated Reels & Shorts Pipeline Runner for GitHub Actions / Scheduled Cron.
1. Automatically plans today's viral MBTI x Saju topic (or uses custom topic)
2. Generates script -> TTS -> AI Visuals -> FFmpeg Composition -> Instagram & YouTube Publish
3. Sends real-time progress and completion links directly to Telegram
"""
import os
import sys
import time
import html
import random
import argparse
import requests
from pathlib import Path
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


def tg_notify(text: str):
    """텔레그램 채팅방으로 실시간 알림을 발송합니다."""
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.getenv("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat_id:
        print("[NOTIFY] TELEGRAM_BOT_TOKEN 또는 TELEGRAM_CHAT_ID가 없어 텔레그램 알림을 건너뜁니다.")
        return
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": False,
    }
    try:
        r = requests.post(url, json=payload, timeout=10)
        if not r.ok:
            print(f"[NOTIFY][WARN] 텔레그램 발송 실패: {r.text}")
    except Exception as e:
        print(f"[NOTIFY][WARN] 텔레그램 요청 오류: {e}")


# ── 게시 시각 가드 ─────────────────────────────────────────────
PUBLISH_TARGET_KST = os.getenv("PUBLISH_TARGET_KST", "18:30")  # 인스타 공개 목표 시각
PUBLISH_LEAD_SEC = int(os.getenv("PUBLISH_LEAD_SEC", "90"))  # 업로드/컨테이너 처리 시간 보정
PUBLISH_MAX_WAIT_MIN = int(os.getenv("PUBLISH_MAX_WAIT_MIN", "100"))  # 목표 시각 전 최대 대기 허용
PUBLISH_LATE_GRACE_MIN = int(os.getenv("PUBLISH_LATE_GRACE_MIN", "120"))  # 목표 시각 이후 허용 지연


def _now_and_target():
    import datetime
    try:
        import zoneinfo
        tz = zoneinfo.ZoneInfo("Asia/Seoul")
    except Exception:
        tz = datetime.timezone(datetime.timedelta(hours=9))
    now = datetime.datetime.now(tz)
    try:
        h, m = (int(x) for x in PUBLISH_TARGET_KST.split(":")[:2])
    except Exception:
        h, m = 18, 30
    return now, now.replace(hour=h, minute=m, second=0, microsecond=0)


def _publish_window():
    """('wait', 대기초) | ('go', 0) | ('skip', 목표 대비 초). 새벽 등 허용 구간 밖이면 skip."""
    now, target = _now_and_target()
    delta = (target - now).total_seconds()  # 양수: 목표까지 남음, 음수: 지남
    if 0 < delta <= PUBLISH_MAX_WAIT_MIN * 60:
        return "wait", max(0.0, delta - PUBLISH_LEAD_SEC)
    if -PUBLISH_LATE_GRACE_MIN * 60 <= delta <= 0:
        return "go", 0.0
    return "skip", delta


def _notify_skip():
    now, target = _now_and_target()
    msg = (
        f"⚠️ <b>[게시 시각 가드] 허용 시간대 밖이라 게시를 건너뜁니다</b>\n\n"
        f"• 목표 공개: <b>{target.strftime('%H:%M')} KST</b>\n"
        f"• 현재: <b>{now.strftime('%H:%M:%S')} KST</b>\n"
        f"• 사유: GitHub 스케줄 지연 등으로 새벽/비정상 시각 실행 감지\n"
        f"인스타 새벽 오발행 방지를 위해 게시하지 않았습니다."
    )
    print(f"[GUARD] {msg}")
    tg_notify(msg)


def _publish_gate() -> bool:
    """게시 직전 호출: 목표 시각 전이면 대기, 허용 구간 밖(새벽 등)이면 False."""
    state, secs = _publish_window()
    if state == "skip":
        _notify_skip()
        return False
    if state == "wait" and secs > 0:
        now, target = _now_and_target()
        print(f"[GUARD] ⏳ {target.strftime('%H:%M')} KST 공개까지 {secs / 60:.1f}분 대기 (현재 {now.strftime('%H:%M:%S')} KST)")
        time.sleep(secs)
    return True


def _sheet_tab_name(args) -> str:
    from pipeline.reels_sheet import DEFAULT_REELS_SHEET_TAB

    return (args.sheet_tab or os.getenv("REELS_SHEET_TAB") or DEFAULT_REELS_SHEET_TAB).strip()


def _pick_unpublished_row(pick, sheet_id=None, tab_name=None, episode_id=None, check=True, max_skips=5):
    """시트 대기 행을 고르되, 이미 게시된 행(게시 기록 / 인스타 캡션)이면 '게시완료'로 고치고 다음 행을 고른다.

    시트 기록이 실패하면 같은 행이 또 뽑히므로 그때는 중복 게시 대신 오늘 실행을 멈춘다.
    """
    from pipeline.reel_dedupe import find_existing_post
    from pipeline.reels_sheet import DEFAULT_REELS_SHEET_TAB, mark_reel_row_published

    tab = (tab_name or os.getenv("REELS_SHEET_TAB") or DEFAULT_REELS_SHEET_TAB).strip()
    for _ in range(max_skips):
        row = pick(sheet_id=sheet_id, tab_name=tab_name, episode_id=episode_id)
        if row is None or not check or episode_id:
            return row
        dup = find_existing_post(row, tab)
        if not dup:
            return row
        link = dup.get("link", "")
        print(f"  ♻️ [DEDUPE] {row.episode_id} 은(는) 이미 게시됨({dup['source']}: {link}) -> 시트 '게시완료'로 고치고 다음 행 선택")
        ok = mark_reel_row_published(
            row,
            insta_link=link if "instagram.com" in link else "",
            youtube_link=link if "youtu" in link else "",
            sheet_id=sheet_id,
            tab_name=tab_name,
        )
        tg_notify(
            f"♻️ <b>[릴스 중복 방지]</b> {html.escape(row.episode_id)} 은(는) 이미 게시돼 있어 건너뜁니다 "
            f"({html.escape(dup['source'])}). {html.escape(link)}"
        )
        if not ok:
            msg = "🛑 <b>[릴스 중복 방지]</b> 시트 '게시완료' 기록이 실패해 같은 행이 반복 선택됩니다. 중복 게시 대신 오늘 실행을 멈춥니다."
            print(msg)
            tg_notify(msg)
            sys.exit(0)
    msg = "🛑 <b>[릴스 중복 방지]</b> 이미 게시된 행이 연속으로 나와 오늘 실행을 멈춥니다. 시트 상태를 확인해 주세요."
    tg_notify(msg)
    sys.exit(0)


def main():
    parser = argparse.ArgumentParser(description="MBTI×사주 릴스&숏츠 자동화 러너 (GitHub Actions / Cron용)")
    parser.add_argument("--topic", type=str, default="", help="특정 주제 (미지정 시 구글 시트 대기 주제 -> 자동 기획)")
    parser.add_argument("--series", type=str, default="", help="시리즈 (미지정 시 자동 기획)")
    parser.add_argument("--mbti", type=str, default="", help="MBTI (미지정 시 자동 기획)")
    parser.add_argument("--youtube-schedule-kst", type=str, default="18:30", help="YouTube Shorts KST 예약 공개 시각")
    parser.add_argument("--no-publish", action="store_true", help="게시 건너뛰기 (테스트용)")
    parser.add_argument(
        "--engine",
        type=str,
        default=os.getenv("REEL_ENGINE", "whatif"),
        choices=["whatif", "voxel_3d", "legacy"],
        help="숏폼 제작 엔진 (기본: whatif '만약에' 상황극 3D / voxel_3d: 7씬 설명형 3D 복셀 / legacy: 기존 AI·Flow 파이프라인)",
    )
    parser.add_argument("--episode", type=str, default=os.getenv("INPUT_EPISODE", ""), help="구글 시트 특정 EP 번호 지정 (예: EP12)")
    parser.add_argument("--sheet-id", type=str, default="", help="구글 시트 ID 덮어쓰기")
    parser.add_argument("--sheet-tab", type=str, default="", help="구글 시트 탭명 덮어쓰기")
    parser.add_argument("--skip-render-test", action="store_true", help="렌더 전 드라이체크 플래그")
    parser.add_argument("--length", choices=["short", "long"], default=os.getenv("REEL_LENGTH", "short"),
                        help="영상 길이: short=20~40초(GitHub 자동 기본) / long=약 60초")
    parser.add_argument("--track", choices=["auto", "long"], default=os.getenv("REEL_TRACK", "auto"),
                        help="auto=정기 자동(쇼트 탭, 시각 가드) / long=로컬 수동 롱폼(롱폼 탭, 즉시 게시, 시각 가드 없음)")
    args = parser.parse_args()
    long_track = args.track == "long"
    if long_track:
        args.length = "long"
        args.sheet_tab = args.sheet_tab or os.getenv("REELS_LONG_TAB", "롱폼_로컬")
        if args.youtube_schedule_kst == "18:30":  # 기본값이면 롱폼은 예약 없이 즉시 공개
            args.youtube_schedule_kst = "none"

    # 낮/저녁 실행은 생성 직후 바로 게시하되, GitHub Actions가 새벽(00:00~07:59 KST)에
    # 지연 실행된 경우에만 인스타/유튜브 새벽 오발행을 막기 위해 중단한다.
    if os.getenv("GITHUB_ACTIONS") == "true" and not args.no_publish and not long_track:
        now_kst, _ = _now_and_target()
        if 0 <= now_kst.hour < 8:
            msg = (
                f"⚠️ <b>[새벽 실행 차단]</b> 현재 {now_kst.strftime('%H:%M:%S KST')} — "
                f"새벽 시간대(00:00~08:00 KST) 자동 게시는 건너뜁니다."
            )
            print(f"[GUARD] {msg}")
            tg_notify(msg)
            sys.exit(0)
    publish_gate = None

    print("=" * 65)
    print(f"🚀 [CRON/ACTIONS] MBTI×사주 릴스 자동화 파이프라인 가동 (엔진: {args.engine})")
    print("=" * 65)

    topic = args.topic
    series = args.series or "MBTI"
    mbti = args.mbti or "ENFP"
    element = "목(木)"
    trend_hint = ""
    title = topic or "자동 기획 릴스"
    sheet_row = None

    # 1. 주제 미지정: 모든 엔진이 구글 시트('MBTIJU CONTENT' / '1개월_플랜') 대기 행을 먼저 조회한다.
    #    행의 '포맷'(whatif|voxel_3d)은 엔진을 덮어쓴다(워크플로 엔진이 legacy로 명시된 경우 제외).
    #    whatif는 행의 '주제(엔진 입력)'을 whatif 문법 주제로 사용. 시트 실패/대기 없음은 비치명 -> 기존 폴백.
    if not topic and not args.episode and args.engine != "legacy" and not args.no_publish and not long_track:
        # 오늘 행이 이미 게시완료(로컬 선게시 등)면 다음 날 주제를 당겨 오늘 두 편 올리지 않도록 종료
        try:
            from pipeline.reels_sheet import today_row_already_published

            done = today_row_already_published(sheet_id=args.sheet_id or None, tab_name=args.sheet_tab or None)
        except Exception as e:  # noqa: BLE001
            done = None
            print(f"  ⚠️ 오늘 행 게시 여부 확인 실패({e}), 계속 진행")
        if done is not None:
            msg = f"ℹ️ <b>[릴스]</b> 오늘 행 {html.escape(done.episode_id)} 이(가) 이미 게시완료라 정기 실행을 건너뜁니다."
            print(msg)
            tg_notify(msg)
            sys.exit(0)

    if not topic and args.engine != "legacy":
        try:
            print("[1/3] 📋 구글 시트(MBTIJU CONTENT / 1개월_플랜)에서 대기 주제 조회 중...")
            from pipeline.reels_sheet import pick_next_reel_row

            sheet_row = _pick_unpublished_row(
                pick_next_reel_row,
                sheet_id=args.sheet_id or None,
                tab_name=args.sheet_tab or None,
                episode_id=args.episode or None,
                check=not args.no_publish,
            )
            if sheet_row is not None:
                fmt = (sheet_row.format or "").strip().lower()
                if fmt in ("whatif", "voxel_3d") and fmt != args.engine:
                    print(f"  🔀 시트 포맷 '{fmt}' 지정 -> 엔진 {args.engine} 에서 {fmt} 로 전환")
                    args.engine = fmt
                if args.engine == "whatif" and not fmt and not sheet_row.topic_input:
                    # 옛 스타일 행(훅/씬1/씬2만 있음)은 whatif 문법이 아니라 voxel_3d로 소비해야 같은 행이 매일 반복되지 않는다
                    from pipeline.whatif_runner import is_whatif_topic

                    if not is_whatif_topic(sheet_row.hook_title or " ".join(sheet_row.thumb_lines)):
                        print("  🔀 '주제(엔진 입력)'/'포맷' 없는 옛 스타일 행 -> voxel_3d 로 제작")
                        args.engine = "voxel_3d"
                if args.engine == "whatif":
                    title = sheet_row.topic_input or sheet_row.hook_title or " ".join(sheet_row.thumb_lines)
                    topic = title
                    series = "whatif"
                else:
                    title = sheet_row.hook_title or " / ".join(sheet_row.thumb_lines)
                    series = sheet_row.category or "MBTI × 사주"
                    topic = title
                print(f"  ✅ 시트 로드 완료: [{sheet_row.episode_id} · {sheet_row.scheduled_date}] {title} (엔진 {args.engine})")
            else:
                print("  ℹ️ 시트에 남은 대기 행이 없어 자동 기획으로 전환합니다.")
        except Exception as e:
            sheet_row = None
            print(f"  ⚠️ 구글 시트 조회 실패({e}), 자동 기획으로 전환")

    if not topic and args.engine == "whatif":
        # 시트에 대기 행이 없으면 whatif 자체 회전 목록(일간 조합 2 : MBTI 1)에서 오늘 주제를 고른다
        from pipeline.whatif_runner import pick_topic

        _c = pick_topic("")
        title = " ".join(_c["lines"])
        series = "whatif"
        topic = title
        print(f"[1/3] 🎭 오늘의 '만약에' 주제: {title}")

    if not topic:
        try:
            print("[1/3] 🧠 오늘의 바이럴 토픽 자동 기획 중...")
            from pipeline.topic_planner import get_planned_reels_proposals

            proposals = get_planned_reels_proposals()
            chosen_key = random.choice(["option_a", "option_b"])
            plan = proposals.get(chosen_key) or proposals.get("option_a")
            title = plan.get("title", "릴스 영상")
            series = plan.get("series", "MBTI")
            mbti = plan.get("mbti", "") or "ENFP"
            element = plan.get("element", "") or "목(木)"
            topic = plan.get("topic", "")
            trend_hint = plan.get("trend_hint", "")
            print(f"  ✅ 기획 완료: [{series}] {title} ({topic[:40]}...)")
        except Exception as e:
            print(f"  ⚠️ 자동 기획 실패({e}), 기본 주제로 대체")
            title = "성격은 그대로인데 왜 매년 운이 다를까?"
            topic = "성격은 그대로인데 왜 매년 운이 다를까?"
            series = "MBTI"
            mbti = "INFP"

    if long_track and args.engine != "whatif":
        print("[LONG] 롱폼 트랙은 whatif 엔진만 지원합니다. whatif 로 진행합니다.")
        args.engine = "whatif"
    source_badge = (f"[만약에 상황극 · 시트 {sheet_row.episode_id}]" if sheet_row is not None else "[만약에 상황극]") if args.engine == "whatif" else (
        f"[3D 복셀 · 시트 {sheet_row.episode_id}]"
        if args.engine == "voxel_3d" and sheet_row is not None
        else ("[3D 복셀]" if args.engine == "voxel_3d" else "[Legacy]")
    )

    run_label = "로컬 롱폼" if long_track else ("GitHub Actions" if os.getenv("GITHUB_ACTIONS") else "로컬 실행")

    # 2. 텔레그램 시작 알림 발송 (테스트 --no-publish 시에는 알림 생략 가능하지만 기존 동작 유지)
    if not args.no_publish:
        tg_notify(
            f"🎬 <b>[{run_label} {source_badge}] '{html.escape(title)}' 자동 제작 시작!</b>\n\n"
            f"• <b>시리즈:</b> {html.escape(series)}\n"
            f"• <b>주제:</b> {html.escape(topic[:80])}\n"
            f"• <b>프로세스:</b> 대본 ➔ TTS/싱크 ➔ 3D 복셀 렌더링(영상+커버) ➔ Instagram & YouTube 게시\n\n"
            f"⏳ 약 3~6분 소요됩니다."
        )

    publish = not args.no_publish
    try:
        t0 = time.time()
        if args.engine == "whatif":
            from pipeline.whatif_runner import run_whatif_pipeline

            next_title = ""
            series_badge = ""
            if sheet_row is not None:
                try:
                    from pipeline.reels_sheet import count_published_matching, peek_next_reel_row

                    tab_nm = _sheet_tab_name(args)
                    is_crush = "짝사랑" in title or (sheet_row.service_key or "").strip().lower() == "crush"
                    nxt = peek_next_reel_row(
                        sheet_row.row_number,
                        sheet_id=args.sheet_id or None,
                        tab_name=tab_nm,
                        prefer_keyword="짝사랑" if is_crush else "",
                    )
                    if nxt is not None:
                        next_title = (nxt.topic_input or nxt.hook_title or "").strip()
                    if is_crush:
                        ep_num = count_published_matching("짝사랑", sheet_id=args.sheet_id or None, tab_name=tab_nm) + 1
                        series_badge = f"짝사랑 {ep_num:02d}"
                except Exception as e:  # noqa: BLE001
                    print(f"  [WARN] 다음 편 예고/시리즈 번호 조회 실패(생략): {e}")

            res = run_whatif_pipeline(
                topic=topic,
                upload_gdrive=publish,
                publish_insta=publish,
                publish_youtube=publish,
                youtube_schedule_kst=args.youtube_schedule_kst,
                publish_gate=publish_gate,
                length=args.length,
                sheet_row=sheet_row,
                service_key=(sheet_row.service_key if sheet_row is not None else ""),
                episode_id=(sheet_row.episode_id if sheet_row is not None else ""),
                next_title=next_title,
                series_badge=series_badge,
            )
        elif args.engine == "voxel_3d":
            from pipeline.voxel_3d_runner import run_voxel_3d_pipeline

            res = run_voxel_3d_pipeline(
                sheet_row=sheet_row,
                topic=topic,
                series=series,
                mbti=mbti,
                title_override=title if sheet_row is None else "",
                upload_gdrive=publish,
                publish_insta=publish,
                publish_youtube=publish,
                youtube_schedule_kst=args.youtube_schedule_kst,
                publish_gate=publish_gate,
            )
        else:
            from main import run_pipeline

            res = run_pipeline(
                series=series,
                mbti=mbti,
                element=element,
                topic=topic,
                trend_hint=trend_hint,
                mock_script=False,
                mock_images=False,
                upload_gdrive=True,
                publish_insta=publish,
                publish_youtube=publish,
                youtube_schedule_kst=args.youtube_schedule_kst,
                publish_gate=publish_gate,
            )
        elapsed = time.time() - t0

        insta = res.get("instagram", {})
        youtube = res.get("youtube", {})
        drive = res.get("gdrive", {})

        insta_link = insta.get("link", "")
        yt_link = youtube.get("link", "")
        drive_link = drive.get("folder_link", "")
        if sheet_row is not None and (insta_link or yt_link):
            try:
                from pipeline.reel_dedupe import record_published
                from pipeline.reels_sheet import get_kst_timestamp_str

                record_published(
                    sheet_row,
                    _sheet_tab_name(args),
                    insta_link,
                    yt_link,
                    get_kst_timestamp_str(),
                    event_key=title[:80],
                )
            except Exception as e:  # noqa: BLE001
                print(f"[DEDUPE][WARN] 게시 기록 저장 실패: {e}")

        msg_lines = [
            f"🎉 <b>[{run_label} {source_badge}] '{html.escape(title)}' 자동 게시 완료!</b> (총 {elapsed:.1f}초)\n"
        ]

        if insta_link:
            msg_lines.append(f"📸 <b>Instagram 릴스:</b> <a href=\"{insta_link}\">게시물 보기</a>")
        elif insta.get("skipped"):
            msg_lines.append(f"ℹ️ <b>Instagram 건너뜀:</b> {html.escape(str(insta.get('reason', '게시 게이트 또는 조건 차단')))}")
        elif publish and insta.get("error"):
            msg_lines.append(f"⚠️ <b>Instagram 실패:</b> {html.escape(str(insta.get('error'))[:100])}")
        elif not publish:
            msg_lines.append("ℹ️ <b>Instagram:</b> --no-publish 옵션으로 게시 건너뜀")

        if yt_link:
            if youtube.get("scheduled"):
                msg_lines.append(f"▶️ <b>YouTube 숏츠:</b> <a href=\"{yt_link}\">영상 보기</a> (⏰ {youtube.get('scheduled_time_kst')} 자동 공개 예약)")
            else:
                msg_lines.append(f"▶️ <b>YouTube 숏츠:</b> <a href=\"{yt_link}\">영상 보기</a>")
        elif youtube.get("skipped"):
            msg_lines.append(f"ℹ️ <b>YouTube 건너뜀:</b> {html.escape(str(youtube.get('reason', '게시 게이트 또는 조건 차단')))}")
        elif publish and youtube.get("error"):
            msg_lines.append(f"⚠️ <b>YouTube 실패:</b> {html.escape(str(youtube.get('error'))[:100])}")

        if sheet_row is not None and args.engine == "whatif" and (insta_link or yt_link):
            # voxel_3d는 러너 내부에서 기록한다. whatif는 여기서 '게시완료' + 링크 기록(실패해도 비치명).
            try:
                from pipeline.reels_sheet import mark_reel_row_published

                mark_reel_row_published(
                    sheet_row,
                    insta_link=insta_link,
                    youtube_link=yt_link,
                    local_file=os.path.basename(str(res.get("video_path", ""))),
                    sheet_id=args.sheet_id or None,
                    tab_name=args.sheet_tab or None,
                )
            except Exception as e:
                print(f"[REELS_SHEET][WARN] 시트 상태 기록 실패(게시는 정상): {e}")

        if drive_link:
            msg_lines.append(f"☁️ <b>Google Drive:</b> <a href=\"{drive_link}\">원본 폴더 열기</a>")

        if not args.no_publish:
            tg_notify("\n".join(msg_lines))
        print("\n" + "=" * 65)
        print("🎉 [CRON/ACTIONS] 성공적으로 완료되었습니다!")
        print("=" * 65)

    except Exception as e:
        err_msg = f"❌ <b>[{run_label} {source_badge}] '{html.escape(title)}' 제작 실패:</b>\n<code>{html.escape(str(e)[:300])}</code>"
        print(f"\n[ERROR] 파이프라인 실패: {e}")
        if not args.no_publish:
            tg_notify(err_msg)
        sys.exit(1)


if __name__ == "__main__":
    main()

