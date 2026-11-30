"""
Generate 7 blocky voxel 3D character animation clips via Google Flow (new project)
for the byeonghwa_introvert test video following motion_reels/AGENT_PROMPT.md.
Saves to motion_reels/public/flow/byeonghwa_introvert/scene_01.mp4 .. scene_07.mp4
and extracts a mid-frame keyframe for visual/OCR inspection.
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

HERO = "an adorable cubic voxel character with bright orange blocky hair and a warm yellow hoodie"

CLIPS = [
    {
        "id": "01",
        "name": "cafe_hook",
        "prompt": (
            f"{HERO} sits in the center of a cozy wooden cafe table under glowing warm string lights, "
            f"laughing loudly and gesturing enthusiastically with two other cubic voxel friends (one in a green sweater, one in a blue hoodie), "
            f"then briefly lowers their shoulders with a subtle tired sigh as the camera slowly pushes in. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "02",
        "name": "sun_sky",
        "prompt": (
            f"{HERO} stands happily on a bright pastel voxel terrace under a clear blue sky while a huge glowing warm golden cubic sun "
            f"rises radiantly behind them; two cheerful cubic voxel friends in green and light-grey outfits jump happily beside them "
            f"with floating golden sparkles, smooth gentle camera push-in. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "03",
        "name": "cafe_insider",
        "prompt": (
            f"{HERO} leans forward cheerfully at a warm cozy voxel cafe table with glowing fairy lights, waving both blocky hands "
            f"and chatting animatedly while a shy white-haired cubic voxel friend in a grey sweater smiles brightly in reaction, "
            f"playful energetic handheld miniature camera movement. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "04",
        "name": "street_cut",
        "prompt": (
            f"{HERO} stands on a quiet purple twilight city sidewalk under warm glowing voxel streetlamps, waving goodbye cheerfully "
            f"as two cubic voxel friends walk away down the street, then immediately drops their hand and looks down with an exhausted expression, "
            f"slow moody camera push-in. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "05",
        "name": "room_night",
        "prompt": (
            f"{HERO} enters a cozy dim voxel bedroom at night with a starry blue window and warm bedside lamp, "
            f"then flops peacefully face-down onto a soft plush blocky bed as the room light dims gently into a tranquil starry purple night, "
            f"calm slow camera drift. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "06",
        "name": "space_sun",
        "prompt": (
            f"A radiant glowing golden cubic voxel sun floats in the center of a deep indigo starry night sky, "
            f"sending warm golden light beams outward toward six tiny floating cubic voxel figures orbiting around it, "
            f"then the golden sun's glow softens gradually as it gives away its energy, dreamy slow camera pull-back. {STYLE_SUFFIX}"
        ),
    },
    {
        "id": "07",
        "name": "sunrise_friends",
        "prompt": (
            f"Golden morning sunrise rises over colorful pastel voxel hills under a warm peach-and-sky-blue horizon; "
            f"{HERO} jumps joyfully and waves enthusiastically at the camera while two smiling cubic voxel friends cheer beside them "
            f"amid drifting glowing golden sparkles, uplifting smooth camera push-in. {STYLE_SUFFIX}"
        ),
    },
]


def main():
    from playwright.sync_api import sync_playwright

    out_dir = MOTION_ROOT / "public" / "flow" / "byeonghwa_introvert"
    kf_dir = MOTION_ROOT / "out" / "flow_keyframes"
    out_dir.mkdir(parents=True, exist_ok=True)
    kf_dir.mkdir(parents=True, exist_ok=True)

    ffmpeg_bin = get_ffmpeg_path() or "ffmpeg"
    manifest = {"reel_id": "byeonghwa_introvert", "clips": [], "project_url": ""}

    # Optional --only 01 02 filter for targeted retries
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
            print(f"[FLOW-VOXEL] Active New Project URL: {project_url}")

            for clip in CLIPS:
                cid = clip["id"]
                if only_ids and cid not in only_ids:
                    continue
                out_mp4 = out_dir / f"scene_{cid}.mp4"
                t0 = time.time()
                print(f"\n[FLOW-VOXEL] Generating clip {cid} ({clip['name']}) -> {out_mp4.name} ...")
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
                    page, before_srcs, out_mp4, kf_dir, timeout_sec=240, tag=f"voxel_{cid}"
                )
                elapsed = round(time.time() - t0, 1)
                if not ok:
                    print(f"[FLOW-VOXEL][WARN] Clip {cid} failed after {elapsed}s (will fallback to 2D if missing)")
                    manifest["clips"].append({"id": cid, "name": clip["name"], "status": "failed", "elapsed_s": elapsed})
                    continue

                dur = er.probe_dur(ffmpeg_bin, out_mp4)
                kf_path = kf_dir / f"kf_{cid}.jpg"
                subprocess.run(
                    [ffmpeg_bin, "-y", "-ss", f"{min(3.5, dur * 0.45):.2f}", "-i", str(out_mp4), "-frames:v", "1", "-q:v", "2", str(kf_path)],
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                )
                print(f"[FLOW-VOXEL] Clip {cid} OK ({dur:.2f}s, {out_mp4.stat().st_size // 1024} KB, {elapsed}s) -> {kf_path.name}")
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
    print(f"\n[FLOW-VOXEL] Done! Saved manifest -> {out_dir / 'manifest.json'}")


if __name__ == "__main__":
    main()
