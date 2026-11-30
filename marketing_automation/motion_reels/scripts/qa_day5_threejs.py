"""
Quality check (AGENT_PROMPT §3.5) + 5x2 contact sheet for out/day5_timing_threejs_test.mp4.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MA_ROOT = ROOT.parent
if str(MA_ROOT) not in sys.path:
    sys.path.insert(0, str(MA_ROOT))
from utils.ffmpeg_check import get_ffmpeg_path

FFMPEG = get_ffmpeg_path() or "ffmpeg"
FFPROBE = str(Path(FFMPEG).parent / "ffprobe.exe") if (Path(FFMPEG).parent / "ffprobe.exe").is_file() else "ffprobe"


def probe_dur(p: Path) -> float:
    return float(
        subprocess.check_output(
            [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
            text=True,
        ).strip()
    )


def main():
    mp4 = ROOT / "out" / "day5_timing_threejs_test.mp4"
    voice = ROOT / "public" / "audio" / "voice_day5.wav"
    v_dur = probe_dur(mp4)
    a_dur = probe_dur(voice)

    # blackdetect
    bd = subprocess.run(
        [FFMPEG, "-i", str(mp4), "-vf", "blackdetect=d=0.1:pix_th=0.10", "-an", "-f", "null", "NUL"],
        capture_output=True, text=True,
    )
    blacks = [ln.strip() for ln in (bd.stderr or "").splitlines() if "black_start:" in ln]

    # volumedetect
    vd = subprocess.run(
        [FFMPEG, "-i", str(mp4), "-af", "volumedetect", "-vn", "-f", "null", "NUL"],
        capture_output=True, text=True,
    )
    mean_m = re.search(r"mean_volume:\s*([-\d.]+)\s*dB", vd.stderr or "")
    max_m = re.search(r"max_volume:\s*([-\d.]+)\s*dB", vd.stderr or "")
    mean_db = float(mean_m.group(1)) if mean_m else None
    max_db = float(max_m.group(1)) if max_m else None

    # 5x2 contact sheet across 10 representative timestamps covering all 9 scenes + CTA
    timestamps = [1.5, 8.5, 15.0, 21.5, 28.5, 35.0, 41.5, 47.0, 51.5, 54.5]
    tmp_dir = ROOT / "out" / "qa_frames_day5"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    thumbs = []
    tw, th = 360, 640
    for idx, ts in enumerate(timestamps):
        jpg = tmp_dir / f"f_{idx:02d}.jpg"
        subprocess.run(
            [FFMPEG, "-y", "-ss", f"{min(ts, v_dur - 0.2):.2f}", "-i", str(mp4), "-frames:v", "1", "-q:v", "2", str(jpg)],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True,
        )
        im = Image.open(jpg).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
        d = ImageDraw.Draw(im)
        d.rectangle([(6, 6), (92, 34)], fill=(0, 0, 0))
        d.text((12, 12), f"{ts:.1f}s", fill=(255, 226, 38))
        thumbs.append(im)

    sheet = Image.new("RGB", (tw * 5, th * 2), (10, 10, 14))
    for i, im in enumerate(thumbs):
        sheet.paste(im, ((i % 5) * tw, (i // 5) * th))
    sheet_path = ROOT / "out" / "day5_threejs_storyboard.png"
    sheet.save(sheet_path, "PNG")

    report = {
        "video": str(mp4),
        "size_mb": round(mp4.stat().st_size / (1024 * 1024), 2),
        "video_duration_s": round(v_dur, 3),
        "voice_duration_s": round(a_dur, 3),
        "duration_diff_s": round(abs(v_dur - a_dur), 3),
        "black_segments_ge_0_1s": blacks,
        "mean_volume_db": mean_db,
        "max_volume_db": max_db,
        "engine": "Remotion + Three.js (@remotion/three, 0 Flow credits, 0 watermarks)",
        "contact_sheet": str(sheet_path),
    }
    rep_path = ROOT / "out" / "day5_threejs_qa_report.json"
    rep_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
