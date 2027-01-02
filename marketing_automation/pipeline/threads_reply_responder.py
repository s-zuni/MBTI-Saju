"""
Threads 독자 답글 자동응답기 (Meta Muse 60일 분석 반영).

기능:
1. 최근 days일 이내 게시물 목록을 조회하고 각 게시물의 직계 답글(GET /{post_id}/replies)을 확인.
2. 아래 조건으로 안전한 미응답 독자 답글만 선별:
   - 내 본인 답글(is_reply_owned_by_me=True) 제외
   - 숨김 처리된 답글(hide_status == "HIDDEN") 제외
   - 빈 텍스트, URL 포함 스팸, 홍보/욕설 의심 텍스트 제외
   - 이미 내가 답글을 단 댓글 제외(has_replies=True 시 하위 답글 조회 + 로컬 상태 파일 중복 체크)
3. LLM Structured Output으로 반말/1~2줄(최대 140자)/이모지 0/한자 0/해시태그 0/링크 0/
   단순 감사 금지(독자 MBTI·상황에 맞는 한 줄 추가 해석 + 가벼운 대화) 답글을 생성.
4. --dry-run 기본 테스트 지원, 실제 발행 시 reply_to_id로 해당 독자 댓글에 직접 답글.

사용:
  python -m pipeline.threads_reply_responder --days 7 --max-replies 15 --dry-run
  python -m pipeline.threads_reply_responder --days 7 --max-replies 15 --telegram
"""
import argparse
import datetime
import html
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Set

import requests
from dotenv import load_dotenv
from pydantic import BaseModel, Field

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

load_dotenv()

from pipeline.threads_content import (  # noqa: E402
    DEFAULT_THREADS_MODEL,
    _clean_post,
    _has_polite_ending,
)
from pipeline.threads_publisher import (  # noqa: E402
    get_recent_threads,
    get_thread_replies,
    publish_text_to_threads,
)

STATE_FILE = PROJECT_ROOT / "data" / "threads_replied_ids.json"
MAX_REPLY_LEN = 140
_HANJA_RE = re.compile(r"[一-鿿]")
_URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
_SPAM_KEYWORDS = ("카톡", "오픈채팅", "텔레그램", "무료리딩", "투자", "코인", "부업", "광고", "협찬", "디엠", "dm")
_BANNED_OUTPUT_PHRASES = (
    "크레딧", "가입 무료", "첫 분석 무료", "회원가입 필수", "1,000만", "만족도 99",
    "실시간 상담", "AI 분석", "프로필 링크", "mbtiju.com", "pf.kakao.com",
)
_GENERIC_REPLIES = {"고마워", "고맙다", "맞아", "공감해", "인정", "ㅇㅈ", "감사해", "좋아", "그러게"}


class GeneratedReaderReply(BaseModel):
    reply_text: str = Field(
        ...,
        description="독자 댓글에 대한 짧은 반말 답글(1~2줄, 140자 이내). 이모지/한자/해시태그/URL/홍보 금지. 단순 감사 금지, 독자 MBTI나 상황에 맞는 한 줄 해석 + 가벼운 대화 이어가기.",
    )


def load_replied_ids(state_path: Optional[Path] = None) -> Set[str]:
    path = state_path or STATE_FILE
    if not path.is_file():
        return set()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return {str(x) for x in data if x}
        if isinstance(data, dict) and isinstance(data.get("replied_ids"), list):
            return {str(x) for x in data["replied_ids"] if x}
    except Exception:
        pass
    return set()


