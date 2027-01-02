"""
Google Sheet 기반 MBTIJU 숏폼('MBTIJU CONTENT' / '1개월_플랜') 로더 및 게시 완료 상태 업데이터.

1. 기본 대상 시트: 1Oxl_qntSqFZoDhZ3eZaoPkdKPYnrealEFYedm99mPsU / 탭: '1개월_플랜'
2. 읽기 우선순위:
   - GOOGLE_SERVICE_ACCOUNT_JSON / GOOGLE_OAUTH_TOKEN_JSON / token.json 기반 Sheets API v4
   - 인증 미설정 또는 권한 부족 시 링크 공개 GViz CSV 엔드포인트 자동 폴백
3. 게시 후(쓰기 인증이 있는 경우):
   - 해당 행의 '상태' = '게시완료', 'Instagram 링크', 'YouTube 링크', '로컬 파일', '완료 일시' 자동 기록
"""
import csv
import io
import os
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional
from urllib.parse import quote

import requests

from pipeline.threads_sheet import (
    _col_index_to_letter,
    _load_sheets_credentials,
    get_kst_timestamp_str,
    get_kst_today_str,
)

DEFAULT_REELS_SHEET_ID = "1Oxl_qntSqFZoDhZ3eZaoPkdKPYnrealEFYedm99mPsU"
DEFAULT_REELS_SHEET_TAB = "1개월_플랜"

_DONE_STATUSES = {"게시완료", "발행완료", "완료", "published", "done", "posted"}
_SKIP_STATUSES = {"건너뜀", "스킵", "skip", "skipped", "hold", "보류"}


@dataclass
class ScheduledReelRow:
    row_number: int  # 1-based sheet row
    episode_id: str
    scheduled_date: str
    weekday: str
    slot_type: str
    status: str
    category: str
    thumb_title: str
    hook_title: str
    setting_and_cast: str
    scene1_dialogue: str
    scene2_dialogue: str
    caption: str
    pinned_comment: str
    col_map: Dict[str, int] = field(default_factory=dict)
    # 신규 컬럼 (헤더 없으면 빈 문자열): '주제(엔진 입력)', '포맷'(whatif|voxel_3d), '주제군', '서비스 연결'
    topic_input: str = ""
    format: str = ""
    topic_group: str = ""
    service_key: str = ""
    target_length: str = ""

    @property
    def thumb_lines(self) -> List[str]:
        raw = (self.thumb_title or "").strip()
        if "/" in raw:
            parts = [p.strip() for p in raw.split("/", 1) if p.strip()]
            if parts:
                return parts[:2]
        if "\n" in raw:
            parts = [p.strip() for p in raw.splitlines() if p.strip()]
            if parts:
                return parts[:2]
        fallback = raw or (self.hook_title or "").strip()
        return [fallback] if fallback else ["사주와 MBTI"]


def _resolve_reels_columns(header_row: List[str]) -> Dict[str, int]:
    col_map: Dict[str, int] = {}
    for idx, raw in enumerate(header_row):
        h = re.sub(r"\s+", "", (raw or "").strip().lower())
        if h in ("번호", "ep", "episode", "id"):
            col_map["episode_id"] = idx
        elif h in ("날짜", "예정일", "date"):
            col_map["scheduled_date"] = idx
        elif h == "요일":
            col_map["weekday"] = idx
        elif h == "구분":
            col_map["slot_type"] = idx
        elif h == "상태":
            col_map["status"] = idx
        elif h == "카테고리":
            col_map["category"] = idx
        elif h.startswith("주제(엔진"):
            col_map["topic_input"] = idx
        elif h == "포맷":
            col_map["format"] = idx
        elif h == "주제군":
            col_map["topic_group"] = idx
        elif h == "서비스연결":
            col_map["service_key"] = idx
        elif h == "목표길이":
            col_map["target_length"] = idx
        elif h.startswith("성과"):
            col_map.setdefault("perf", idx)
        elif "썸네일제목" in h:
            col_map["thumb_title"] = idx
        elif "영상상단" in h or "1줄훅" in h or h == "훅":
            col_map["hook_title"] = idx
        elif "배경" in h and "인물" in h:
            col_map["setting_and_cast"] = idx
        elif "씬1" in h:
            col_map["scene1_dialogue"] = idx
        elif "씬2" in h:
            col_map["scene2_dialogue"] = idx
        elif "업로드캡션" in h or h == "캡션":
            col_map["caption"] = idx
        elif "고정댓글" in h:
            col_map["pinned_comment"] = idx
        elif "instagram" in h or "인스타" in h:
            col_map["insta_link"] = idx
        elif "youtube" in h or "유튜브" in h:
            col_map["youtube_link"] = idx
        elif "로컬파일" in h:
            col_map["local_file"] = idx
        elif "완료일시" in h:
            col_map["completed_at"] = idx
    return col_map


def _cell(row: List[str], idx: Optional[int]) -> str:
    if idx is None or idx < 0 or idx >= len(row):
        return ""
    return (row[idx] or "").strip()


