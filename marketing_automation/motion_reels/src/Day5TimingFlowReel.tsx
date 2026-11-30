import React from "react";
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import timeline from "../data/timeline_day5.json";
import { appear, clamp, pop, secToF } from "./anim";
import { Keyword, Nameplate } from "./Pixel";
import { C, FPS } from "./theme";

type Word = { w: string; s: number; e: number };
type SceneT = { id: string; keyword: string; text: string; start: number; end: number; words: Word[] };
const TL = timeline as { id: string; duration: number; title: string; scenes: SceneT[] };

/** Map each Day 5 timing scene to a generated Flow voxel 3D clip + start offset (seconds) */
const FLOW_MAP: Record<string, { clip: string; offsetSec: number }> = {
  hook:        { clip: "flow/day5_timing/scene_01.mp4", offsetSec: 0.0 },
  contrast:    { clip: "flow/day5_timing/scene_01.mp4", offsetSec: 2.0 },
  secret:      { clip: "flow/day5_timing/scene_02.mp4", offsetSec: 0.0 },
  mbti_saju:   { clip: "flow/day5_timing/scene_03.mp4", offsetSec: 0.0 },
  wait_season: { clip: "flow/day5_timing/scene_04.mp4", offsetSec: 0.0 },
  move_season: { clip: "flow/day5_timing/scene_05.mp4", offsetSec: 0.0 },
  tip:         { clip: "flow/day5_timing/scene_05.mp4", offsetSec: 1.5 },
  share:       { clip: "flow/day5_timing/scene_06.mp4", offsetSec: 0.0 },
  cta:         { clip: "flow/day5_timing/scene_06.mp4", offsetSec: 1.5 },
};

const clauses = (words: Word[]) => {
  const out: Word[][] = [];
  let cur: Word[] = [];
  words.forEach((w) => {
    cur.push(w);
    if (/[,.?!]$/.test(w.w)) {
      out.push(cur);
      cur = [];
    }
  });
  if (cur.length) out.push(cur);
  return out;
};

const NO_CUT = new Set(["cta"]);

const cutFrame = (s: SceneT) => {
  const len = s.end - s.start;
  if (len < 2.6 || NO_CUT.has(s.id)) return null;
  const cs = clauses(s.words);
  if (cs.length < 2) return secToF(len / 2);
  const mid = s.start + len / 2;
  let best = cs[1][0].s;
  cs.slice(1).forEach((c) => {
    if (Math.abs(c[0].s - mid) < Math.abs(best - mid)) best = c[0].s;
  });
  return secToF(best - s.start);
};

/** Camera punch/push/mid-cut strictly capped at <= 1.28x (AGENT_PROMPT §3.4.2) */
const FlowCamera: React.FC<{ f: number; dur: number; cut: number | null; children: React.ReactNode }> = ({ f, dur, cut, children }) => {
  const second = cut !== null && f >= cut;
  const lf = second ? f - (cut as number) : f;
  const ld = second ? dur - (cut as number) : cut ?? dur;
  const punch = 1 + 0.04 * (1 - appear(lf, 0, 8));
  const push = interpolate(lf, [0, Math.max(ld, 1)], [1, 1.05], clamp);
  const base = second ? 1.18 : 1;
  const scale = Math.min(1.28, base * push * punch);
  return <AbsoluteFill style={{ transform: `scale(${scale})`, transformOrigin: "540px 960px" }}>{children}</AbsoluteFill>;
};

const Sparkles: React.FC<{ x: number; y: number; r: number; delay?: number; color?: string }> = ({ x, y, r, delay = 0, color = "#fff6a8" }) => {
  const f = useCurrentFrame();
  return (
    <>
      {Array.from({ length: 8 }).map((_, i) => {
        const a = (i / 8) * Math.PI * 2 + f / 40;
        const p = pop(f, delay + i * 2);
        const tw = 0.6 + 0.4 * Math.sin(f / 4 + i);
        const s = (i % 2 ? 22 : 34) * p * tw;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x + Math.cos(a) * r - s / 2,
              top: y + Math.sin(a) * r - s / 2,
              width: s,
              height: s,
              background: color,
              transform: "rotate(45deg)",
              boxShadow: `0 0 20px ${color}`,
            }}
          />
        );
      })}
    </>
  );
};

