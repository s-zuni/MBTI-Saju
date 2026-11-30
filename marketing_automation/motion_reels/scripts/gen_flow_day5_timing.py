"""
Generate 6 blocky voxel 3D character animation clips via Google Flow (new project)
for today's Day 5 topic: day5_timing ("성격은 그대로인데 왜 매년 운이 다를까? / 바뀌는 인생 타이밍")
following motion_reels/AGENT_PROMPT.md.
Saves to motion_reels/public/flow/day5_timing/scene_01.mp4 .. scene_06.mp4
and extracts a mid-frame keyframe for visual inspection.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)

SCRIPT_DIR = Path(__file__).resolve().parent
MOTION_ROOT = SCRIPT_DIR.parent
MA_ROOT = MOTION_ROOT.parent
REPO_ROOT = MA_ROOT.parent
LAB_DIR = REPO_ROOT / "shorts_generator" / "experiment_lab"

for p in (str(MA_ROOT), str(LAB_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from utils.ffmpeg_check import get_ffmpeg_path
import experiment_runner as er

STYLE_SUFFIX = (
    "blocky voxel 3D animation, cubic characters with square heads, soft warm cinematic lighting, "
    "charming toy-like miniature diorama textures, vertical 9:16 composition, main subject centered in the middle third, "
    "zero speech, ambient sound only, no text, no letters, no subtitles, no logos, no watermarks"
)

HERO = "an adorable cubic voxel character with soft sky-blue blocky hair and a light-blue hoodie"

CLIPS = [
    {
        "id": "01",
        "name": "rain_freeze_hook",
        "prompt": (
            f"{HERO} stands in the middle of a cozy rain-slicked neon Seoul voxel alley at midnight; "
            f"suddenly glowing crystal raindrops freeze completely still in midair around them as the character looks up "
            f"in puzzled wonder, gentle glowing reflections on wet blocks, slow cinematic camera push-in. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "02",
        "name": "hourglass_secret",
        "prompt": (
            f"{HERO} stands over a tranquil dark mirror-water voxel floor holding out both blocky hands as a luminous golden "
            f"voxel hourglass floats in midair before them; sparkling golden sand blocks drift upward defying gravity, "
            f"soft magical warm glow illuminating their face, smooth slow camera push-in. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "03",
        "name": "four_seasons_mbti_saju",
        "prompt": (
            f"{HERO} stands cheerfully on a scenic miniature voxel hill looking out at the horizon while the sky and floating clouds "
            f"smoothly transform through vivid pastel seasons — drifting pink cherry blossom cubes, bright golden sunbeams, "
            f"warm autumn leaves, and gentle glowing snowflakes — dreamy gentle camera orbit. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "04",
        "name": "winter_wait",
        "prompt": (
            f"{HERO} wearing a cozy knit scarf sits quietly on a snow-dusted voxel hill under a tranquil indigo winter twilight sky, "
            f"gently cupping their blocky hands around a tiny sleeping green voxel sprout in the snow as soft snowflakes drift down, "
            f"calm contemplative slow camera push-in. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "05",
        "name": "spring_bloom_move",
        "prompt": (
            f"Warm golden sunrise breaks brightly over a lush pastel voxel hill; the tiny sprout beside {HERO} bursts upward "
            f"into glowing golden voxel flowers and floating light sparkles as the character jumps joyfully and raises both arms "
            f"with a huge happy smile, uplifting smooth camera push-in. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "06",
        "name": "share_friends_sky",
        "prompt": (
            f"{HERO} smiles brightly under a clear sunny pastel voxel sky with fluffy cubic clouds, happily launching a glowing "
            f"golden paper airplane toward two smiling cubic voxel friends (one in a yellow hoodie, one in a green sweater) "
            f"who wave excitedly amid drifting sparkles, warm joyful camera push-in. {STYLE_SUFFIX}"
        ),
    },
]


def main():
    from playwright.sync_api import sync_playwright

    out_dir = MOTION_ROOT / "public" / "flow" / "day5_timing"
    kf_dir = MOTION_ROOT / "out" / "flow_keyframes_day5"
    out_dir.mkdir(parents=True, exist_ok=True)
    kf_dir.mkdir(parents=True, exist_ok=True)

    ffmpeg_bin = get_ffmpeg_path() or "ffmpeg"
    manifest = {"reel_id": "day5_timing", "clips": [], "project_url": ""}

    only_ids = None
    if "--only" in sys.argv:
        idx = sys.argv.index("--only")
        only_ids = set(sys.argv[idx + 1:])

    existing_url_file = out_dir / "project_url.txt"
    reuse_url = existing_url_file.read_text(encoding="utf-8").strip() if (only_ids and existing_url_file.is_file()) else ""

    with sync_playwright() as p:
        context = er.launch_browser(p, headless=False)
        page = context.pages[0] if context.pages else context.new_page()
        try:
            if reuse_url:
                page.goto(reuse_url, wait_until="domcontentloaded", timeout=35_000)
                page.wait_for_timeout(4000)
                err = er.check_auth_or_captcha(page)
                if not err:
                    er.dismiss_modals(page)
            else:
                err = er.open_flow_new_project(page)
            if err:
                raise RuntimeError(f"Flow auth/captcha blocked: {err}")

            project_url = page.url
            existing_url_file.write_text(project_url, encoding="utf-8")
            manifest["project_url"] = project_url
            print(f"[FLOW-DAY5] Active New Project URL: {project_url}")

            for clip in CLIPS:
                cid = clip["id"]
                if only_ids and cid not in only_ids:
                    continue
                out_mp4 = out_dir / f"scene_{cid}.mp4"
                t0 = time.time()
                print(f"\n[FLOW-DAY5] Generating clip {cid} ({clip['name']}) -> {out_mp4.name} ...")
                er.ensure_prompt_box_visible(page)
                er.configure_video_settings(page)

                input_box = None
                for sel in ("[role='textbox'][aria-label*='무엇을']", "[contenteditable='true']", "textarea"):
                    loc = page.locator(sel).last
                    if loc.count() > 0 and loc.is_visible():
                        input_box = loc
                        break
                if input_box is None:
                    raise RuntimeError("Prompt input box not found.")

                before_srcs = er.collect_canvas_media(page)
                input_box.click()
                page.wait_for_timeout(300)
                page.keyboard.press("Control+A")
                page.keyboard.press("Backspace")
                input_box.fill(clip["prompt"])
                page.wait_for_timeout(700)

                submit_btn = page.locator("button[aria-label='생성 시작'], button[aria-label*='생성']").last
                if submit_btn.count() > 0 and submit_btn.is_visible():
                    submit_btn.click()
                else:
                    input_box.press("Enter")

                page.wait_for_timeout(2500)
                for approve_text in ("항상 승인", "승인", "Always approve", "Approve"):
                    cand = page.get_by_text(approve_text, exact=False).first
                    try:
                        if cand.count() > 0 and cand.is_visible():
                            cand.click(timeout=2000)
                            page.wait_for_timeout(1200)
                            break
                    except Exception:
                        pass

                ok = er.wait_and_download_newest_video(
                    page, before_srcs, out_mp4, kf_dir, timeout_sec=240, tag=f"day5_{cid}"
                )
                elapsed = round(time.time() - t0, 1)
                if not ok:
                    print(f"[FLOW-DAY5][WARN] Clip {cid} failed after {elapsed}s")
                    manifest["clips"].append({"id": cid, "name": clip["name"], "status": "failed", "elapsed_s": elapsed})
                    continue

                dur = er.probe_dur(ffmpeg_bin, out_mp4)
                kf_path = kf_dir / f"kf_{cid}.jpg"
                subprocess.run(
                    [ffmpeg_bin, "-y", "-ss", f"{min(3.5, dur * 0.45):.2f}", "-i", str(out_mp4), "-frames:v", "1", "-q:v", "2", str(kf_path)],
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                )
                print(f"[FLOW-DAY5] Clip {cid} OK ({dur:.2f}s, {out_mp4.stat().st_size // 1024} KB, {elapsed}s) -> {kf_path.name}")
                manifest["clips"].append({
                    "id": cid,
                    "name": clip["name"],
                    "file": str(out_mp4),
                    "keyframe": str(kf_path),
                    "duration_s": round(dur, 2),
                    "size_kb": out_mp4.stat().st_size // 1024,
                    "elapsed_s": elapsed,
                    "status": "ok",
                })
        finally:
            context.close()

    (out_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[FLOW-DAY5] Done! Saved manifest -> {out_dir / 'manifest.json'}")


if __name__ == "__main__":
    main()