def fetch_reels_sheet_values(
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
) -> List[List[str]]:
    sid = (sheet_id or os.getenv("REELS_SHEET_ID") or DEFAULT_REELS_SHEET_ID).strip()
    tab = (tab_name or os.getenv("REELS_SHEET_TAB") or DEFAULT_REELS_SHEET_TAB).strip()

    creds = _load_sheets_credentials()
    if creds is not None:
        try:
            from googleapiclient.discovery import build

            svc = build("sheets", "v4", credentials=creds, cache_discovery=False)
            resp = svc.spreadsheets().values().get(
                spreadsheetId=sid,
                range=f"'{tab}'!A:Z",
            ).execute()
            values = resp.get("values", [])
            if values:
                return values
        except Exception as e:
            print(f"[REELS_SHEET][INFO] Sheets API 조회 건너뜀 (공개 CSV로 전환): {e}")

    csv_url = (
        f"https://docs.google.com/spreadsheets/d/{sid}/gviz/tq"
        f"?tqx=out:csv&headers=1&sheet={quote(tab)}"
    )
    res = requests.get(csv_url, timeout=15)
    if not res.ok:
        raise RuntimeError(f"구글 시트 CSV 조회 실패: HTTP {res.status_code}")

    raw_text = res.content.decode("utf-8-sig", errors="replace")
    if raw_text.lstrip().lower().startswith("<!doctype") or raw_text.lstrip().lower().startswith("<html"):
        raise RuntimeError("구글 시트가 비공개 상태이거나 인증 페이지가 반환되었습니다.")

    reader = csv.reader(io.StringIO(raw_text))
    return [row for row in reader]


def parse_reel_rows(values: List[List[str]]) -> List[ScheduledReelRow]:
    if not values or len(values) < 2:
        return []
    col_map = _resolve_reels_columns(values[0])
    out: List[ScheduledReelRow] = []
    for row_idx, row in enumerate(values[1:], start=2):
        ep = _cell(row, col_map.get("episode_id"))
        hook = _cell(row, col_map.get("hook_title"))
        thumb = _cell(row, col_map.get("thumb_title"))
        topic_input = _cell(row, col_map.get("topic_input"))
        if not ep and not hook and not thumb and not topic_input:
            continue
        out.append(
            ScheduledReelRow(
                row_number=row_idx,
                episode_id=ep,
                scheduled_date=_cell(row, col_map.get("scheduled_date")),
                weekday=_cell(row, col_map.get("weekday")),
                slot_type=_cell(row, col_map.get("slot_type")),
                status=_cell(row, col_map.get("status")),
                category=_cell(row, col_map.get("category")),
                thumb_title=thumb,
                hook_title=hook,
                setting_and_cast=_cell(row, col_map.get("setting_and_cast")),
                scene1_dialogue=_cell(row, col_map.get("scene1_dialogue")),
                scene2_dialogue=_cell(row, col_map.get("scene2_dialogue")),
                caption=_cell(row, col_map.get("caption")),
                pinned_comment=_cell(row, col_map.get("pinned_comment")),
                col_map=col_map,
                topic_input=topic_input,
                format=_cell(row, col_map.get("format")).lower().replace(" ", ""),
                topic_group=_cell(row, col_map.get("topic_group")),
                service_key=_cell(row, col_map.get("service_key")),
                target_length=_cell(row, col_map.get("target_length")),
            )
        )
    return out


def load_reel_rows(
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
) -> List[ScheduledReelRow]:
    values = fetch_reels_sheet_values(sheet_id=sheet_id, tab_name=tab_name)
    return parse_reel_rows(values)


def today_row_already_published(
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
    target_date: Optional[str] = None,
) -> Optional[ScheduledReelRow]:
    """오늘 날짜 행이 이미 게시완료(수동/로컬 선게시 등)면 그 행을 반환. 정기 실행이 다음 날 주제를 당겨 쓰지 않게 막는다."""
    today = (target_date or get_kst_today_str()).strip()
    rows = load_reel_rows(sheet_id=sheet_id, tab_name=tab_name)
    today_rows = [
        r for r in rows
        if r.scheduled_date == today and (r.status or "").strip().lower() not in _SKIP_STATUSES
    ]
    if not today_rows:
        return None
    if any((r.status or "").strip().lower() not in _DONE_STATUSES for r in today_rows):
        return None
    return today_rows[0]


def pick_next_reel_row(
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
    episode_id: Optional[str] = None,
    target_date: Optional[str] = None,
) -> Optional[ScheduledReelRow]:
    rows = load_reel_rows(sheet_id=sheet_id, tab_name=tab_name)
    if not rows:
        return None

    if episode_id:
        want = episode_id.strip().upper()
        for row in rows:
            if row.episode_id.strip().upper() == want:
                return row
        return None

    def is_pending(r: ScheduledReelRow) -> bool:
        st = (r.status or "").strip().lower()
        return st not in _DONE_STATUSES and st not in _SKIP_STATUSES

    pending = [r for r in rows if is_pending(r)]
    if not pending:
        return None

    today = (target_date or get_kst_today_str()).strip()
    # 1순위: 오늘 날짜 대기 행
    for r in pending:
        if r.scheduled_date == today:
            return r
    # 2순위: 오늘 이전 날짜 중 밀린 가장 앞선 대기 행
    past_due = [r for r in pending if r.scheduled_date and r.scheduled_date <= today]
    if past_due:
        return past_due[0]
    # 3순위: 모두 미래 날짜면 가장 이른 대기 행
    return pending[0]


