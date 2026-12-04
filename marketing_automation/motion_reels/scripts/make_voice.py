"""script.json -> 씬별 edge-tts 음성 + 단어 타이밍 -> public/audio/voice.wav, data/timeline.json"""
import asyncio, json, subprocess, sys
from pathlib import Path
import edge_tts

ROOT = Path(__file__).resolve().parent.parent
GAP = 0.18  # 씬 사이 숨 고르기(초)

def dur(p):
    return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",str(p)],text=True).strip())

async def synth(text, voice, rate, out):
    words = []
    c = edge_tts.Communicate(text, voice=voice, rate=rate, boundary="WordBoundary")
    with open(out, "wb") as f:
        async for ch in c.stream():
            if ch["type"] == "audio":
                f.write(ch["data"])
            elif ch["type"] == "WordBoundary":
                words.append({"w": ch["text"], "s": ch["offset"]/1e7, "e": (ch["offset"]+ch["duration"])/1e7})
    return words

# 사용법: python make_voice.py [script.json] [public/audio/출력.wav] [data/timeline.json]  (인자 없으면 기존 기본값)
SCRIPT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT/"data/script.json"
VOICE_OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT/"public/audio/voice.wav"
TIMELINE_OUT = Path(sys.argv[3]) if len(sys.argv) > 3 else ROOT/"data/timeline.json"

async def main():
    spec = json.loads(SCRIPT.read_text(encoding="utf-8"))
    tmp = ROOT/"out"/("tts" if len(sys.argv) <= 1 else f"tts_{spec['id']}"); tmp.mkdir(parents=True, exist_ok=True)
    t = 0.0; scenes = []; parts = []
    for i, s in enumerate(spec["scenes"]):
        mp3 = tmp/f"{i:02d}.mp3"; wav = tmp/f"{i:02d}.wav"
        words = await synth(s["text"], spec["voice"], spec["rate"], mp3)
        # 앞뒤 무음 제거 후 GAP 만큼 뒤에 붙임
        subprocess.run(["ffmpeg","-v","error","-y","-i",str(mp3),"-af",
            "silenceremove=start_periods=1:start_threshold=-40dB,areverse,silenceremove=start_periods=1:start_threshold=-40dB,areverse,apad=pad_dur=%.2f"%GAP,
            "-ar","48000","-ac","1",str(wav)],check=True)
        # edge-tts 단어 경계에는 문장부호가 빠지므로 원문에서 다시 붙인다 (자막 절 분할용)
        pos = 0; txt = s["text"]
        for w in words:
            k = txt.find(w["w"], pos)
            if k < 0: continue
            pos = k + len(w["w"])
            while pos < len(txt) and txt[pos] in ",.?!~":
                w["w"] += txt[pos]; pos += 1
        lead = words[0]["s"] if words else 0
        d = dur(wav)
        for w in words:
            w["s"] = round(max(0, w["s"]-lead)+t, 3); w["e"] = round(max(0, w["e"]-lead)+t, 3)
        scenes.append({**s, "start": round(t,3), "end": round(t+d,3), "words": words})
        parts.append(wav); t += d
    lst = tmp/"list.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
    subprocess.run(["ffmpeg","-v","error","-y","-f","concat","-safe","0","-i",str(lst),"-c","copy",str(VOICE_OUT)],check=True)
    out = {"id": spec["id"], "title": spec["title"], "duration": round(t+0.6,3), "scenes": scenes}
    TIMELINE_OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("total %.2fs, %d scenes" % (t, len(scenes)))

asyncio.run(main())
