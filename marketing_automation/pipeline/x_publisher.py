"""
X(트위터) API v2 자동 발행 모듈 (https://docs.x.com/make-your-first-request 기준).
- 엔드포인트: https://api.x.com/2/tweets
- 인증 방식(자동 감지):
  1) OAuth 1.0a User Context (권장: 만료 없음): X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET
     (표준 라이브러리 hmac, hashlib, urllib.parse, base64, secrets 로 HMAC-SHA1 서명)
  2) OAuth 2.0 User Context (PKCE 발급 토큰): X_USER_ACCESS_TOKEN
- 한글 가중치(280 weight 한도)를 고려해 260 weight 단위로 안전하게 타래 분할 발행.
- utm_source=threads -> utm_source=x_twitter 자동 치환.
- 환경변수 미설정 시 예외 없이 skipped 반환.

로컬 단독 테스트:
  python -m pipeline.x_publisher --dry-run --text "테스트 본문"
  python -m pipeline.x_publisher --text "실제 발행 테스트"
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import os
import re
import secrets
import time
import urllib.parse
from typing import Any, Dict, List, Optional

import requests

X_TWEETS_URL = "https://api.x.com/2/tweets"


def get_x_auth_mode() -> Optional[str]:
    """설정된 X 인증 모드를 반환 ('oauth1' | 'oauth2' | None)."""
    if all(
        os.getenv(k, "").strip()
        for k in ("X_API_KEY", "X_API_SECRET", "X_ACCESS_TOKEN", "X_ACCESS_TOKEN_SECRET")
    ):
        return "oauth1"
    if os.getenv("X_USER_ACCESS_TOKEN", "").strip():
        return "oauth2"
    return None


def is_x_configured() -> bool:
    return get_x_auth_mode() is not None


def _pct(value: str) -> str:
    return urllib.parse.quote(str(value), safe="~")


def _build_oauth1_header(
    method: str,
    url: str,
    consumer_key: str,
    consumer_secret: str,
    access_token: str,
    access_token_secret: str,
) -> str:
    oauth_params = {
        "oauth_consumer_key": consumer_key,
        "oauth_nonce": secrets.token_hex(16),
        "oauth_signature_method": "HMAC-SHA1",
        "oauth_timestamp": str(int(time.time())),
        "oauth_token": access_token,
        "oauth_version": "1.0",
    }
    param_str = "&".join(f"{_pct(k)}={_pct(v)}" for k, v in sorted(oauth_params.items()))
    base_str = "&".join([method.upper(), _pct(url), _pct(param_str)])
    signing_key = f"{_pct(consumer_secret)}&{_pct(access_token_secret)}"
    digest = hmac.new(signing_key.encode("utf-8"), base_str.encode("utf-8"), hashlib.sha1).digest()
    oauth_params["oauth_signature"] = base64.b64encode(digest).decode("ascii")
    header_parts = ", ".join(f'{_pct(k)}="{_pct(v)}"' for k, v in sorted(oauth_params.items()))
    return f"OAuth {header_parts}"


def rewrite_utm_for_x(text: str) -> str:
    return re.sub(r"utm_source=threads\b", "utm_source=x_twitter", text)


def _weighted_len(text: str) -> int:
    """X 기준 근사 가중치: URL은 23, ASCII는 1, 한글/CJK/이모지는 2."""
    total = 0
    for token in re.split(r"(https?://\S+)", text):
        if not token:
            continue
        if token.startswith("http://") or token.startswith("https://"):
            total += 23
        else:
            for ch in token:
                total += 1 if ord(ch) < 128 else 2
    return total


def _split_long_line(line: str, max_weight: int) -> List[str]:
    """문장부호 없이 긴 단일 줄을 단어/가중치 기준으로 손실 없이 분할."""
    parts: List[str] = []
    words = line.split(" ")
    buf = ""
    for w in words:
        cand = f"{buf} {w}".strip() if buf else w
        if _weighted_len(cand) <= max_weight:
            buf = cand
            continue
        if buf:
            parts.append(buf)
            buf = ""
        if _weighted_len(w) <= max_weight:
            buf = w
            continue
        # 띄어쓰기도 없는 초장문 토큰(URL 외)은 문자 단위로 분할
        sub = ""
        for ch in w:
            scand = sub + ch
            if _weighted_len(scand) <= max_weight:
                sub = scand
            else:
                if sub:
                    parts.append(sub)
                sub = ch
        buf = sub
    if buf:
        parts.append(buf)
    return parts


def split_for_x(text: str, max_weight: int = 260) -> List[str]:
    clean = rewrite_utm_for_x(text.strip())
    if not clean:
        return []
    if _weighted_len(clean) <= max_weight:
        return [clean]

    paragraphs = [p.strip() for p in re.split(r"\n{2,}", clean) if p.strip()]
    chunks: List[str] = []
    cur = ""

    for p in paragraphs:
        candidate = f"{cur}\n\n{p}" if cur else p
        if _weighted_len(candidate) <= max_weight:
            cur = candidate
            continue
        if cur:
            chunks.append(cur)
            cur = ""
        if _weighted_len(p) <= max_weight:
            cur = p
            continue
        # 단일 문단이 길면 줄/문장 단위로 분할
        buf = ""
        for line in re.split(r"(?<=[.?!…])\s+|\n+", p):
            line = line.strip()
            if not line:
                continue
            cand = f"{buf} {line}".strip() if buf else line
            if _weighted_len(cand) <= max_weight:
                buf = cand
            else:
                if buf:
                    chunks.append(buf)
                    buf = ""
                if _weighted_len(line) <= max_weight:
                    buf = line
                else:
                    sub_parts = _split_long_line(line, max_weight)
                    chunks.extend(sub_parts[:-1])
                    buf = sub_parts[-1] if sub_parts else ""
        cur = buf

    if cur:
        chunks.append(cur)
    return chunks


def _build_auth_header(mode: str) -> str:
    if mode == "oauth2":
        token = os.getenv("X_USER_ACCESS_TOKEN", "").strip()
        return f"Bearer {token}"
    return _build_oauth1_header(
        "POST",
        X_TWEETS_URL,
        os.getenv("X_API_KEY", "").strip(),
        os.getenv("X_API_SECRET", "").strip(),
        os.getenv("X_ACCESS_TOKEN", "").strip(),
        os.getenv("X_ACCESS_TOKEN_SECRET", "").strip(),
    )


def publish_x_thread(posts: List[str], dry_run: bool = False) -> Dict[str, Any]:
    """Threads 포스트 배열을 X 타래로 발행한다. 시크릿 미설정 시 skipped 반환."""
    mode = get_x_auth_mode()
    if not dry_run and not mode:
        print("[X] X API 시크릿 미설정 — 동시 발행을 건너뜁니다.")
        return {"skipped": True}

    x_chunks: List[str] = []
    for p in posts:
        x_chunks.extend(split_for_x(p))

    if not x_chunks:
        return {"skipped": True, "reason": "empty"}

    if dry_run:
        print(f"[X][DRY-RUN] auth_mode={mode or 'none'}, 타래 {len(x_chunks)}건 분할 미리보기:")
        for idx, chunk in enumerate(x_chunks, 1):
            print(f"  [{idx}/{len(x_chunks)}] (weight={_weighted_len(chunk)}) {chunk}")
        return {"dry_run": True, "auth_mode": mode, "chunks": x_chunks}

    reply_to_id: Optional[str] = None
    tweet_ids: List[str] = []

    for idx, chunk in enumerate(x_chunks, 1):
        payload: Dict[str, Any] = {"text": chunk}
        if reply_to_id:
            payload["reply"] = {"in_reply_to_tweet_id": reply_to_id}

        auth_header = _build_auth_header(mode or "oauth1")
        try:
            res = requests.post(
                X_TWEETS_URL,
                json=payload,
                headers={"Authorization": auth_header, "Content-Type": "application/json"},
                timeout=15,
            )
            data = res.json() if res.content else {}
            if not res.ok:
                print(f"[X][WARN] {idx}/{len(x_chunks)}번째 트윗 실패 ({res.status_code}): {data}")
                return {"error": data or f"HTTP {res.status_code}", "tweet_ids": tweet_ids}
            tid = str(data.get("data", {}).get("id", "")).strip()
            if tid:
                tweet_ids.append(tid)
                reply_to_id = tid
        except Exception as exc:
            print(f"[X][WARN] 요청 예외: {exc}")
            return {"error": str(exc), "tweet_ids": tweet_ids}

    first_id = tweet_ids[0] if tweet_ids else ""
    url = f"https://x.com/i/web/status/{first_id}" if first_id else ""
    print(f"[X] 타래 {len(tweet_ids)}건 동시 발행 완료 ({mode}): {url}")
    return {"success": True, "auth_mode": mode, "tweet_ids": tweet_ids, "url": url}


def main() -> None:
    parser = argparse.ArgumentParser(description="X API v2 자동 발행기 (https://api.x.com/2/tweets)")
    parser.add_argument("--text", action="append", default=[], help="발행할 포스트 텍스트 (여러 번 지정 시 타래)")
    parser.add_argument("--dry-run", action="store_true", help="실제 호출 없이 분할/UTM/인증 모드만 점검")
    args = parser.parse_args()

    posts = args.text or [
        "2027 정미년 운세 미리보기 테스트입니다. 무료 만세력 확인: https://www.mbtiju.com/wiki/2027-eulmok?utm_source=threads"
    ]
    result = publish_x_thread(posts, dry_run=args.dry_run)
    if result.get("error"):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
