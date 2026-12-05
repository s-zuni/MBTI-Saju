"""이미 만들어 둔 릴스(mp4 + 캡션)를 재생성 없이 인스타/유튜브에 게시한다.

사용: python -m pipeline.publish_existing VIDEO CAPTION_TXT --title "제목" [--cover COVER.jpg] [--no-insta] [--no-youtube] [--youtube-schedule immediate|18:30]
      [--series whatif] [--variant '{"engine": "whatif", "model": "gpt-6-luna"}']
인스타 게시에 성공하면 insights.record_post로 게시 기록(published_posts)을 남긴다(훅 = 캡션 첫 줄).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("caption")
    ap.add_argument("--title", required=True)
    ap.add_argument("--cover")
    ap.add_argument("--no-insta", action="store_true")
    ap.add_argument("--no-youtube", action="store_true")
    ap.add_argument("--youtube-schedule", default="immediate")
    ap.add_argument("--series", default="manual", help="게시 기록 시리즈명 (예: whatif, whatif_world)")
    ap.add_argument("--variant", default="{}", help="게시 기록 variant JSON (성과 비교용)")
    args = ap.parse_args()

    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
    from pipeline import media_host
    from pipeline.cta import adapt_caption_for_youtube
    from pipeline.insights import record_post
    from pipeline.insta_publisher import publish_reel_to_instagram
    from pipeline.youtube_publisher import upload_shorts_to_youtube

    video = Path(args.video)
    caption = Path(args.caption).read_text(encoding="utf-8").strip()
    out: dict = {}
    if not args.no_insta:
        v = media_host.upload_public(video, kind="video", folder="reels_3d_voxel")
        c = media_host.upload_public(Path(args.cover), kind="image", folder="reels_3d_voxel_cover") if args.cover else {}
        out["instagram"] = (
            publish_reel_to_instagram(video_url=v["url"], caption=caption, cover_url=c.get("url"))
            if v.get("url") else {"error": v.get("error", "호스팅 업로드 실패")}
        )
        ig = out["instagram"]
        if ig.get("id"):
            hook = caption.splitlines()[0].strip()
            topic = args.title.replace("#Shorts", "").strip()
            variant = {"published_via": "publish_existing", "video": video.name, **json.loads(args.variant or "{}")}
            variant["youtube"] = not args.no_youtube
            record_post(ig["id"], "reel", series=args.series, topic=topic, title=topic, hook=hook,
                        permalink=ig.get("link", ""), variant=variant)
            print(f"[RECORD] published_posts 기록: {ig['id']} ({args.series})")
    if not args.no_youtube:
        try:
            out["youtube"] = upload_shorts_to_youtube(
                video_path=video, title=args.title,
                description=adapt_caption_for_youtube(caption),
                scheduled_time_kst=args.youtube_schedule,
            )
        except Exception as e:  # noqa: BLE001
            out["youtube"] = {"error": str(e)}
    print(json.dumps(out, ensure_ascii=False, default=str, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
