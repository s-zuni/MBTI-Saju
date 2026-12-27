"""네이버 스마트에디터에 원고를 입력하고 '임시저장'까지만 하는 로컬 PoC. 발행은 하지 않는다.

- 로컬 PC 전용(GitHub Actions 클라우드 IP에서 로그인하면 보안 차단 가능성이 높다).
- 로그인·캡차·2단계 인증은 사람이 직접 한다(--login). 세션만 data/naver_state.json에 저장한다.
- 캡차/보안확인 화면이 보이면 우회하지 않고 즉시 중단한다.

사용법:
    python -m pipeline.naver_blog_draft_poster --login            # 최초 1회: 창이 뜨면 직접 로그인
    python -m pipeline.naver_blog_draft_poster                    # 가장 최근 원고를 임시저장
    python -m pipeline.naver_blog_draft_poster --dir assets/output/naver_blog/2026-12-19_xxx
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv()

OUT_ROOT = PROJECT_ROOT / "assets" / "output" / "naver_blog"
STATE_PATH = PROJECT_ROOT / "data" / "naver_state.json"
BLOG_ID = os.getenv("NAVER_BLOG_ID", "")
WRITE_URL = f"https://blog.naver.com/{BLOG_ID}?Redirect=Write" if BLOG_ID else ""
SHOT_DIR = PROJECT_ROOT / "assets" / "output" / "naver_blog" / "_debug"


def latest_post_dir() -> Path:
    dirs = sorted(p for p in OUT_ROOT.glob("20*_*") if (p / "post.html").exists())
    if not dirs:
        raise SystemExit("원고 폴더가 없습니다. 먼저 naver_blog_runner를 실행하세요.")
    return dirs[-1]


def login() -> None:
    from playwright.sync_api import sync_playwright

    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=False)
        ctx = browser.new_context()
        page = ctx.new_page()
        page.goto("https://nid.naver.com/nidlogin.login")
        input("브라우저에서 직접 로그인(캡차/2단계 포함)을 마친 뒤 여기서 Enter를 누르세요: ")
        ctx.storage_state(path=str(STATE_PATH))
        browser.close()
    print(f"세션 저장: {STATE_PATH}")


def _blocked(page) -> bool:
    url = page.url
    return "nidlogin" in url or "captcha" in url.lower() or "deviceConfirm" in url


def _shot(page, name: str) -> None:
    try:
        if page.is_closed():
            return
        SHOT_DIR.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOT_DIR / f"{name}.png"), full_page=True)
    except Exception:  # noqa: BLE001
        pass


def _prepare_publish_drawer(frame, page, tags: list[str], publish_type: str, schedule_at: str) -> str:
    """발행 레이어를 열어 태그와 예약 시각만 세팅하고, 최종 '발행' 버튼은 누르지 않는다(best-effort)."""
    notes = []
    try:
        pub_btn = frame.locator("button.publish_btn__m9KHH, button:has-text('발행')").first
        pub_btn.click(timeout=5000)
        page.wait_for_timeout(1200)
    except Exception as e:  # noqa: BLE001
        return f"발행 패널 열기 생략({str(e)[:60]})"

    # 태그 입력 시도
    if tags:
        try:
            tag_input = frame.locator("input#tag-input, input[placeholder*='태그']").first
            if tag_input.count():
                tag_input.click(timeout=3000)
                for t in tags[:10]:
                    tag_input.fill(t)
                    page.keyboard.press("Enter")
                    page.wait_for_timeout(150)
                notes.append(f"태그 {len(tags[:10])}개 입력")
        except Exception as e:  # noqa: BLE001
            notes.append(f"태그 입력 실패({str(e)[:40]})")

    # 예약 라디오/시간 설정 시도 (예약 슬롯일 때만)
    if "예약" in (publish_type or "") and schedule_at:
        try:
            parts = schedule_at.strip().split()
            date_str = parts[0] if parts else ""
            time_str = parts[1] if len(parts) > 1 else "19:30"
            hh, mm = (time_str.split(":") + ["00"])[:2]
            mm = f"{(int(mm) // 10) * 10:02d}"
            frame.locator("label[for='radio_time2'], label:has-text('예약')").first.click(timeout=4000)
            page.wait_for_timeout(600)
            date_inp = frame.locator("input[class*='input_date']").first
            if date_inp.count() and date_str:
                date_inp.evaluate("(el, v) => { el.removeAttribute('readonly'); el.value = v; el.dispatchEvent(new Event('change', {bubbles:true})); }", date_str.replace("-", ". "))
            hour_sel = frame.locator("select[class*='hour_option']").first
            min_sel = frame.locator("select[class*='minute_option']").first
            if hour_sel.count():
                hour_sel.select_option(hh)
            if min_sel.count():
                min_sel.select_option(mm)
            notes.append(f"예약 설정 시도({date_str} {hh}:{mm})")
        except Exception as e:  # noqa: BLE001
            notes.append(f"예약 시간 수동 확인 필요({str(e)[:50]})")

    return " / ".join(notes) if notes else "발행 패널 오픈"


def post_draft(
    post_dir: Path,
    headless: bool = False,
    keep_open: bool = False,
    publish_type: str = "즉시",
    schedule_at: str = "",
    open_publish_drawer: bool = False,
) -> bool:
    from playwright.sync_api import sync_playwright

    if not STATE_PATH.exists():
        raise SystemExit("세션이 없습니다. 먼저 --login 으로 로그인하세요.")
    if not WRITE_URL:
        raise SystemExit("환경변수 NAVER_BLOG_ID(블로그 아이디)를 설정하세요.")
    post = json.loads((post_dir / "post.json").read_text(encoding="utf-8"))
    body_html = (post_dir / "post.html").read_text(encoding="utf-8")
    thumb = post_dir / "thumbnail.jpg"
    title = str(post.get("title") or "")
    tags = [str(t).lstrip("#") for t in post.get("tags", [])][:10]

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=headless, args=["--remote-debugging-port=9222"] if keep_open else [])
        ctx = browser.new_context(storage_state=str(STATE_PATH),
                                  permissions=["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        try:
            page.goto(WRITE_URL, wait_until="domcontentloaded")
            page.wait_for_timeout(4000)
            if _blocked(page):
                print("❌ 로그인/보안확인 화면입니다. --login 으로 세션을 갱신하세요(우회하지 않고 중단).")
                return False
            # 스마트에디터 ONE은 iframe(mainFrame) 안에 있다.
            frame = page.frame(name="mainFrame") or page
            # "작성 중인 글이 있습니다" 팝업 → 취소(새 글로 시작). 팝업은 늦게 뜨고 frame/page 어디에든 있을 수 있다.
            for ctx_ in (page, frame):
                pop = ctx_.locator(".se-popup-alert-confirm button:has-text('취소')")
                try:
                    pop.first.wait_for(state="visible", timeout=8000)
                    pop.first.click()
                    page.wait_for_timeout(1000)
                    break
                except Exception:  # noqa: BLE001
                    continue
            help_btn = frame.locator("button.se-help-panel-close-button")
            if help_btn.count():
                help_btn.first.click()
            # 제목: 플레이스홀더가 있든(새 글) 없든(이어쓰기) 제목 영역을 클릭 → 전체선택 → 덮어쓰기
            title_area = frame.locator(".se-documentTitle .se-text-paragraph").first
            title_area.click()
            page.keyboard.press("Control+A")
            page.keyboard.type(title, delay=15)
            # 본문: 대표 이미지 → 도입부 → (소제목 → 카드 이미지 → 내용) 순으로 이어 붙인다.
            def paste_html(html_: str) -> None:
                try:  # 이미지 선택 오버레이가 클릭을 가로채면 키보드로만 문서 끝으로 이동
                    frame.locator(".se-text-paragraph").last.click(timeout=3000)
                except Exception:  # noqa: BLE001
                    pass
                page.keyboard.press("Control+End")
                page.evaluate(
                    """async (html) => {
                        const text = new DOMParser().parseFromString(html, 'text/html').body.innerText;
                        await navigator.clipboard.write([new ClipboardItem({
                            'text/html': new Blob([html], {type: 'text/html'}),
                            'text/plain': new Blob([text], {type: 'text/plain'})})]);
                    }""", html_)
                page.keyboard.press("Control+V")
                page.wait_for_timeout(1200)

            def upload_image(path: Path) -> None:
                if not path.exists():
                    return
                with page.expect_file_chooser() as fc:
                    frame.locator("button.se-image-toolbar-button").first.click()
                fc.value.set_files(str(path))
                try:  # 여러 장일 때만 뜨는 방식 선택 창
                    frame.get_by_text("개별사진").first.click(timeout=2500)
                except Exception:  # noqa: BLE001
                    pass
                page.wait_for_timeout(5000)  # 업로드 완료 대기(진행 중이면 저장이 거부됨)

            # 1) 대표 이미지 → 2) 본문 한 번에 붙여넣기 → 3) 각 소제목 아래에 카드 이미지 삽입
            page.keyboard.press("Enter")
            upload_image(thumb)
            paste_html(_extract_body(body_html))

            # 소제목: 24pt로 키우고, 그 아래 줄에 카드 이미지를 넣는다(문서 위→아래 순서).
            heads = [str(s.get("heading") or "").strip() for s in post.get("sections", [])]
            for n, h in enumerate(heads, 1):
                idx = frame.evaluate(
                    "(h)=>[...document.querySelectorAll('.se-text-paragraph')].findIndex(p=>p.innerText.trim()===h)", h)
                if idx < 0:
                    print(f"  [WARN] 소제목 못 찾음: {h}")
                    continue
                para = frame.locator(".se-text-paragraph").nth(idx)
                para.click()
                page.keyboard.press("Home")
                page.keyboard.press("Shift+End")
                frame.locator("button.se-font-size-code-toolbar-button").first.click()
                frame.locator("button.se-toolbar-option-font-size-code-fs24-button").first.click()
                page.keyboard.press("End")
                page.keyboard.press("Enter")
                upload_image(post_dir / f"section_{n}.jpg")

            # 텍스트만 왼쪽 정렬(에디터 기본이 가운데 정렬이라 읽기 불편). 이미지는 영향 없음.
            page.keyboard.press("Control+A")
            frame.locator("button.se-align-center-toolbar-button").first.click()
            frame.locator("button.se-toolbar-option-align-left-button").first.click()
            page.wait_for_timeout(500)

            # 임시저장(발행 아님)
            frame.locator("button.save_btn__bzc5B, button:has-text('저장')").first.click()
            page.wait_for_timeout(2000)
            page.keyboard.press('Control+Home')
            page.wait_for_timeout(500)
            drawer_note = ""
            if open_publish_drawer:
                drawer_note = _prepare_publish_drawer(frame, page, tags, publish_type, schedule_at)
                page.wait_for_timeout(600)
            _shot(page, post_dir.name)
            sched_info = f" [{publish_type} · {schedule_at}]" if schedule_at and "예약" in publish_type else f" [{publish_type}]"
            print(f"✅ 임시저장 완료{sched_info} (스크린샷: {SHOT_DIR / (post_dir.name + '.png')}). 태그 후보: {tags}")
            if drawer_note:
                print(f"   📌 발행 패널: {drawer_note} (최종 발행 버튼은 누르지 않음)")
            if keep_open:
                print("KEEP_OPEN: 브라우저를 열어 둡니다(CDP 9222). 창을 닫으면 정상 종료됩니다.", flush=True)
                while not page.is_closed():
                    try:
                        page.wait_for_timeout(1000)
                    except Exception:  # noqa: BLE001
                        break
            return True
        except Exception as e:  # noqa: BLE001
            _shot(page, f"{post_dir.name}_error")
            print(f"❌ 임시저장 실패(에디터 DOM 변경 가능성): {e}")
            return False
        finally:
            try:
                if not page.is_closed():
                    ctx.storage_state(path=str(STATE_PATH))
            except Exception:  # noqa: BLE001
                pass
            try:
                browser.close()
            except Exception:  # noqa: BLE001
                pass


def _readable(body: str) -> str:
    """가독성: 소제목은 큰 굵은 글씨+위 여백, 긴 문단은 2문장씩 끊고, 모두 왼쪽 정렬."""
    import re

    def head(m):
        return ('<p><br></p><p style="text-align:left"><b><span style="font-size:24px">'
                + m.group(1) + "</span></b></p>")

    body = re.sub(r"<h3>(.*?)</h3>", head, body, flags=re.S)

    def split_p(m):
        inner = m.group(1)
        if len(inner) < 110 or "<" in inner:
            return f'<p style="text-align:left">{inner}</p>'
        sents = re.split(r"(?<=[.?!])\s+", inner.strip())
        chunks = [" ".join(sents[k:k + 2]) for k in range(0, len(sents), 2)]
        return "".join(f'<p style="text-align:left">{c}</p><p><br></p>' for c in chunks)

    return re.sub(r"<p>(.*?)</p>", split_p, body, flags=re.S)


def _extract_body(page_html: str) -> str:
    """에디터에 붙여넣을 본문만 추출한다: 로컬 <img>(깨진 이미지 원인)·제목 h2·주석은 제거."""
    import re

    m = re.search(r"<body[^>]*>(.*?)</body>", page_html, re.S)
    body = m.group(1) if m else page_html
    body = re.sub(r"<!--.*?-->", "", body, flags=re.S)
    body = re.sub(r"<p>\s*<img[^>]*>\s*</p>|<img[^>]*>", "", body)
    body = re.sub(r"<h2>.*?</h2>", "", body, count=1, flags=re.S)  # 제목은 별도 입력
    return _readable(body.strip())

def _plan(page_html: str):
    """본문을 [('html', 조각), ('img', 소제목번호), ...] 순서로 나눈다."""
    import re

    m = re.search(r"<body[^>]*>(.*?)</body>", page_html, re.S)
    body = m.group(1) if m else page_html
    body = re.sub(r"<!--.*?-->", "", body, flags=re.S)
    body = re.sub(r"<p>\s*<img[^>]*>\s*</p>|<img[^>]*>", "", body)
    body = re.sub(r"<h2>.*?</h2>", "", body, count=1, flags=re.S)
    parts = re.split(r"(<h3>.*?</h3>)", body, flags=re.S)
    plan, n = [], 0
    for part in parts:
        if not part.strip():
            continue
        if part.startswith("<h3>"):
            n += 1
            plan.append(("html", _readable(part)))
            if "자주 묻는 질문" not in part:
                plan.append(("img", n))
        else:
            plan.append(("html", _readable(part.strip())))
    return plan


def main() -> None:
    ap = argparse.ArgumentParser(description="네이버 블로그 임시저장 PoC (발행 안 함)")
    ap.add_argument("--login", action="store_true", help="수동 로그인 후 세션 저장")
    ap.add_argument("--dir", default="", help="원고 폴더(기본: 가장 최근)")
    ap.add_argument("--headless", action="store_true")
    ap.add_argument("--keep-open", action="store_true", help="저장 후 브라우저를 닫지 않고 유지(CDP 9222)")
    ap.add_argument("--publish-type", default="즉시", help="즉시 | 예약")
    ap.add_argument("--schedule-at", default="", help="예약 시각 안내/설정(예: 2026-12-20 19:30)")
    ap.add_argument("--open-publish-drawer", action="store_true", help="저장 후 발행 패널을 열어 태그/예약만 세팅(발행 클릭 안 함)")
    args = ap.parse_args()
    if args.login:
        login()
        return
    d = Path(args.dir) if args.dir else latest_post_dir()
    ok = post_draft(
        d,
        headless=args.headless,
        keep_open=args.keep_open,
        publish_type=args.publish_type,
        schedule_at=args.schedule_at,
        open_publish_drawer=args.open_publish_drawer,
    )
    if ok:
        try:
            from pipeline.threads_runner import tg_notify

            tg_notify(f"📝 <b>[네이버 임시저장 완료]</b>\n{d.name}\n블로그 '임시저장 글'에서 확인 후 직접 발행하세요.")
        except Exception as e:  # noqa: BLE001
            print(f"[WARN] 텔레그램 알림 실패: {e}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
