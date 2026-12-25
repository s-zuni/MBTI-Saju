"""
X(트위터) API v2 자동 발행 모듈 (무료 티어 월 500포스트 지원, 추가 라이브러리 없음).
- 표준 라이브러리(hmac, hashlib, urllib.parse, base64, secrets)로 OAuth 1.0a HMAC-SHA1 서명 생성.
- 한글 가중치(280 weight 한도)를 고려해 130자 단위로 안전하게 타래 분할 발행.
- utm_source=threads -> utm_source=x_twitter 자동 치환.
- 환경변수 미설정 시 예외 없이 skipped 반환.
"""
from __future__ import annotations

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

X_TWEETS_URL = "https://api.twitter.com/2/tweets"


def is_x_configured() -> bool:
    return all(
        os.getenv(k, "").strip()
        for k in ("X_API_KEY", "X_API_SECRET", "X_ACCESS_TOKEN", "X_ACCESS_TOKEN_SECRET")
    )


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
                buf = line[:120]
        cur = buf

    if cur:
        chunks.append(cur)
    return chunks


def publish_x_thread(posts: List[str]) -> Dict[str, Any]:
    """Threads 포스트 배열을 X 타래로 발행한다. 시크릿 미설정 시 skipped 반환."""
    if not is_x_configured():
        print("[X] X API 시크릿 미설정 — 동시 발행을 건너뜁니다.")
        return {"skipped": True}

    consumer_key = os.getenv("X_API_KEY", "").strip()
    consumer_secret = os.getenv("X_API_SECRET", "").strip()
    access_token = os.getenv("X_ACCESS_TOKEN", "").strip()
    access_token_secret = os.getenv("X_ACCESS_TOKEN_SECRET", "").strip()

    x_chunks: List[str] = []
    for p in posts:
        x_chunks.extend(split_for_x(p))

    if not x_chunks:
        return {"skipped": True, "reason": "empty"}

    reply_to_id: Optional[str] = None
    tweet_ids: List[str] = []

    for idx, chunk in enumerate(x_chunks, 1):
        payload: Dict[str, Any] = {"text": chunk}
        if reply_to_id:
            payload["reply"] = {"in_reply_to_tweet_id": reply_to_id}

        auth_header = _build_oauth1_header(
            "POST",
            X_TWEETS_URL,
            consumer_key,
            consumer_secret,
            access_token,
            access_token_secret,
        )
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
    print(f"[X] 타래 {len(tweet_ids)}건 동시 발행 완료: {url}")
    return {"success": True, "tweet_ids": tweet_ids, "url": url}
