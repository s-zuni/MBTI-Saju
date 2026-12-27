/**
 * 먼작귀 상황극(2D 애니메이션 실험): 서비스 일러스트(말랑 사주 메이트)를 그대로 움직인다. 복셀 X.
 * 입력: data/active_mate_sitcom.json (pipeline/mate_sitcom_runner.py)
 */
import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import active from "../data/active_mate_sitcom.json";
import { appear, clamp, pop, secToF } from "./anim";
import { Floaties, Mate2D, mix } from "./MateAnimReel";
import { FPS, H, W } from "./theme";

type Word = { w: string; s: number; e: number };
type MateT = { id: string; name: string; accent: string };
type SceneT = { id: string; kind: "hook" | "react" | "outro"; mate?: string; mood?: string; text: string; bubble: string; tag?: string; start: number; end: number; words: Word[] };
type ActiveT = { titleLines: string[]; situation: string; endCard: string; audioFile: string; duration: number; grid: string[]; mates: MateT[]; scenes: SceneT[] };

const DATA = active as unknown as ActiveT;
const SCENES = DATA.scenes;
const BY_ID: Record<string, MateT> = Object.fromEntries(DATA.mates.map((m) => [m.id, m]));
const INK = "#281e54";
export const SITCOM_FRAMES = Math.ceil(DATA.duration * FPS);

const stroke = (size: number, color: string, w = 14): React.CSSProperties => ({ fontSize: size, fontWeight: 900, color, WebkitTextStroke: `${w}px ${INK}`, paintOrder: "stroke fill", lineHeight: 1.1 });

const Bubble: React.FC<{ text: string; top: number; delay: number; tailX?: number }> = ({ text, top, delay, tailX = 540 }) => {
  const f = useCurrentFrame();
  const p = pop(f, delay);
  const wob = Math.sin(f / 10) * 1.2;
  return (
    <div style={{ position: "absolute", left: 90, right: 90, top, display: "flex", justifyContent: "center", transform: `scale(${p}) rotate(${wob}deg)`, transformOrigin: `${tailX}px 100%` }}>
      <div style={{ position: "relative", background: "#ffffff", border: `7px solid ${INK}`, borderRadius: 56, padding: "26px 46px 32px", boxShadow: `0 9px 0 ${INK}`, maxWidth: 880 }}>
        <div style={{ fontSize: 70, fontWeight: 900, color: INK, textAlign: "center", lineHeight: 1.2, wordBreak: "keep-all" }}>{text}</div>
        <div style={{ position: "absolute", left: "50%", bottom: -42, width: 0, height: 0, marginLeft: -24, borderLeft: "24px solid transparent", borderRight: "24px solid transparent", borderTop: `42px solid ${INK}` }} />
        <div style={{ position: "absolute", left: "50%", bottom: -30, width: 0, height: 0, marginLeft: -17, borderLeft: "17px solid transparent", borderRight: "17px solid transparent", borderTop: "32px solid #ffffff" }} />
      </div>
    </div>
  );
};

/** 분위기별 효과: 눈물방울 / 반짝이 / 느낌표 */
const MoodFx: React.FC<{ mood?: string; frame: number }> = ({ mood, frame }) => {
  const cx = 540;
  if (mood === "cry") {
    return (
      <>
        {[-1, 1].map((sd) =>
          [0, 1, 2].map((k) => {
            const t = ((frame + k * 11 + (sd > 0 ? 5 : 0)) % 33) / 33;
            return <div key={`${sd}${k}`} style={{ position: "absolute", left: cx + sd * 78 - 14, top: 905 + t * 190, width: 28, height: 38, borderRadius: "50% 50% 60% 60%", background: "#7fc8ff", border: `4px solid ${INK}`, opacity: 1 - t * 0.7 }} />;
          }),
        )}
      </>
    );
  }
  if (mood === "hype") {
    return (
      <>
        {Array.from({ length: 6 }).map((_, i) => {
          const a = (i / 6) * Math.PI * 2 + frame / 18;
          const r = 330 + Math.sin(frame / 6 + i) * 22;
          return <div key={i} style={{ position: "absolute", left: cx + Math.cos(a) * r - 18, top: 960 + Math.sin(a) * r * 0.72 - 18, fontSize: 46, color: "#ffd23f", WebkitTextStroke: `3px ${INK}`, paintOrder: "stroke fill", transform: `scale(${0.7 + 0.5 * Math.abs(Math.sin(frame / 7 + i))})` }}>✦</div>;
        })}
      </>
    );
  }
  if (mood === "lead") {
    const p = pop(frame, 22);
    return <div style={{ position: "absolute", left: cx + 215, top: 700, ...stroke(150, "#ff5a5f", 18), transform: `scale(${p}) rotate(12deg)` }}>!</div>;
  }
  return null;
};

