"""릴스 중복 게시 방지 (2026-12-12).

시트 '게시완료' 기록이 실패하면(403 등) 같은 행이 다음 실행에서 다시 게시되던 문제를 막는 2중 장치:
  1) 게시 기록 파일(data/reels_published_log.json) - GitHub Actions에서는 actions/cache로 실행 간 이어받는다.
  2) 인스타 최근 게시물 캡션 대조 - 로컬 수동 게시까지 잡는다(whatif 캡션 첫 줄 = 주제).
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests

LOG_PATH = Path(__file__).resolve().parent.parent / "data" / "reels_published_log.json"
_KEEP = 300


def _norm(text: str) -> str:
    return re.sub(r"[\s\W_]+", "", (text or "").lower())


def row_keys(row: Any) -> List[str]:
    """시트 행에서 비교할 제목 후보(정규화, 6자 이상)."""
    cands = [
        getattr(row, "topic_input", "") or "",
        getattr(row, "hook_title", "") or "",
        " ".join(getattr(row, "thumb_lines", []) or []),
    ]
    out: List[str] = []
    for c in cands:
        n = _norm(c)
        if len(n) >= 6 and n not in out:
            out.append(n)
    return out


def _row_id(row: Any, tab: str) -> str:
    return f"{tab}:{(getattr(row, 'episode_id', '') or '').strip().upper()}"


def load_log() -> List[Dict[str, Any]]:
    try:
        data = json.loads(LOG_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:  # noqa: BLE001
        return []


def record_published(
    row: Any,
    tab: str,
    insta_link: str = "",
    youtube_link: str = "",
    when: str = "",
    event_key: str = "",
) -> None:
    log = load_log()
    entry: Dict[str, Any] = {
        "id": _row_id(row, tab),
        "keys": row_keys(row),
        "insta": insta_link,
        "youtube": youtube_link,
        "at": when,
    }
    if event_key:
        entry["event_key"] = str(event_key).strip()[:120]
    log.append(entry)
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    LOG_PATH.write_text(json.dumps(log[-_KEEP:], ensure_ascii=False, indent=1), encoding="utf-8")


def recent_events_summary(limit: int = 12) -> str:
    """최근 게시 기록의 제목·핵심 사건 목록을 프롬프트용 짧은 불릿 문자열로 반환(소재·사건 중복 방지)."""
    log = load_log()[-max(1, limit):]
    if not log:
        return ""
    lines: List[str] = []
    for e in reversed(log):
        ev = str(e.get("event_key") or "").strip()
        keys = [str(k).strip() for k in (e.get("keys") or []) if str(k).strip()]
        label = ev or (keys[0] if keys else "")
        if label and label not in lines:
            lines.append(label)
    if not lines:
        return ""
    return "\n".join(f"- {ln}" for ln in lines[:limit])


def _recent_instagram_captions(limit: int = 40) -> List[Dict[str, str]]:
    acc = os.getenv("INSTAGRAM_ACCOUNT_ID", "").strip()
    tok = os.getenv("INSTAGRAM_ACCESS_TOKEN", "").strip()
    if not acc or not tok:
        return []
    ver = os.getenv("INSTAGRAM_GRAPH_VERSION", "v21.0")
    r = requests.get(
        f"https://graph.facebook.com/{ver}/{acc}/media",
        params={"fields": "caption,permalink,timestamp", "limit": limit, "access_token": tok},
        timeout=20,
    )
    r.raise_for_status()
    return [
        {"caption": m.get("caption") or "", "permalink": m.get("permalink") or ""}
        for m in r.json().get("data", [])
    ]


def find_existing_post(row: Any, tab: str) -> Optional[Dict[str, str]]:
    """이미 게시된 행이면 {'source','link'}를, 아니면 None. 조회 실패는 None(게시를 막지 않음)."""
    rid = _row_id(row, tab)
    keys = row_keys(row)
    for e in load_log():
        if e.get("id") == rid:
            return {"source": "게시 기록", "link": e.get("insta") or e.get("youtube") or ""}
    if not keys:
        return None
    try:
        media = _recent_instagram_captions()
    except Exception as e:  # noqa: BLE001
        print(f"[DEDUPE][WARN] 인스타 최근 게시물 조회 실패(중복 검사 생략): {e}")
        return None
    for m in media:
        first = _norm((m["caption"].strip().splitlines() or [""])[0])
        if first and any(k == first or (len(k) >= 8 and k in first) for k in keys):
            return {"source": "인스타 캡션", "link": m["permalink"]}
    return None