def save_replied_ids(replied_ids: Set[str], state_path: Optional[Path] = None) -> None:
    path = state_path or STATE_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    # 최근 2,000개만 유지해 파일 비대화 방지
    ordered = sorted(str(x) for x in replied_ids if x)[-2000:]
    payload = {
        "updated_at": datetime.datetime.utcnow().isoformat() + "Z",
        "replied_ids": ordered,
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def _parse_iso_dt(ts_str: str) -> Optional[datetime.datetime]:
    raw = (ts_str or "").strip()
    if not raw:
        return None
    try:
        return datetime.datetime.fromisoformat(raw.replace("+0000", "+00:00").replace("Z", "+00:00"))
    except ValueError:
        return None


def _is_spam_or_unsafe_comment(text: str) -> bool:
    t = (text or "").strip()
    if not t or len(t) < 2:
        return True
    if _URL_RE.search(t):
        return True
    low = t.lower()
    if any(k in low for k in _SPAM_KEYWORDS):
        return True
    return False


def find_unanswered_replies(
    days: int = 7,
    max_posts: int = 25,
    max_replies: int = 15,
    replied_ids: Optional[Set[str]] = None,
    now_utc: Optional[datetime.datetime] = None,
    recent_posts_fn: Callable[..., List[Dict[str, Any]]] = get_recent_threads,
    replies_fn: Callable[..., List[Dict[str, Any]]] = get_thread_replies,
) -> List[Dict[str, Any]]:
    """최근 days일 이내 게시물에서 미응답 독자 답글 목록을 반환합니다."""
    now = now_utc or datetime.datetime.now(datetime.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=datetime.timezone.utc)
    cutoff = now - datetime.timedelta(days=max(1, int(days)))
    seen = set(replied_ids or set())

    posts = recent_posts_fn(limit=max_posts)
    targets: List[Dict[str, Any]] = []
    for post in posts:
        if len(targets) >= max_replies:
            break
        post_id = str(post.get("id") or "").strip()
        if not post_id:
            continue
        ts = _parse_iso_dt(post.get("timestamp", ""))
        if ts is not None and ts < cutoff:
            continue
        replies = replies_fn(post_id)
        for rep in replies:
            if len(targets) >= max_replies:
                break
            rid = str(rep.get("id") or "").strip()
            if not rid or rid in seen:
                continue
            if rep.get("is_reply_owned_by_me"):
                continue
            if (rep.get("hide_status") or "").upper() == "HIDDEN":
                continue
            text = (rep.get("text") or "").strip()
            if _is_spam_or_unsafe_comment(text):
                continue
            # 이미 내가 이 댓글 아래에 답글을 달았는지 확인
            if rep.get("has_replies"):
                sub_replies = replies_fn(rid)
                if any(sub.get("is_reply_owned_by_me") for sub in sub_replies):
                    seen.add(rid)
                    continue
            targets.append({
                "post_id": post_id,
                "post_text": (post.get("text") or "").strip(),
                "post_permalink": (post.get("permalink") or "").strip(),
                "reply_id": rid,
                "reply_username": (rep.get("username") or "").strip(),
                "reply_text": text,
                "reply_timestamp": (rep.get("timestamp") or "").strip(),
            })
    return targets


def sanitize_generated_reply(text: str) -> str:
    """이모지/한자/URL/해시태그/마크다운 제거 + 반말 보정 + 140자 제한."""
    raw = (text or "").strip()
    if not raw:
        return ""
    cleaned = _URL_RE.sub("", raw)
    cleaned = re.sub(r"\s?\([一-鿿\s,·]+\)", "", cleaned)
    cleaned = _HANJA_RE.sub("", cleaned)
    cleaned = re.sub(r"#\S+", "", cleaned)
    cleaned = _clean_post(cleaned)
    cleaned = re.sub(r"\n{2,}", "\n", cleaned).strip()
    if len(cleaned) > MAX_REPLY_LEN:
        cut = cleaned[:MAX_REPLY_LEN]
        for sep in ("\n", ". ", "? ", "!", " "):
            idx = cut.rfind(sep)
            if idx >= MAX_REPLY_LEN * 0.6:
                cleaned = cut[:idx].strip()
                break
        else:
            cleaned = cut.strip()
    return cleaned


def validate_generated_reply(text: str) -> str:
    """문제 없으면 '', 부적합하면 사유 문자열 반환."""
    if not text:
        return "너무 짧음"
    norm = re.sub(r"[\s.!?,~]+", "", text)
    if norm in _GENERIC_REPLIES:
        return "단순 감사/추임새"
    if len(text) < 6:
        return "너무 짧음"
    if _URL_RE.search(text):
        return "URL 포함"
    if _HANJA_RE.search(text):
        return "한자 포함"
    if "#" in text:
        return "해시태그 포함"
    if _has_polite_ending([text]):
        return "존댓말 포함"
    if re.search(r"\d[\d,]*\s*원", text):
        return "가격 표기 포함"
    for bw in _BANNED_OUTPUT_PHRASES:
        if bw.lower() in text.lower():
            return f"금지어 포함({bw})"
    return ""


def _default_llm_generate(system_prompt: str, user_prompt: str) -> GeneratedReaderReply:
    from pipeline.script_gen import _generate_json_gemini, _generate_json_openai

    model_name = os.getenv("THREADS_REPLY_MODEL") or os.getenv("THREADS_REFILL_MODEL") or DEFAULT_THREADS_MODEL
    try:
        res = _generate_json_gemini(system_prompt, user_prompt, GeneratedReaderReply, 0.7, model_name)
        return res if isinstance(res, GeneratedReaderReply) else GeneratedReaderReply.model_validate(res)
    except Exception as e:
        print(f"[REPLY-BOT][WARN] Gemini({model_name}) 실패 → OpenAI 폴백: {str(e)[:150]}")
        oa_model = os.getenv("THREADS_OPENAI_MODEL") or "gpt-5.5"
        res = _generate_json_openai(system_prompt, user_prompt, GeneratedReaderReply, 0.7, oa_model)
        return res if isinstance(res, GeneratedReaderReply) else GeneratedReaderReply.model_validate(res)


def generate_reader_reply(
    post_text: str,
    reader_comment: str,
    llm_fn: Optional[Callable[[str, str], GeneratedReaderReply]] = None,
) -> str:
    """원문과 독자 댓글에 맞는 1~2줄 반말 답글 생성. 실패/부적합 시 빈 문자열 반환."""
    system_prompt = (
        "너는 Threads @mbti_ju 계정의 운영자다. 독자 댓글에 직접 답글을 단다.\n"
        "절대 규칙:\n"
        "1. 100% 반말(음슴체/친근한 구어체 반말). 존댓말(~해요/~어요/~입니다/~세요) 단 한 글자도 금지.\n"
        "2. 1~2줄, 140자 이내로 짧고 날카롭게.\n"
        "3. 이모지 0개, 한자 0개, 해시태그 0개, URL/링크/가격/서비스 홍보('프로필 링크' 등) 절대 금지.\n"
        "4. '고마워', '맞아', '공감해' 같은 단순 감사 금지.\n"
        "5. 독자가 적은 MBTI나 상황에 맞는 짧은 해석 한 줄 + 가벼운 대화 이어가기 질문/리액션으로 답해라."
    )
    user_prompt = (
        f"[내 원문]\n{(post_text or '')[:450]}\n\n"
        f"[독자 댓글]\n{(reader_comment or '')[:280]}\n\n"
        "위 댓글에 달 자연스러운 반말 답글 1개를 JSON으로 작성해라."
    )
    caller = llm_fn or _default_llm_generate
    for attempt in range(2):
        try:
            res = caller(system_prompt, user_prompt)
            raw = res.reply_text if isinstance(res, GeneratedReaderReply) else str(res)
        except Exception as e:
            print(f"[REPLY-BOT][WARN] 답글 생성 오류({attempt + 1}/2): {e}")
            continue
        cleaned = sanitize_generated_reply(raw)
        err = validate_generated_reply(cleaned)
        if not err:
            return cleaned
        print(f"[REPLY-BOT][WARN] 답글 검증 실패({attempt + 1}/2): {err}")
    return ""


def _tg_notify(text: str) -> None:
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.getenv("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat_id:
        return
    try:
        requests.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat_id, "text": text[:4000], "parse_mode": "HTML"},
            timeout=10,
        )
    except Exception as e:
        print(f"[REPLY-BOT][WARN] 텔레그램 발송 실패: {e}")


