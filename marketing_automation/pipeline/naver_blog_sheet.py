"""Google Sheet 기반 30일 무중복 네이버 블로그 발행 계획 로더 및 상태 업데이터.

기본 시트: MBTIJU_네이버블로그_30일_발행계획 (탭: '30일_블로그계획')
하루 2편 (1편 '즉시' + 1편 '예약' 19:30 KST), 총 60편 무중복 구성.
"""
from __future__ import annotations

import csv
import datetime
import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_NAVER_BLOG_SHEET_ID = "1Yc1KWIPlI3FtbZb6SZtJwqwQvJR4FZDTwJqOq8-KYcE"
DEFAULT_NAVER_BLOG_SHEET_TAB = "30일_블로그계획"
LOCAL_CSV_PATH = PROJECT_ROOT / "data" / "naver_blog_plan_30d.csv"

SHEETS_SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]
_DONE_STATUSES = {"임시저장완료", "예약설정완료", "예약대기", "게시완료", "발행완료", "완료", "done", "published"}
_SKIP_STATUSES = {"건너뜀", "스킵", "보류", "skip", "skipped", "hold"}


def get_kst_now() -> datetime.datetime:
    try:
        import zoneinfo

        return datetime.datetime.now(zoneinfo.ZoneInfo("Asia/Seoul"))
    except Exception:
        return datetime.datetime.utcnow() + datetime.timedelta(hours=9)


def get_kst_today_str() -> str:
    return get_kst_now().date().isoformat()


def get_kst_ts_str() -> str:
    return get_kst_now().strftime("%Y-%m-%d %H:%M KST")


def _col_letter(idx: int) -> str:
    res = ""
    n = idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        res = chr(65 + rem) + res
    return res


def _load_creds():
    """서비스 계정 JSON 환경변수/파일(GOOGLE_APPLICATION_CREDENTIALS 포함) → OAuth token 순으로 로드."""
    sa_json = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON", "").strip()
    if sa_json:
        try:
            from google.oauth2.service_account import Credentials as SACredentials

            return SACredentials.from_service_account_info(json.loads(sa_json), scopes=SHEETS_SCOPES)
        except Exception:
            pass

    for env_key in ("GOOGLE_SHEETS_SA_FILE", "GOOGLE_APPLICATION_CREDENTIALS"):
        path = os.getenv(env_key, "").strip()
        if path and os.path.isfile(path):
            try:
                from google.oauth2.service_account import Credentials as SACredentials

                return SACredentials.from_service_account_file(path, scopes=SHEETS_SCOPES)
            except Exception:
                pass

    token_json = os.getenv("GOOGLE_OAUTH_TOKEN_JSON", "").strip()
    token_path = os.getenv("GOOGLE_OAUTH_TOKEN_PATH", "").strip() or str(PROJECT_ROOT / "token.json")
    try:
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials as UserCredentials

        creds = None
        if token_json:
            creds = UserCredentials.from_authorized_user_info(json.loads(token_json), scopes=SHEETS_SCOPES)
        elif os.path.isfile(token_path):
            raw = json.loads(Path(token_path).read_text(encoding="utf-8"))
            if any("spreadsheets" in s for s in (raw.get("scopes") or [])):
                creds = UserCredentials.from_authorized_user_file(token_path, scopes=SHEETS_SCOPES)
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        return creds
    except Exception:
        return None


@dataclass
class BlogPlanRow:
    row_number: int  # 1-based sheet row
    episode_id: str
    scheduled_date: str
    weekday: str
    publish_type: str  # "즉시" | "예약"
    schedule_time: str  # "-" | "19:30"
    status: str
    category: str
    keyword: str
    angle: str
    service: str
    visual_concept: str
    generated_title: str = ""
    local_dir: str = ""
    processed_at: str = ""
    note: str = ""
    col_map: Dict[str, int] = field(default_factory=dict)

    @property
    def is_reserved(self) -> bool:
        return "예약" in (self.publish_type or "")

    @property
    def schedule_at_label(self) -> str:
        if not self.is_reserved:
            return "즉시"
        t = (self.schedule_time or "19:30").strip()
        if t in ("", "-"):
            t = "19:30"
        return f"{self.scheduled_date} {t}"

    def to_kw_dict(self) -> Dict[str, str]:
        return {
            "keyword": self.keyword,
            "angle": self.angle,
            "service": self.service or "saju",
            "visual_concept": self.visual_concept,
            "episode_id": self.episode_id,
            "publish_type": self.publish_type,
            "schedule_time": self.schedule_time,
            "scheduled_date": self.scheduled_date,
        }


