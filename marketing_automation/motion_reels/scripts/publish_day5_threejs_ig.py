"""
Upload Day5ThreeVoxelReel (day5_timing_threejs_test.mp4) with unified 3D voxel cover
(day5_threejs_cover.jpg, title: '사주와 MBTI의 진실') to Instagram Reels.
"""
import json
import sys
from pathlib import Path
from dotenv import load_dotenv

MOTION_ROOT = Path(__file__).resolve().parent.parent
MA_ROOT = MOTION_ROOT.parent
if str(MA_ROOT) not in sys.path:
    sys.path.insert(0, str(MA_ROOT))

# Load marketing_automation/.env explicitly (never print secrets)
load_dotenv(MA_ROOT / ".env", override=True)

from pipeline.media_host import upload_public
from pipeline.insta_publisher import publish_reel_to_instagram

CAPTION = """사주와 MBTI의 진실, 성격은 그대로인데 왜 매년 운이 다를까요?

MBTI가 변하지 않는 나의 기본 설계도라면,
사주는 그 설계도 위로 지나가는 계절과 날씨에 가까워요.

똑같은 씨앗도 겨울에 심으면 잠깐 멈춰 보이고,
봄바람이 불기 시작하면 작은 선택 하나도 술술 풀리거든요.

요즘 유독 막혀서 답답해하는 친구에게 공유해 주세요.
내 성격과 올해 타이밍은 프로필 링크에서 회원가입 없이 바로 무료 확인할 수 있어요.

#사주 #MBTI #사주MBTI"""


def main():
    video_path = MOTION_ROOT / "out" / "day5_timing_threejs_test.mp4"
    cover_path = MOTION_ROOT / "out" / "day5_threejs_cover.jpg"

    if not video_path.is_file():
        raise FileNotFoundError(f"Video not found: {video_path}")
    if not cover_path.is_file():
        raise FileNotFoundError(f"Cover not found: {cover_path}")

    print("[1/3] Uploading 3D voxel cover image to Cloudinary...")
    cov_res = upload_public(cover_path, kind="image", folder="insta_auto/threejs_voxel")
    if cov_res.get("error"):
        raise RuntimeError(f"Cover upload failed: {cov_res['error']}")
    cover_url = cov_res["url"]
    print(f"  OK cover_url={cover_url}")

    print("[2/3] Uploading 3D voxel reel video to Cloudinary...")
    vid_res = upload_public(video_path, kind="video", folder="insta_auto/threejs_voxel")
    if vid_res.get("error"):
        raise RuntimeError(f"Video upload failed: {vid_res['error']}")
    video_url = vid_res["url"]
    print(f"  OK video_url={video_url}")

    print("[3/3] Publishing Reel to Instagram with custom 3D voxel cover...")
    ig_res = publish_reel_to_instagram(
        video_url=video_url,
        caption=CAPTION,
        cover_url=cover_url,
    )
    out = {
        "video_path": str(video_path),
        "cover_path": str(cover_path),
        "video_url": video_url,
        "cover_url": cover_url,
        "instagram": ig_res,
    }
    out_path = MOTION_ROOT / "out" / "day5_threejs_ig_publish.json"
    out_path.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(out, ensure_ascii=False, indent=2))
    if ig_res.get("error"):
        sys.exit(1)


if __name__ == "__main__":
    main()