const Stage: React.FC<{ s: SceneT; frame: number; cover: boolean }> = ({ s, frame, cover }) => {
  const accent = s.mate ? BY_ID[s.mate].accent : "#ffb7d5";
  const grid = s.kind !== "react";
  return (
    <AbsoluteFill>
      <Floaties frame={frame} color={mix(accent, "#ffffff", 0.4)} />
      {grid ? (
        <>
          {DATA.grid.map((gid, i) => {
            const cx = 540 + ((i % 3) - 1) * 330;
            const top = 700 + Math.floor(i / 3) * 330;
            const hopAt = s.kind === "outro" ? [8 + ((i * 7) % 24), 56 + ((i * 9) % 24)] : [];
            return (
              <div key={gid} style={{ position: "absolute", left: cx - 150, top }}>
                <Mate2D id={gid} size={300} frame={cover ? 40 + i * 3 : frame} seed={i} popAt={cover || s.kind === "outro" ? -999 : 4 + i * 4} hopAt={hopAt} />
              </div>
            );
          })}
        </>
      ) : (
        <>
          <div style={{ position: "absolute", left: 540 - 310, top: 700 }}>
            <Mate2D
              id={s.mate!}
              size={620}
              frame={frame}
              seed={3}
              popAt={2}
              hopAt={s.mood === "hype" ? [24, 40, 56, 72, 88, 104] : s.mood === "lead" ? [22, 90] : s.mood === "cry" ? [] : [30]}
              sway={s.mood === "cry" ? 2.4 : s.mood === "calm" ? 0.6 : 1}
            />
          </div>
          <MoodFx mood={s.mood} frame={frame} />
        </>
      )}
    </AbsoluteFill>
  );
};

const Scene: React.FC<{ s: SceneT; cover: boolean }> = ({ s, cover }) => {
  const f = useCurrentFrame();
  const accent = s.mate ? BY_ID[s.mate].accent : "#ff9ec4";
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, ${mix(accent, "#ffffff", 0.45)} 0%, #fff8ee 55%, ${mix(accent, "#ffffff", 0.7)} 100%)` }}>
      <Stage s={s} frame={f} cover={cover} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 480, background: "linear-gradient(0deg, rgba(40,30,84,0.16), rgba(40,30,84,0))" }} />
      {s.kind === "react" && !cover && (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: 150, textAlign: "center" }}>
            <span style={{ display: "inline-block", background: "#ffe066", color: INK, border: `5px solid ${INK}`, borderRadius: 999, padding: "2px 28px 6px", fontSize: 40, fontWeight: 900, boxShadow: `0 5px 0 ${INK}` }}>{DATA.situation}</span>
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: 245, textAlign: "center", transform: `scale(${pop(f, 3)})` }}>
            <div style={stroke(150, mix(accent, "#ffffff", 0.25), 22)}>{BY_ID[s.mate!].name}</div>
          </div>
          <Bubble text={s.bubble} top={450} delay={12} />
          <div style={{ position: "absolute", left: 0, right: 0, top: 1330, textAlign: "center", transform: `scale(${pop(f, 30)})` }}>
            <span style={{ display: "inline-block", background: "#ffffff", color: INK, border: `5px solid ${INK}`, borderRadius: 999, padding: "2px 28px 6px", fontSize: 40, fontWeight: 900, boxShadow: `0 5px 0 ${INK}` }}>#{s.tag}</span>
          </div>
        </>
      )}
      {s.kind !== "react" && !cover && <Bubble text={s.bubble} top={520} delay={s.kind === "hook" ? 30 : 8} />}
    </AbsoluteFill>
  );
};

