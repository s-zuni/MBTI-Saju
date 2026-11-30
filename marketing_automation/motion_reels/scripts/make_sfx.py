"""외부 음원 없이 파형 합성으로 SFX + 가벼운 BGM 생성 -> public/audio/*.wav"""
import json, math, random, struct, wave
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SR = 44100
OUT = ROOT / "public/audio"

def save(name, samples):
    peak = max(1e-9, max(abs(s) for s in samples))
    k = 0.9 / peak if peak > 0.9 else 1.0
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s * k)) * 32767)) for s in samples))

def env(i, n, a=0.005, r=None):
    t = i / SR; a_n = a * SR
    e = min(1, i / a_n) if a_n else 1
    return e * (math.exp(-t / r) if r else 1 - i / n)

n = int(0.18 * SR)
save("pop.wav", [math.sin(2 * math.pi * (500 + 900 * (1 - i / n)) * i / SR) * env(i, n, 0.002, 0.05) for i in range(n)])
random.seed(3)
n = int(0.32 * SR); lp = 0; out = []
for i in range(n):
    cut = 0.05 + 0.5 * math.sin(math.pi * i / n)
    lp += cut * (random.uniform(-1, 1) - lp)
    out.append(lp * math.sin(math.pi * i / n) * 0.8)
save("whoosh.wav", out)
n = int(0.06 * SR)
save("click.wav", [(random.uniform(-1, 1) * 0.6 + math.sin(2 * math.pi * 1800 * i / SR) * 0.4) * math.exp(-i / SR / 0.008) for i in range(n)])
n = int(1.0 * SR)
save("ding.wav", [(math.sin(2 * math.pi * 1318.5 * i / SR) + 0.5 * math.sin(2 * math.pi * 1975.5 * i / SR) + 0.25 * math.sin(2 * math.pi * 2637 * i / SR)) * env(i, n, 0.003, 0.25) for i in range(n)])

# BGM: Karplus-Strong 플럭 아르페지오 (C - G - Am - F), 104 BPM, 음성 길이에 맞춤
dur = json.loads((ROOT / "data/timeline.json").read_text(encoding="utf-8"))["duration"] + 0.5
total = int(dur * SR)
buf = [0.0] * total
bpm = 104; step = 60 / bpm / 2  # 8분음표
prog = [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]]
pattern = [0, 1, 2, 3, 2, 1, 2, 3]
def pluck(start, midi, length=0.9, amp=0.35):
    f = 440 * 2 ** ((midi - 69) / 12)
    N = int(SR / f); ring = [random.uniform(-1, 1) for _ in range(N)]
    s0 = int(start * SR)
    for i in range(int(length * SR)):
        j = s0 + i
        if j >= total: break
        v = ring[i % N]
        ring[i % N] = 0.996 * 0.5 * (v + ring[(i + 1) % N])
        buf[j] += v * amp
t = 0.0; k = 0
while t < dur:
    chord = prog[(k // 16) % 4]
    pluck(t, chord[pattern[k % 8]], amp=0.3 if k % 2 else 0.38)
    if k % 8 == 0:
        pluck(t, chord[0] - 24, length=1.6, amp=0.45)
    t += step; k += 1
# 페이드 인/아웃
for i in range(total):
    buf[i] *= min(1, i / (0.5 * SR)) * min(1, (total - i) / (1.2 * SR))
save("bgm.wav", buf)
print("ok", round(dur, 2))
