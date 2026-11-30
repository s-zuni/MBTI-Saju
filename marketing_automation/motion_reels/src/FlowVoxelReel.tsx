import React from "react";
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import timeline from "../data/timeline.json";
import { appear, clamp, pop, secToF } from "./anim";
import { Keyword, Nameplate } from "./Pixel";
import { C, FPS } from "./theme";

type Word = { w: string; s: number; e: number };
type SceneT = { id: string; bg: string; keyword: string; text: string; start: number; end: number; words: Word[] };
const TL = timeline as { id: string; duration: number; title: string; scenes: SceneT[] };

/** Map each script scene to a generated Flow voxel 3D clip + start offset (seconds) */
const FLOW_MAP: Record<string, { clip: string; offsetSec: number }> = {
  hook:    { clip: "flow/byeonghwa_introvert/scene_01.mp4", offsetSec: 0.0 },
  reveal:  { clip: "flow/byeonghwa_introvert/scene_02.mp4", offsetSec: 0.0 },
  sun:     { clip: "flow/byeonghwa_introvert/scene_02.mp4", offsetSec: 1.8 },
  insider: { clip: "flow/byeonghwa_introvert/scene_03.mp4", offsetSec: 0.2 },
  cut:     { clip: "flow/byeonghwa_introvert/scene_04.mp4", offsetSec: 0.2 },
  drained: { clip: "flow/byeonghwa_introvert/scene_05.mp4", offsetSec: 0.2 },
  why:     { clip: "flow/byeonghwa_introvert/scene_06.mp4", offsetSec: 0.2 },
  night:   { clip: "flow/byeonghwa_introvert/scene_05.mp4", offsetSec: 3.4 },
  tip:     { clip: "flow/byeonghwa_introvert/scene_05.mp4", offsetSec: 4.0 },
  sunrise: { clip: "flow/byeonghwa_introvert/scene_07.mp4", offsetSec: 0.0 },
  share:   { clip: "flow/byeonghwa_introvert/scene_07.mp4", offsetSec: 3.0 },
  cta:     { clip: "flow/byeonghwa_introvert/scene_07.mp4", offsetSec: 1.5 },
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

const NO_CUT = new Set(["why", "cta", "reveal", "tip"]);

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

const PhoneCard: React.FC<{ f: number; cut: number }> = ({ f, cut }) => (
  <div
    style={{
      position: "absolute",
      left: 200,
      top: 560,
      width: 680,
      height: 820,
      background: "#fff",
      borderRadius: 60,
      border: `14px solid ${C.ink}`,
      boxShadow: "0 18px 0 rgba(27,16,48,0.28)",
      overflow: "hidden",
      transform: `translateY(${(1 - appear(f, 0, 10)) * 380}px)`,
    }}
  >
    <div style={{ height: 116, background: "#f3eefe", display: "flex", alignItems: "center", gap: 18, padding: "0 34px", fontSize: 46, fontWeight: 900, color: C.ink }}>
      <div style={{ width: 68, height: 68, background: C.yellow, borderRadius: 18, border: `4px solid ${C.ink}` }} />
      병화
    </div>
    <div style={{ padding: 30, display: "flex", flexDirection: "column", gap: 26 }}>
      <div style={{ alignSelf: "flex-end", display: "flex", alignItems: "flex-end", gap: 10, transform: `scale(${pop(f, 6)})`, transformOrigin: "100% 100%" }}>
        <span style={{ color: C.yellow, fontWeight: 900, fontSize: 40 }}>1</span>
        <div style={{ background: C.purple, color: "#fff", fontSize: 44, fontWeight: 800, padding: "20px 28px", borderRadius: 28 }}>오늘 잘 들어갔어?</div>
      </div>
      {f >= cut && (
        <div style={{ alignSelf: "center", background: "#ece7f7", color: "#6a5d8a", fontWeight: 800, fontSize: 38, padding: "10px 26px", borderRadius: 999, transform: `scale(${pop(f, cut)})` }}>
          3시간 후...
        </div>
      )}
      {f >= cut + 14 && (
        <div style={{ alignSelf: "flex-start", background: "#f1f1f5", color: C.ink, fontSize: 44, fontWeight: 800, padding: "20px 28px", borderRadius: 28, transform: `scale(${pop(f, cut + 14)})`, transformOrigin: "0% 100%", lineHeight: 1.35 }}>
          웅!! 방금 충전 끝ㅋㅋ
          <br />
          오늘 진짜 재밌었다
        </div>
      )}
    </div>
  </div>
);

const GAN = [
  ["갑", "#4caf50"], ["을", "#81c784"], ["병", "#ff7043"], ["정", "#ff8a65"], ["무", "#c8a165"],
  ["기", "#dbb87f"], ["경", "#b0bec5"], ["신", "#cfd8dc"], ["임", "#42a5f5"], ["계", "#64b5f6"],
] as const;

const CtaRouletteOverlay: React.FC<{ f: number; dur: number }> = ({ f, dur }) => {
  const landF = Math.round(dur * 0.45);
  const idx = f < landF ? Math.floor(f / 2.2) % 10 : 2;
  const landed = f >= landF;
  return (
    <>
      {/* Semi-transparent purple gradient over live Flow clip (AGENT_PROMPT §3.4.4) */}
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
      {landed && <Sparkles x={360} y={690} r={150} delay={landF} />}
      {landed && <Nameplate tag="병화" label="바로 나!" x={540} y={1030} delay={landF} />}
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
        MBTIJU · 만세력 기반 무료 일간 확인
      </div>
    </>
  );
};

const FlowSceneView: React.FC<{ s: SceneT; dur: number }> = ({ s, dur }) => {
  const f = useCurrentFrame();
  const cut = cutFrame(s);
  const flow = FLOW_MAP[s.id] ?? FLOW_MAP.hook;
  const showKw = s.keyword && s.id !== "reveal" && s.id !== "hook";
  const kwColor: Record<string, string> = {
    방전: "#ff5a6a",
    "연락 두절": "#ff8a9a",
    "충전 중": "#7dffb0",
    "다시 뜬다": C.yellow,
    태양: C.yellow,
    "내 일간은?": C.yellow,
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

      {/* Top & bottom gradient scrims (0 -> 45%, NO rounded card boxes per AGENT_PROMPT §3.4) */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 560, background: "linear-gradient(180deg, rgba(10,6,20,0.48) 0%, rgba(10,6,20,0.22) 55%, rgba(10,6,20,0) 100%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 520, background: "linear-gradient(0deg, rgba(10,6,20,0.52) 0%, rgba(10,6,20,0.24) 60%, rgba(10,6,20,0) 100%)" }} />

      {s.id === "reveal" && <Nameplate tag="병화 일간" label="태양" x={540} y={620} delay={3} />}
      {s.id === "tip" && (
        <>
          <AbsoluteFill style={{ background: "rgba(18, 12, 34, 0.35)" }} />
          <PhoneCard f={f} cut={secToF(1.3)} />
        </>
      )}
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
    <div style={{ position: "absolute", left: 0, right: 0, top: 170, transform: `scale(${p})`, transformOrigin: "50% 30%" }}>
      <svg width={1080} height={380}>
        {[
          { y: 130, size: 104, parts: [["의외로 ", "#fff"], ["내향적인", C.yellow]] },
          { y: 300, size: 150, parts: [["일간?", "#fff"]] },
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
          <span key={i} style={{ fontSize: 66, fontWeight: 900, lineHeight: 1.25, color: on ? "#fff" : "rgba(255,255,255,0.58)", WebkitTextStroke: "14px #120a24", paintOrder: "stroke fill", textShadow: "0 6px 0 rgba(0,0,0,0.4)" }}>
            {w.w}
          </span>
        );
      })}
    </div>
  );
};