def peek_next_reel_row(
    after_row_number: int,
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
    prefer_keyword: str = "",
) -> Optional[ScheduledReelRow]:
    """after_row_number 이후의 다음 대기 행을 조회한다(다음 편 예고용, 거짓 예고 방지).

    prefer_keyword가 지정되면 해당 단어가 제목(topic_input/hook_title)에 포함된 첫 대기 행을 반환한다.
    """
    rows = load_reel_rows(sheet_id=sheet_id, tab_name=tab_name)
    if not rows:
        return None
    pending_after = [
        r for r in rows
        if r.row_number > after_row_number
        and (r.status or "").strip().lower() not in _DONE_STATUSES
        and (r.status or "").strip().lower() not in _SKIP_STATUSES
    ]
    if not pending_after:
        return None
    kw = (prefer_keyword or "").strip()
    if kw:
        for r in pending_after:
            txt = f"{r.topic_input} {r.hook_title}"
            if kw in txt:
                return r
        return None
    return pending_after[0]


def count_published_matching(
    keyword: str,
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
) -> int:
    """게시완료 상태 행 중 keyword가 제목에 포함된 편 수를 반환한다(시리즈 번호 계산용)."""
    kw = (keyword or "").strip()
    if not kw:
        return 0
    rows = load_reel_rows(sheet_id=sheet_id, tab_name=tab_name)
    return sum(
        1 for r in rows
        if (r.status or "").strip().lower() in _DONE_STATUSES
        and kw in f"{r.topic_input} {r.hook_title}"
    )


def mark_reel_row_published(
    row: ScheduledReelRow,
    insta_link: str = "",
    youtube_link: str = "",
    local_file: str = "",
    published_at_kst: Optional[str] = None,
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
) -> bool:
    creds = _load_sheets_credentials()
    if creds is None:
        print("[REELS_SHEET][INFO] 쓰기 인증 정보가 없어 시트 상태('게시완료') 자동 기록을 건너뜁니다.")
        return False

    sid = (sheet_id or os.getenv("REELS_SHEET_ID") or DEFAULT_REELS_SHEET_ID).strip()
    tab = (tab_name or os.getenv("REELS_SHEET_TAB") or DEFAULT_REELS_SHEET_TAB).strip()
    ts = published_at_kst or get_kst_timestamp_str()

    updates = []
    for key, value in (
        ("status", "게시완료"),
        ("insta_link", insta_link or ""),
        ("youtube_link", youtube_link or ""),
        ("local_file", local_file or ""),
        ("completed_at", ts),
    ):
        col_idx = row.col_map.get(key)
        if col_idx is not None:
            col_letter = _col_index_to_letter(col_idx)
            updates.append(
                {
                    "range": f"'{tab}'!{col_letter}{row.row_number}",
                    "values": [[value]],
                }
            )

    if not updates:
        return False

    try:
        from googleapiclient.discovery import build

        svc = build("sheets", "v4", credentials=creds, cache_discovery=False)
        svc.spreadsheets().values().batchUpdate(
            spreadsheetId=sid,
            body={"valueInputOption": "USER_ENTERED", "data": updates},
        ).execute()
        print(f"[REELS_SHEET] ✅ {row.episode_id or f'Row {row.row_number}'} '게시완료' 상태 기록 완료")
        return True
    except Exception as e:
        who = getattr(creds, "service_account_email", "") or "OAuth 사용자"
        print(f"[REELS_SHEET][WARN] 시트 상태 기록 실패 (게시 자체는 정상 완료됨, 인증 주체: {who}): {e}")
        # 상태가 '대기'로 남으면 다음 실행이 같은 행을 다시 게시한다 -> 반드시 사람에게 알린다
        _alert_mark_failure(row, tab, who, insta_link, youtube_link, str(e))
        return False


def _alert_mark_failure(row: ScheduledReelRow, tab: str, who: str, insta: str, yt: str, err: str) -> None:
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.getenv("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat_id:
        return
    from html import escape

    text = (
        f"🚨 <b>[시트 기록 실패]</b> {escape(row.episode_id or f'Row {row.row_number}')} ({escape(tab)}) 이 '대기'로 남아 "
        f"<b>다음 실행에서 중복 게시</b>될 수 있습니다. 시트에서 '게시완료'로 직접 바꿔 주세요.\n"
        f"인증 주체: <code>{escape(who)}</code> (시트 편집 권한 필요)\n"
        f"IG: {escape(insta or '-')}\nYT: {escape(yt or '-')}\n오류: {escape(err[:160])}"
    )
    try:
        requests.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat_id, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True},
            timeout=10,
        )
    except Exception:  # noqa: BLE001
        pass