const clauses = (words: Word[]) => {
  const out: Word[][] = [];
  let cur: Word[] = [];
  let chars = 0;
  words.forEach((w, i) => {
    cur.push(w);
    chars += w.w.replace(/[\s,.?!"]/g, "").length;
    const next = words[i + 1];
    const nl = next ? next.w.replace(/[\s,.?!"]/g, "").length : 0;
    if (/[,.?!]["]?$/.test(w.w) || chars + nl > 14) { out.push(cur); cur = []; chars = 0; }
  });
  if (cur.length) out.push(cur);
  return out;
};

const Subtitles: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const all = React.useMemo(() => SCENES.flatMap((s) => clauses(s.words)), []);
  const idx = all.findIndex((c, i) => {
    const start = c[0].s - 0.06;
    const nextStart = all[i + 1] ? all[i + 1][0].s - 0.06 : DATA.duration;
    return t >= start && t < Math.min(nextStart, c[c.length - 1].e + 0.3);
  });
  if (idx < 0) return null;
  const c = all[idx];
  return (
    <div style={{ position: "absolute", left: 60, right: 60, top: 1500, display: "flex", justifyContent: "center", flexWrap: "wrap", columnGap: 18 }}>
      {c.map((w, i) => {
        if (t < w.s - 0.02) return null;
        const current = t < w.e;
        const p = appear((t - w.s + 0.02) * FPS, 0, 4);
        return <span key={i} style={{ ...stroke(68, current ? "#ffe066" : "#ffffff", 14), display: "inline-block", transform: `scale(${0.85 + 0.15 * p + (current ? 0.05 : 0)})`, opacity: p }}>{w.w}</span>;
      })}
    </div>
  );
};

const Title: React.FC<{ cover: boolean; until: number }> = ({ cover, until }) => {
  const f = useCurrentFrame();
  if (!cover && f >= until) return null;
  const out = cover ? 0 : interpolate(f, [until - 6, until], [0, 1], clamp);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: cover ? 330 : 170, textAlign: "center", opacity: 1 - out, transform: `scale(${1 - out * 0.12})` }}>
      <div style={stroke(130, "#ffffff", 22)}>{DATA.titleLines[0]}</div>
      <div style={stroke(130, "#ffe066", 24)}>{DATA.titleLines[1]}</div>
    </div>
  );
};

export const MateSitcomReel: React.FC<{ cover?: boolean }> = ({ cover = false }) => {
  const total = SITCOM_FRAMES;
  return (
    <AbsoluteFill style={{ background: "#fff0f6", fontFamily: "Pretendard" }}>
      {SCENES.map((s, i) => {
        if (cover && i > 0) return null;
        const from = secToF(s.start);
        const to = i + 1 < SCENES.length ? secToF(SCENES[i + 1].start) : total;
        return (
          <Sequence key={s.id} from={from} durationInFrames={Math.max(1, to - from)}>
            <Scene s={s} cover={cover} />
          </Sequence>
        );
      })}
      <Title cover={cover} until={secToF(SCENES[0].end)} />
      {!cover && <Subtitles />}
      {!cover && (
        <Sequence from={total - 45}>
          <div style={{ position: "absolute", left: 0, right: 0, top: 1330, display: "flex", justifyContent: "center" }}>
            <div style={{ background: "#ffe066", color: INK, border: `6px solid ${INK}`, borderRadius: 999, padding: "8px 36px 12px", fontSize: 46, fontWeight: 900, boxShadow: `0 7px 0 ${INK}` }}>{DATA.endCard}</div>
          </div>
        </Sequence>
      )}
      <div style={{ position: "absolute", right: 40, top: cover ? 1560 : 70, ...stroke(34, "#ffffff", 8) }}>MBTIJU</div>
      {!cover && (
        <>
          <Audio src={staticFile(DATA.audioFile)} />
          <Audio src={staticFile("audio/bgm.wav")} volume={0.13} loop />
          {SCENES.filter((s) => s.kind === "react").map((s) => (
            <React.Fragment key={s.id}>
              <Sequence from={secToF(s.start)} durationInFrames={14}><Audio src={staticFile("audio/whoosh.wav")} volume={0.14} /></Sequence>
              <Sequence from={secToF(s.start) + 14} durationInFrames={12}><Audio src={staticFile("audio/pop.wav")} volume={0.22} /></Sequence>
            </React.Fragment>
          ))}
        </>
      )}
    </AbsoluteFill>
  );
};