def _resolve_cols(header: List[str]) -> Dict[str, int]:
    col_map: Dict[str, int] = {}
    for idx, raw in enumerate(header):
        h = re.sub(r"\s+", "", (raw or "").strip())
        if h in ("번호", "ID", "id"):
            col_map["episode_id"] = idx
        elif h in ("예정일", "날짜"):
            col_map["scheduled_date"] = idx
        elif h == "요일":
            col_map["weekday"] = idx
        elif h in ("발행구분", "구분", "슬롯"):
            col_map["publish_type"] = idx
        elif h in ("예약시각", "예약시간"):
            col_map["schedule_time"] = idx
        elif h == "상태":
            col_map["status"] = idx
        elif h == "카테고리":
            col_map["category"] = idx
        elif h == "키워드":
            col_map["keyword"] = idx
        elif h in ("글방향", "방향"):
            col_map["angle"] = idx
        elif h == "서비스연결":
            col_map["service"] = idx
        elif "그림" in h or "이미지컨셉" in h:
            col_map["visual_concept"] = idx
        elif "생성제목" in h or h == "제목":
            col_map["generated_title"] = idx
        elif "로컬폴더" in h:
            col_map["local_dir"] = idx
        elif "처리일시" in h or "완료일시" in h:
            col_map["processed_at"] = idx
        elif h == "비고":
            col_map["note"] = idx
    return col_map


def _cell(row: List[str], idx: Optional[int]) -> str:
    if idx is None or idx < 0 or idx >= len(row):
        return ""
    return str(row[idx] or "").strip()


def parse_blog_rows(values: List[List[str]]) -> List[BlogPlanRow]:
    if not values or len(values) < 2:
        return []
    cm = _resolve_cols(values[0])
    out: List[BlogPlanRow] = []
    for r_num, row in enumerate(values[1:], start=2):
        kw = _cell(row, cm.get("keyword"))
        if not kw:
            continue
        out.append(
            BlogPlanRow(
                row_number=r_num,
                episode_id=_cell(row, cm.get("episode_id")),
                scheduled_date=_cell(row, cm.get("scheduled_date")),
                weekday=_cell(row, cm.get("weekday")),
                publish_type=_cell(row, cm.get("publish_type")) or "즉시",
                schedule_time=_cell(row, cm.get("schedule_time")) or "-",
                status=_cell(row, cm.get("status")) or "대기",
                category=_cell(row, cm.get("category")),
                keyword=kw,
                angle=_cell(row, cm.get("angle")) or "검색 의도에 맞는 정보형 글",
                service=_cell(row, cm.get("service")) or "saju",
                visual_concept=_cell(row, cm.get("visual_concept")),
                generated_title=_cell(row, cm.get("generated_title")),
                local_dir=_cell(row, cm.get("local_dir")),
                processed_at=_cell(row, cm.get("processed_at")),
                note=_cell(row, cm.get("note")),
                col_map=cm,
            )
        )
    return out


def load_blog_plan(
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
    offline: bool = False,
) -> List[BlogPlanRow]:
    if offline:
        if not LOCAL_CSV_PATH.exists():
            raise RuntimeError(f"로컬 시트 사본이 없습니다: {LOCAL_CSV_PATH}")
        with LOCAL_CSV_PATH.open("r", encoding="utf-8-sig") as f:
            return parse_blog_rows(list(csv.reader(f)))

    sid = (sheet_id or os.getenv("NAVER_BLOG_SHEET_ID") or DEFAULT_NAVER_BLOG_SHEET_ID).strip()
    tab = (tab_name or os.getenv("NAVER_BLOG_SHEET_TAB") or DEFAULT_NAVER_BLOG_SHEET_TAB).strip()
    creds = _load_creds()
    if creds is None:
        raise RuntimeError("Google Sheets 자격 증명을 찾을 수 없습니다(GOOGLE_APPLICATION_CREDENTIALS 확인).")

    from googleapiclient.discovery import build

    svc = build("sheets", "v4", credentials=creds, cache_discovery=False)
    resp = svc.spreadsheets().values().get(spreadsheetId=sid, range=f"'{tab}'!A:P").execute()
    return parse_blog_rows(resp.get("values", []))