const GAN = [
  ["갑", "#4caf50"], ["을", "#81c784"], ["병", "#ff7043"], ["정", "#ff8a65"], ["무", "#c8a165"],
  ["기", "#dbb87f"], ["경", "#b0bec5"], ["신", "#cfd8dc"], ["임", "#42a5f5"], ["계", "#64b5f6"],
] as const;

const CtaRouletteOverlay: React.FC<{ f: number; dur: number }> = ({ f, dur }) => {
  const landF = Math.round(dur * 0.45);
  const idx = f < landF ? Math.floor(f / 2.2) % 10 : 9; // lands on 계 (수 오행)
  const landed = f >= landF;
  return (
    <>
      <AbsoluteFill style={{ background: "linear-gradient(170deg, rgba(91,43,214,0.78), rgba(143,91,255,0.72) 55%, rgba(255,143,199,0.74))" }} />
      <div style={{ position: "absolute", left: 90, top: 600, width: 900, display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 22 }}>
        {GAN.map(([g, col], i) => {
          const on = i === idx;
          const p = pop(f, i * 1.5);
          return (
            <div
              key={g}
              style={{
                height: 170,
                background: on ? col : "rgba(255,255,255,0.16)",
                border: `6px solid ${on ? "#fff" : "rgba(255,255,255,0.35)"}`,
                borderRadius: 22,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 84,
                fontWeight: 900,
                color: on ? C.ink : "#fff",
                transform: `scale(${p * (on && landed ? 1.15 + 0.04 * Math.sin(f / 4) : 1)})`,
                boxShadow: on ? "0 0 50px rgba(255,255,255,0.7)" : "none",
              }}
            >
              {g}
            </div>
          );
        })}
      </div>
      {landed && <Sparkles x={890} y={880} r={140} delay={landF} />}
      {landed && <Nameplate tag="내 일간 × 올해 타이밍" label="무료 확인" x={540} y={1030} delay={landF} />}
      <div
        style={{
          position: "absolute",
          left: 140,
          top: 1130,
          width: 800,
          height: 120,
          background: C.yellow,
          border: `7px solid ${C.ink}`,
          borderRadius: 999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 50,
          fontWeight: 900,
          color: C.ink,
          boxShadow: "0 10px 0 #1b1030",
          transform: `scale(${pop(f, 10) * (1 + 0.03 * Math.sin(f / 5))})`,
        }}
      >
        프로필 링크에서 무료 확인 →
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1330, textAlign: "center", fontSize: 40, fontWeight: 800, color: "rgba(255,255,255,0.9)" }}>
        MBTIJU · 만세력 기반 무료 운세·타이밍
      </div>
    </>
  );
};

const Day5SceneView: React.FC<{ s: SceneT; dur: number }> = ({ s, dur }) => {
  const f = useCurrentFrame();
  const cut = cutFrame(s);
  const flow = FLOW_MAP[s.id] ?? FLOW_MAP.hook;
  const showKw = Boolean(s.keyword) && s.id !== "hook";
  const kwColor: Record<string, string> = {
    "왜 다를까?": C.yellow,
    "시간의 결": "#9be7ff",
    "설계도 × 날씨": C.yellow,
    "겨울 타이밍": "#b3d4ff",
    "열리는 해": "#7dffb0",
    "타이밍 체크": C.yellow,
    "공유": "#ffb3d9",
    "내 타이밍은?": C.yellow,
  };

  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#0d091a" }}>
      <FlowCamera f={f} dur={dur} cut={cut}>
        <OffthreadVideo
          src={staticFile(flow.clip)}
          startFrom={Math.round(flow.offsetSec * FPS)}
          volume={0.04}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </FlowCamera>

      {/* Top & bottom readability scrims (0 -> 45%, NO rounded card boxes per AGENT_PROMPT §3.4) */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 560, background: "linear-gradient(180deg, rgba(10,6,20,0.48) 0%, rgba(10,6,20,0.22) 55%, rgba(10,6,20,0) 100%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 520, background: "linear-gradient(0deg, rgba(10,6,20,0.52) 0%, rgba(10,6,20,0.24) 60%, rgba(10,6,20,0) 100%)" }} />

      {s.id === "secret" && <Nameplate tag="MBTI × 사주" label="시간의 결" x={540} y={560} delay={4} />}
      {s.id === "cta" && <CtaRouletteOverlay f={f} dur={dur} />}

      {showKw && <Keyword text={s.keyword} color={kwColor[s.keyword] ?? "#fff"} y={340} />}
      {cut !== null && f >= cut && f < cut + 3 && <AbsoluteFill style={{ background: "#fff", opacity: 0.25 }} />}
    </AbsoluteFill>
  );
};