def run_responder(
    days: int = 7,
    max_replies: int = 15,
    dry_run: bool = False,
    telegram: bool = False,
    llm_fn: Optional[Callable[[str, str], GeneratedReaderReply]] = None,
) -> Dict[str, Any]:
    replied_ids = load_replied_ids()
    targets = find_unanswered_replies(
        days=days,
        max_replies=max_replies,
        replied_ids=replied_ids,
    )
    print(f"[REPLY-BOT] 최근 {days}일 내 미응답 독자 댓글 후보: {len(targets)}건 (dry_run={dry_run})")
    results: List[Dict[str, Any]] = []
    sent_count = 0

    for idx, t in enumerate(targets, 1):
        reply_text = generate_reader_reply(t["post_text"], t["reply_text"], llm_fn=llm_fn)
        if not reply_text:
            print(f"  [{idx}/{len(targets)}] 스킵 (답글 생성 실패): {t['reply_id']}")
            continue
        print(f"  [{idx}/{len(targets)}] @{t['reply_username'] or 'user'} 댓글: {t['reply_text'][:60]}")
        print(f"      -> 답글 초안: {reply_text.replace(chr(10), ' / ')}")
        entry = {
            "reply_id": t["reply_id"],
            "username": t["reply_username"],
            "comment": t["reply_text"],
            "answer": reply_text,
            "post_permalink": t["post_permalink"],
            "status": "dry_run" if dry_run else "pending",
        }
        if not dry_run:
            if sent_count > 0:
                time.sleep(3)
            pub = publish_text_to_threads(reply_text, reply_to_id=t["reply_id"])
            if "error" in pub:
                entry["status"] = f"error: {pub['error']}"
                print(f"      -> ❌ 게시 실패: {pub['error']}")
            else:
                entry["status"] = "sent"
                entry["published_id"] = pub.get("id", "")
                sent_count += 1
                replied_ids.add(t["reply_id"])
                save_replied_ids(replied_ids)
        results.append(entry)

    if telegram and not dry_run and sent_count > 0:
        lines = [f"💬 <b>[Threads 독자 답글 자동응답 완료]</b> ({sent_count}건)"]
        for r in results:
            if r["status"] == "sent":
                lines.append(f"• <i>{html.escape(r['comment'][:40])}</i>\n  → {html.escape(r['answer'][:70])}")
        _tg_notify("\n".join(lines))

    return {"candidates": len(targets), "sent": sent_count, "dry_run": dry_run, "results": results}


def main() -> None:
    ap = argparse.ArgumentParser(description="Threads 미응답 독자 답글 자동응답기")
    ap.add_argument("--days", type=int, default=7, help="조회 범위(일, 기본 7일)")
    ap.add_argument("--max-replies", type=int, default=15, help="1회 최대 답글 수 (기본 15)")
    ap.add_argument("--dry-run", action="store_true", help="실제 게시하지 않고 초안 미리보기만 출력")
    ap.add_argument("--telegram", action="store_true", help="실제 발송 시 텔레그램 요약 알림")
    args = ap.parse_args()

    run_responder(
        days=args.days,
        max_replies=args.max_replies,
        dry_run=args.dry_run,
        telegram=args.telegram,
    )


if __name__ == "__main__":
    main()