export const FlowVoxelReel: React.FC = () => {
  const total = Math.ceil(TL.duration * FPS);
  const reveal = TL.scenes.find((s) => s.id === "reveal");
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: "Pretendard" }}>
      {TL.scenes.map((s, i) => {
        const from = secToF(s.start);
        const to = i + 1 < TL.scenes.length ? secToF(TL.scenes[i + 1].start) : total;
        return (
          <Sequence key={s.id} from={from} durationInFrames={to - from}>
            <FlowSceneView s={s} dur={to - from} />
          </Sequence>
        );
      })}
      <TopTitle until={secToF(reveal?.end ?? 6)} />
      <Subtitles />
      <div style={{ position: "absolute", right: 40, top: 70, fontSize: 34, fontWeight: 900, color: "rgba(255,255,255,0.75)", textShadow: "0 3px 0 rgba(0,0,0,0.45)" }}>MBTIJU</div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 40, textAlign: "center", fontSize: 26, fontWeight: 700, color: "rgba(255,255,255,0.7)" }}>사주는 재미로 봐주세요 :)</div>
      <Audio src={staticFile("audio/voice.wav")} />
      <Audio src={staticFile("audio/bgm.wav")} volume={0.16} />
      {TL.scenes.map((s) => (
        <Sequence key={`sfx-${s.id}`} from={secToF(s.start)} durationInFrames={20}>
          <Audio src={staticFile(s.id === "hook" || s.id === "reveal" ? "audio/pop.wav" : "audio/whoosh.wav")} volume={0.5} />
        </Sequence>
      ))}
      {TL.scenes.filter((s) => s.keyword && s.id !== "hook" && s.id !== "reveal").map((s) => (
        <Sequence key={`kw-${s.id}`} from={secToF(s.start) + 2} durationInFrames={20}>
          <Audio src={staticFile("audio/pop.wav")} volume={0.45} />
        </Sequence>
      ))}
      {["drained"].map((id) => {
        const s = TL.scenes.find((x) => x.id === id);
        if (!s) return null;
        return (
          <Sequence key="click" from={secToF(s.start) + 9} durationInFrames={10}>
            <Audio src={staticFile("audio/click.wav")} volume={0.7} />
          </Sequence>
        );
      })}
      {["sunrise", "cta"].map((id) => {
        const s = TL.scenes.find((x) => x.id === id);
        if (!s) return null;
        const off = id === "cta" ? Math.round((s.end - s.start) * FPS * 0.45) : 10;
        return (
          <Sequence key={`ding-${id}`} from={secToF(s.start) + off} durationInFrames={40}>
            <Audio src={staticFile("audio/ding.wav")} volume={0.5} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