def is_pending_row(row: BlogPlanRow) -> bool:
    st = (row.status or "").strip().lower()
    return st not in _DONE_STATUSES and st not in _SKIP_STATUSES


def pick_batch_rows(
    rows: List[BlogPlanRow],
    target_date: Optional[str] = None,
    slot: Optional[str] = None,
    used_keywords: Optional[set] = None,
    episode_id: Optional[str] = None,
) -> List[BlogPlanRow]:
    """오늘(또는 가장 빠른 대기 날짜)의 1 즉시 + 1 예약 세트를 중복 없이 고른다."""
    used = {k.strip() for k in (used_keywords or set()) if k}
    if episode_id:
        want = episode_id.strip().upper()
        return [r for r in rows if r.episode_id.strip().upper() == want]

    def eligible(r: BlogPlanRow) -> bool:
        if not is_pending_row(r):
            return False
        if slot and slot not in (r.publish_type or ""):
            return False
        if r.keyword.strip() in used:
            return False
        return True

    pending = [r for r in rows if eligible(r)]
    if not pending:
        return []

    if target_date:
        exact = [r for r in pending if r.scheduled_date == target_date]
        return exact if slot else exact[:2]

    today = get_kst_today_str()
    today_rows = [r for r in pending if r.scheduled_date == today]
    if today_rows:
        return today_rows[:1] if slot else today_rows[:2]

    # 오늘 날짜가 없거나 이미 완료되었으면 가장 이른 대기 날짜의 세트 선택
    first_date = min(r.scheduled_date for r in pending if r.scheduled_date)
    batch = [r for r in pending if r.scheduled_date == first_date]
    return batch[:1] if slot else batch[:2]


def update_blog_row(
    row: BlogPlanRow,
    status: str,
    generated_title: str = "",
    local_dir: str = "",
    note: str = "",
    processed_at: Optional[str] = None,
    sheet_id: Optional[str] = None,
    tab_name: Optional[str] = None,
    offline: bool = False,
) -> bool:
    if offline:
        return False
    creds = _load_creds()
    if creds is None:
        print("[BLOG_SHEET][WARN] 쓰기 인증 없음 — 시트 상태 업데이트 생략")
        return False

    sid = (sheet_id or os.getenv("NAVER_BLOG_SHEET_ID") or DEFAULT_NAVER_BLOG_SHEET_ID).strip()
    tab = (tab_name or os.getenv("NAVER_BLOG_SHEET_TAB") or DEFAULT_NAVER_BLOG_SHEET_TAB).strip()
    ts = processed_at or get_kst_ts_str()

    fields = [("status", status), ("processed_at", ts)]
    if generated_title:
        fields.append(("generated_title", generated_title))
    if local_dir:
        fields.append(("local_dir", local_dir))
    if note != "":
        fields.append(("note", note[:300]))

    updates = []
    for key, val in fields:
        ci = row.col_map.get(key)
        if ci is not None:
            updates.append({"range": f"'{tab}'!{_col_letter(ci)}{row.row_number}", "values": [[val]]})
    if not updates:
        return False

    try:
        from googleapiclient.discovery import build

        svc = build("sheets", "v4", credentials=creds, cache_discovery=False)
        svc.spreadsheets().values().batchUpdate(
            spreadsheetId=sid,
            body={"valueInputOption": "USER_ENTERED", "data": updates},
        ).execute()
        print(f"[BLOG_SHEET] ✅ {row.episode_id} ({row.publish_type}) → {status}")
        return True
    except Exception as e:  # noqa: BLE001
        print(f"[BLOG_SHEET][WARN] 시트 상태 업데이트 실패 ({row.episode_id}): {e}")
        return False