const TopTitle: React.FC<{ until: number }> = ({ until }) => {
  const f = useCurrentFrame();
  if (f >= until) return null;
  const p = pop(f, 0);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 185, transform: `scale(${p})`, transformOrigin: "50% 30%" }}>
      <svg width={1080} height={360}>
        {[
          { y: 120, size: 92, parts: [["성격은 ", "#fff"], ["그대로인데", C.yellow]] },
          { y: 260, size: 102, parts: [["왜 매년 운이 다를까?", "#fff"]] },
        ].map((l, i) => (
          <text key={i} x={540} y={l.y} textAnchor="middle" fontFamily="Pretendard" fontWeight={900} fontSize={l.size} stroke="#1b1030" strokeWidth={20} strokeLinejoin="round" paintOrder="stroke">
            {l.parts.map(([t, c]) => (
              <tspan key={t} fill={c}>{t}</tspan>
            ))}
          </text>
        ))}
      </svg>
    </div>
  );
};

const Subtitles: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const all = TL.scenes.flatMap((s) => clauses(s.words));
  const idx = all.findIndex((c, i) => t >= c[0].s && t < (all[i + 1]?.[0].s ?? TL.duration));
  if (idx < 0) return null;
  const c = all[idx];
  const local = f - secToF(c[0].s);
  const p = appear(local, 0, 5);
  return (
    <div style={{ position: "absolute", left: 60, right: 60, top: 1500, display: "flex", justifyContent: "center", flexWrap: "wrap", columnGap: 18, rowGap: 4, transform: `translateY(${(1 - p) * 16}px)`, opacity: p }}>
      {c.map((w, i) => {
        const on = t >= w.s - 0.02;
        return (
          <span key={i} style={{ fontSize: 64, fontWeight: 900, lineHeight: 1.25, color: on ? "#fff" : "rgba(255,255,255,0.58)", WebkitTextStroke: "14px #120a24", paintOrder: "stroke fill", textShadow: "0 6px 0 rgba(0,0,0,0.4)" }}>
            {w.w}
          </span>
        );
      })}
    </div>
  );
};

export const Day5TimingFlowReel: React.FC = () => {
  const total = Math.ceil(TL.duration * FPS);
  const hook = TL.scenes[0];
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: "Pretendard" }}>
      {TL.scenes.map((s, i) => {
        const from = secToF(s.start);
        const to = i + 1 < TL.scenes.length ? secToF(TL.scenes[i + 1].start) : total;
        return (
          <Sequence key={s.id} from={from} durationInFrames={to - from}>
            <Day5SceneView s={s} dur={to - from} />
          </Sequence>
        );
      })}
      <TopTitle until={secToF(hook?.end ?? 7.18)} />
      <Subtitles />
      <div style={{ position: "absolute", right: 40, top: 70, fontSize: 34, fontWeight: 900, color: "rgba(255,255,255,0.75)", textShadow: "0 3px 0 rgba(0,0,0,0.45)" }}>MBTIJU</div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 40, textAlign: "center", fontSize: 26, fontWeight: 700, color: "rgba(255,255,255,0.7)" }}>사주는 재미로 봐주세요 :)</div>
      <Audio src={staticFile("audio/voice_day5.wav")} />
      <Audio src={staticFile("audio/bgm.wav")} volume={0.14} loop />
      {TL.scenes.map((s) => (
        <Sequence key={`sfx-${s.id}`} from={secToF(s.start)} durationInFrames={20}>
          <Audio src={staticFile(s.id === "hook" || s.id === "secret" ? "audio/pop.wav" : "audio/whoosh.wav")} volume={0.48} />
        </Sequence>
      ))}
      {TL.scenes.filter((s) => s.keyword && s.id !== "hook").map((s) => (
        <Sequence key={`kw-${s.id}`} from={secToF(s.start) + 2} durationInFrames={20}>
          <Audio src={staticFile("audio/pop.wav")} volume={0.42} />
        </Sequence>
      ))}
      {["move_season", "cta"].map((id) => {
        const s = TL.scenes.find((x) => x.id === id);
        if (!s) return null;
        const off = id === "cta" ? Math.round((s.end - s.start) * FPS * 0.45) : 10;
        return (
          <Sequence key={`ding-${id}`} from={secToF(s.start) + off} durationInFrames={40}>
            <Audio src={staticFile("audio/ding.wav")} volume={0.48} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
