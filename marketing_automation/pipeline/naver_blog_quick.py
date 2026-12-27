"""네이버 블로그 짧은 원고(소제목 3개) + 복사 버튼 페이지 생성기. 게시·로그인 자동화는 하지 않는다.

    python -m pipeline.naver_blog_quick
결과: assets/output/naver_blog/quick/post.html  (브라우저로 열고 버튼으로 복사 → 스마트에디터 붙여넣기 → 임시저장)
"""
from __future__ import annotations

import html
from pathlib import Path

from pipeline.naver_blog_runner import DISCLAIMER, KAKAO_CHAT_URL, blog_url

OUT = Path(__file__).resolve().parent.parent / "assets" / "output" / "naver_blog" / "quick"

POST = {
    "title": "정미년 앞두고 내 3년 흐름 미리 보는 법",
    "intro": "새해가 다가오면 올해 마무리와 내년 준비가 동시에 궁금해지죠. 사주에서는 한 해만 보지 않고 앞뒤 3년을 이어서 봐요.",
    "sections": [
        {"heading": "한 해보다 3년을 보는 이유",
         "text": ["운은 한 해로 뚝 끊기지 않고 앞뒤 해와 이어져요. 지난 3년을 돌아보고 앞으로 3년을 같이 보면 흐름이 훨씬 또렷해져요."],
         "image": ("report-cover.jpg", "3년 심층 사주 리포트 표지 예시")},
        {"heading": "내년은 입춘부터 시작해요",
         "text": ["사주에서 새해는 1월 1일이 아니라 입춘(2월 초)부터예요. 2027년은 정미년이라 입춘을 기준으로 달라지는 흐름을 보게 돼요.",
                  "그래서 달력 새해보다 입춘 전후에 계획을 세우면 더 잘 맞아요."],
         "image": ("report-year.jpg", "연도별 흐름 페이지 예시")},
        {"heading": "월별로 쪼개서 보면 쉬워져요",
         "text": ["좋은 달과 조심할 달을 알면 중요한 결정을 미룰지 밀어붙일지 정하기 편해요. 단정이 아니라 준비 시점을 잡는 참고 자료로 쓰면 좋아요."],
         "image": ("report-map.jpg", "월별 흐름 지도 페이지 예시")},
    ],
    "outro": "내 일간이 뭔지부터 궁금하다면 생년월일만 넣고 무료 만세력부터 확인해 보세요. 3년 흐름을 자세히 보고 싶다면 아래 리포트를 참고하세요.",
    "tags": ["정미년운세", "3년사주", "사주리포트", "입춘", "사주", "신년운세", "MBTI", "자기이해"],
}
SAMPLE_NOTE = "※ 사진 속 리포트는 가상 인물의 샘플 예시입니다."


def build() -> Path:
    e = html.escape
    link = blog_url("premium")
    body, previews, n = [f"<p>{e(POST['intro'])}</p>"], [], 0
    for s in POST["sections"]:
        n += 1
        fn, alt = s["image"]
        body.append(f"<h3>{e(s['heading'])}</h3>")
        body.append(f'<p data-ph="1">[사진 {n}: {e(fn)} 삽입]</p>')
        body += [f"<p>{e(t)}</p>" for t in s["text"]]
        previews.append(f'<figure><img src="{e(fn)}" alt="{e(alt)}"><figcaption>사진 {n}: {e(fn)}</figcaption></figure>')
    body += [f"<p>{e(POST['outro'])}</p>",
             f'<p>👉 3년 심층 사주 리포트 보기<br><a href="{e(link)}">{e(link)}</a></p>',
             f'<p>👉 카카오톡 채널 1:1 상담<br><a href="{e(KAKAO_CHAT_URL)}">{e(KAKAO_CHAT_URL)}</a></p>',
             f"<p><small>{e(SAMPLE_NOTE)}<br>{e(DISCLAIMER)}</small></p>"]
    tags = " ".join("#" + t for t in POST["tags"])
    page = f"""<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>{e(POST['title'])}</title>
<style>body{{max-width:760px;margin:30px auto;font:16px/1.8 sans-serif;padding:0 16px}}button{{padding:10px 16px;margin:4px 6px 4px 0;font-size:15px;cursor:pointer}}
.box{{border:1px solid #ddd;border-radius:8px;padding:12px 16px;margin:16px 0}}figure{{display:inline-block;margin:6px;width:220px;vertical-align:top}}figure img{{width:100%}}
[data-ph]{{color:#c0392b;font-weight:bold}}#msg{{color:#2a7;min-height:1.5em}}</style></head><body>
<h2>네이버 블로그 원고 (복사용)</h2>
<div>순서: ① 제목 복사 → 에디터 제목칸 ② 본문 복사 → 본문 붙여넣기 ③ 빨간 [사진 n] 줄을 지우고 아래 사진을 끌어다 놓기 ④ 태그 복사 → 임시저장 (발행 X)</div>
<p><button onclick="cp('title')">① 제목 복사</button><button onclick="cp('body')">② 본문 복사</button><button onclick="cp('tags')">④ 태그 복사</button> <span id="msg"></span></p>
<div class="box"><b>제목</b><div id="title">{e(POST['title'])}</div></div>
<div class="box"><b>본문</b><div id="body">{''.join(body)}</div></div>
<div class="box"><b>태그</b><div id="tags">{e(tags)}</div></div>
<div class="box"><b>③ 삽입할 사진 (끌어다 놓기)</b><br>{''.join(previews)}</div>
<script>
async function cp(id){{const el=document.getElementById(id);let ok=true;
try{{if(id==='body'&&window.ClipboardItem){{await navigator.clipboard.write([new ClipboardItem({{'text/html':new Blob([el.innerHTML],{{type:'text/html'}}),'text/plain':new Blob([el.innerText],{{type:'text/plain'}})}})]);}}
else{{await navigator.clipboard.writeText(el.innerText);}}}}catch(x){{ok=false;const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r);ok=document.execCommand('copy');}}
document.getElementById('msg').textContent=ok?'복사됨: '+id:'복사 실패 - 직접 선택해 복사하세요';}}
</script></body></html>"""
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "post.html"
    path.write_text(page, encoding="utf-8")
    return path


if __name__ == "__main__":
    print(build())
