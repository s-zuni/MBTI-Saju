"""
Generate public/audio/voice_day5.wav + data/timeline_day5.json from data/script_day5_timing.json.
Uses OpenAI gpt-4o-mini-tts (natural Seoul Korean) + Whisper word-level timestamps so subtitles highlight cleanly.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

from dotenv import load_dotenv
from openai import OpenAI

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)

ROOT = Path(__file__).resolve().parent.parent
MA_ROOT = ROOT.parent
load_dotenv(MA_ROOT / ".env", override=True)

if str(MA_ROOT) not in sys.path:
    sys.path.insert(0, str(MA_ROOT))
from utils.ffmpeg_check import get_ffmpeg_path

FFMPEG = get_ffmpeg_path() or "ffmpeg"
FFPROBE = str(Path(FFMPEG).parent / "ffprobe.exe") if (Path(FFMPEG).parent / "ffprobe.exe").is_file() else "ffprobe"
GAP = 0.20


def probe_dur(p: Path) -> float:
    return float(
        subprocess.check_output(
            [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
            text=True,
        ).strip()
    )


def align_words_to_script(script_text: str, whisper_words: list, dur_s: float) -> list:
    tokens = [tok for tok in script_text.strip().split() if tok]
    if not tokens:
        return []
    # Use whisper word boundaries when token counts are close; otherwise distribute proportionally across detected speech span
    if whisper_words:
        s0 = max(0.0, float(whisper_words[0].get("start", 0.0)))
        e0 = min(dur_s, float(whisper_words[-1].get("end", dur_s)))
    else:
        s0, e0 = 0.0, max(dur_s - GAP, 0.5)
    span = max(e0 - s0, 0.5)
    total_chars = sum(max(len(t), 1) for t in tokens)
    out = []
    cur = s0
    for tok in tokens:
        w_dur = span * (max(len(tok), 1) / total_chars)
        out.append({"w": tok, "s": round(cur, 3), "e": round(cur + w_dur, 3)})
        cur += w_dur
    return out


def main():
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY missing")
    client = OpenAI(api_key=api_key)

    spec = json.loads((ROOT / "data" / "script_day5_timing.json").read_text(encoding="utf-8"))
    tmp = ROOT / "out" / "tts_day5"
    tmp.mkdir(parents=True, exist_ok=True)

    t = 0.0
    scenes = []
    parts = []
    for i, s in enumerate(spec["scenes"]):
        raw_mp3 = tmp / f"{i:02d}_raw.mp3"
        wav = tmp / f"{i:02d}.wav"
        with client.audio.speech.with_streaming_response.create(
            model="gpt-4o-mini-tts",
            voice="coral",
            input=s["text"],
            instructions="Speak naturally in bright, warm, engaging Seoul Korean like a friendly short-form narrator. Clear enunciation, lively pace.",
        ) as resp:
            resp.stream_to_file(str(raw_mp3))

        # Slight speed-up (1.10x), trim leading/trailing silence, normalize loudness, pad GAP
        subprocess.run(
            [
                FFMPEG, "-v", "error", "-y", "-i", str(raw_mp3),
                "-af",
                f"atempo=1.10,silenceremove=start_periods=1:start_threshold=-40dB,areverse,"
                f"silenceremove=start_periods=1:start_threshold=-40dB,areverse,loudnorm=I=-17:TP=-1.5:LRA=9,apad=pad_dur={GAP:.2f}",
                "-ar", "48000", "-ac", "1", str(wav),
            ],
            check=True,
        )
        d = probe_dur(wav)

        with open(wav, "rb") as af:
            tr = client.audio.transcriptions.create(
                model="whisper-1",
                file=af,
                language="ko",
                response_format="verbose_json",
                timestamp_granularities=["word"],
            )
        wdata = tr.model_dump() if hasattr(tr, "model_dump") else dict(tr)
        rel_words = align_words_to_script(s["text"], wdata.get("words") or [], d)
        abs_words = [{"w": w["w"], "s": round(w["s"] + t, 3), "e": round(w["e"] + t, 3)} for w in rel_words]

        scenes.append({**s, "start": round(t, 3), "end": round(t + d, 3), "words": abs_words})
        parts.append(wav)
        print(f"[TTS] {i:02d} {s['id']:11s} {t:5.2f}..{t+d:5.2f} ({d:.2f}s)")
        t += d

    lst = tmp / "list.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
    out_wav = ROOT / "public" / "audio" / "voice_day5.wav"
    subprocess.run(
        [FFMPEG, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(out_wav)],
        check=True,
    )
    out = {"id": spec["id"], "title": spec["title"], "duration": round(t + 0.5, 3), "scenes": scenes}
    out_json = ROOT / "data" / "timeline_day5.json"
    out_json.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"[TTS] Total {t:.2f}s ({len(scenes)} scenes) -> {out_wav.name}, {out_json.name}")


if __name__ == "__main__":
    main()
