/**
 * '나와 비슷한 먼작귀 찾기' — 서비스 캐릭터(말랑 사주 메이트 9종) 복셀 소개 롱폼.
 * 규칙: 줌인 없음 · 캐릭터 작게 · 챕터(캐릭터)마다 같은 레이아웃 · 효과음 절제(전환 휙/등장 팝) · 첫 프레임 = 커버.
 * 입력: data/active_mate_reel.json (pipeline/mate_runner.py 가 생성)
 */
import React from "react";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import active from "../data/active_mate_reel.json";
import { appear, clamp, pop, secToF } from "./anim";
import { FPS, H, W } from "./theme";
import { MateId, VoxelMate } from "./three/VoxelMate";

type Word = { w: string; s: number; e: number };
type MateT = { id: MateId; name: string; subtitle: string; archetype: string; element: string; elementBadge: string; mbti: string[]; accent: string; keywords: string[] };
type SceneT = { id: string; kind: "hook" | "intro" | "mate" | "outro"; mate?: MateId; index?: number; text: string; start: number; end: number; words: Word[] };
type ActiveT = { title: string; titleLines: string[]; endCard: string; audioFile: string; duration: number; mates: MateT[]; scenes: SceneT[] };

const DATA = active as unknown as ActiveT;
const SCENES = DATA.scenes;
const MATES = DATA.mates;
const BY_ID: Record<string, MateT> = Object.fromEntries(MATES.map((m) => [m.id, m]));
const INK = "#281e54";
export const MATE_FRAMES = Math.ceil(DATA.duration * FPS);

/** 인스타 그리드는 4:5 중앙 크롭(위아래 285px 잘림): 커버 글자는 안쪽에 */
const COVER_TITLE_TOP = 330;

const mix = (hex: string, to: string, p: number) => {
  const a = hex.replace("#", "");
  const b = to.replace("#", "");
  const ch = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
  const m = (i: number) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * p).toString(16).padStart(2, "0");
  return `#${m(0)}${m(2)}${m(4)}`;
};

/* ---------------------------- 3D 무대 ---------------------------- */
const GRID_SCALE = 0.36;
const gridPos = (i: number, cover: boolean) => ({
  x: ((i % 3) - 1) * 1.35,
  y: 1.9 - Math.floor(i / 3) * 1.2 - (cover ? 1.6 : 1.2),
});
const GRID_IDS = ["mochi", "bory", "ttokki", "yuzu", "dori", "horang", "sori", "maru", "poni"] as MateId[];

const Cubes: React.FC<{ frame: number; color: string }> = ({ frame, color }) => (
  <>
    {Array.from({ length: 16 }).map((_, i) => {
      const y = ((frame * 0.02 + i * 0.5) % 6) - 1.2;
      const x = (((i * 53) % 100) / 100 - 0.5) * 4.4;
      return (
        <mesh key={i} position={[x, y, -1.5 - (i % 3) * 0.8]} rotation={[frame * 0.02 + i, frame * 0.025, 0]}>
          <boxGeometry args={[0.16, 0.16, 0.16]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} transparent opacity={0.8} />
        </mesh>
      );
    })}
  </>
);

const Stage: React.FC<{ s: SceneT; frame: number; cover: boolean }> = ({ s, frame, cover }) => {
  const grid = s.kind === "hook" || s.kind === "intro" || s.kind === "outro";
  const accent = s.mate ? BY_ID[s.mate].accent : "#ffb7d5";
  const camY = grid ? 1.2 : 0.5;
  return (
    <ThreeCanvas width={W} height={H} camera={{ position: [0, camY, 12], fov: 35 }} shadows flat>
      <hemisphereLight args={["#ffffff", "#fff0e0", 1.5]} />
      <directionalLight position={[3, 7, 6]} intensity={1.1} color="#fff9db" castShadow />
      <pointLight position={[0, 3, 5]} intensity={0.8} distance={14} color="#ffffff" />
      <Cubes frame={frame} color={mix(accent, "#ffffff", 0.35)} />
      {grid ? (
        <>
          {GRID_IDS.map((gid, i) => {
            const g = { id: gid, ...gridPos(i, cover) };
            const popAt = cover ? 0 : s.kind === "hook" ? 6 + i * 4 : 0;
            const hop = s.kind === "outro" && Math.floor(frame / 6 + i) % 9 === i % 9 && frame > 6;
            return (
              <group key={g.id}>
                <mesh position={[g.x, g.y - 0.08, 0]}>
                  <boxGeometry args={[1.0, 0.1, 0.7]} />
                  <meshStandardMaterial color={mix(BY_ID[g.id].accent, "#ffffff", 0.55)} roughness={0.8} />
                </mesh>
                <VoxelMate id={g.id} frame={frame} position={[g.x, g.y, 0]} scale={GRID_SCALE} popAt={popAt} hop={hop} still={cover || s.kind !== "hook"} />
              </group>
            );
          })}
        </>
      ) : (
        <group position={[0, -0.95, 0]} scale={0.66}>
          <mesh position={[0, -0.12, 0]} receiveShadow>
            <boxGeometry args={[3.2, 0.2, 2.4]} />
            <meshStandardMaterial color={mix(accent, "#ffffff", 0.55)} roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.02, 0]} receiveShadow>
            <boxGeometry args={[2.5, 0.12, 1.8]} />
            <meshStandardMaterial color={mix(accent, "#ffffff", 0.75)} roughness={0.8} />
          </mesh>
          <VoxelMate id={s.mate!} frame={frame} position={[0, 0.1, 0]} scale={1.0} popAt={2} hop={frame > 10 && frame < 40} rotY={0.12} />
        </group>
      )}
    </ThreeCanvas>
  );
};

/* ---------------------------- 텍스트 요소 ---------------------------- */
const strokeText = (size: number, color: string, stroke = 14): React.CSSProperties => ({
  fontSize: size,
  fontWeight: 900,
  color,
  WebkitTextStroke: `${stroke}px ${INK}`,
  paintOrder: "stroke fill",
  lineHeight: 1.1,
});

const Chip: React.FC<{ text: string; color: string; delay: number; cover?: boolean; size?: number }> = ({ text, color, delay, cover, size = 44 }) => {
  const f = useCurrentFrame();
  const p = cover ? 1 : pop(f, delay);
  return (
    <span
      style={{
        display: "inline-block",
        transform: `scale(${p})`,
        background: color,
        color: INK,
        border: `5px solid ${INK}`,
        borderRadius: 999,
        padding: "2px 22px 5px",
        fontSize: size,
        fontWeight: 900,
        boxShadow: `0 5px 0 ${INK}`,
      }}
    >
      {text}
    </span>
  );
};

const MateInfo: React.FC<{ s: SceneT }> = ({ s }) => {
  const f = useCurrentFrame();
  const m = BY_ID[s.mate!];
  const p = pop(f, 3);
  return (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: 300, textAlign: "center", transform: `scale(${p})`, transformOrigin: "50% 100%" }}>
        <div style={strokeText(170, mix(m.accent, "#ffffff", 0.25), 22)}>{m.name}</div>
        <div style={{ ...strokeText(40, "#ffffff", 9), marginTop: 8 }}>{m.subtitle}</div>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 640, display: "flex", justifyContent: "center", gap: 14 }}>
        {m.mbti.map((t, i) => (
          <Chip key={t} text={t} color="#ffe066" delay={14 + i * 4} />
        ))}
      </div>
      <div style={{ position: "absolute", left: 40, right: 40, top: 1290, display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
        {m.keywords.map((k, i) => (
          <Chip key={k} text={`#${k}`} color="#ffffff" delay={34 + i * 5} size={34} />
        ))}
      </div>
    </>
  );
};

const Progress: React.FC<{ index: number }> = ({ index }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top: 150, textAlign: "center" }}>
    <div style={{ display: "flex", justifyContent: "center", gap: 14 }}>
      {MATES.map((m, i) => {
        const cur = i + 1 === index;
        const done = i + 1 < index;
        return (
          <div
            key={m.id}
            style={{
              width: cur ? 46 : 30,
              height: cur ? 46 : 30,
              marginTop: cur ? -8 : 0,
              borderRadius: 999,
              border: `5px solid ${INK}`,
              background: cur ? m.accent : done ? "#ffffff" : "rgba(255,255,255,0.35)",
            }}
          />
        );
      })}
    </div>
    <div style={{ ...strokeText(34, "#ffffff", 8), marginTop: 14 }}>
      먼작귀 {index}/{MATES.length}
    </div>
  </div>
);

const TitleBlock: React.FC<{ cover: boolean; until: number }> = ({ cover, until }) => {
  const f = useCurrentFrame();
  if (!cover && f >= until) return null;
  const out = cover ? 0 : interpolate(f, [until - 6, until], [0, 1], clamp);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: cover ? COVER_TITLE_TOP : 150, textAlign: "center", opacity: 1 - out, transform: `scale(${1 - out * 0.12})` }}>
      <div style={strokeText(138, "#ffffff", 22)}>{DATA.titleLines[0]}</div>
      <div style={strokeText(168, "#ffe066", 24)}>{DATA.titleLines[1]}</div>
    </div>
  );
};

/* ---------------------------- 자막 ---------------------------- */
const clauses = (words: Word[]) => {
  const out: Word[][] = [];
  let cur: Word[] = [];
  let chars = 0;
  words.forEach((w, i) => {
    cur.push(w);
    chars += w.w.replace(/[\s,.?!]/g, "").length;
    const next = words[i + 1];
    const nextLen = next ? next.w.replace(/[\s,.?!]/g, "").length : 0;
    if (/[,.?!]$/.test(w.w) || chars + nextLen > 14) {
      out.push(cur);
      cur = [];
      chars = 0;
    }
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
        return (
          <span key={i} style={{ ...strokeText(68, current ? "#ffe066" : "#ffffff", 14), display: "inline-block", transform: `scale(${0.85 + 0.15 * p + (current ? 0.05 : 0)})`, opacity: p }}>
            {w.w}
          </span>
        );
      })}
    </div>
  );
};

const EndCard: React.FC<{ fromF: number }> = ({ fromF }) => {
  const f = useCurrentFrame();
  if (f < fromF) return null;
  const p = pop(f, fromF);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 1330, display: "flex", justifyContent: "center" }}>
      <div style={{ transform: `scale(${p})`, background: "#ffe066", color: INK, border: `6px solid ${INK}`, borderRadius: 999, padding: "8px 36px 12px", fontSize: 46, fontWeight: 900, boxShadow: `0 7px 0 ${INK}` }}>
        {DATA.endCard}
      </div>
    </div>
  );
};

/* ---------------------------- 씬/루트 ---------------------------- */
const SceneView: React.FC<{ s: SceneT; cover: boolean; startF: number }> = ({ s, cover, startF }) => {
  const f = useCurrentFrame();
  const accent = s.mate ? BY_ID[s.mate].accent : "#ff9ec4";
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, ${mix(accent, "#ffffff", 0.45)} 0%, #fff8ee 55%, ${mix(accent, "#ffffff", 0.7)} 100%)` }}>
      <Stage s={s} frame={f} cover={cover} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 600, background: "linear-gradient(180deg, rgba(40,30,84,0.12), rgba(40,30,84,0))" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 480, background: "linear-gradient(0deg, rgba(40,30,84,0.16), rgba(40,30,84,0))" }} />
      {s.kind === "mate" && !cover && (
        <>
          <Progress index={s.index!} />
          <MateInfo s={s} />
        </>
      )}
      {s.kind === "mate" && cover && null}
    </AbsoluteFill>
  );
};

export const MateQuizReel: React.FC<{ cover?: boolean }> = ({ cover = false }) => {
  const total = MATE_FRAMES;
  return (
    <AbsoluteFill style={{ background: "#fff0f6", fontFamily: "Pretendard" }}>
      {SCENES.map((s, i) => {
        const from = secToF(s.start);
        const to = i + 1 < SCENES.length ? secToF(SCENES[i + 1].start) : total;
        if (cover && i > 0) return null;
        return (
          <Sequence key={s.id} from={from} durationInFrames={Math.max(1, to - from)}>
            <SceneView s={s} cover={cover} startF={from} />
          </Sequence>
        );
      })}
      <TitleBlock cover={cover} until={secToF(SCENES[1] ? SCENES[1].end : 3)} />
      {!cover && <Subtitles />}
      {!cover && <EndCard fromF={total - 45} />}
      <div style={{ position: "absolute", right: 40, top: cover ? 1560 : 70, ...strokeText(34, "#ffffff", 8) }}>MBTIJU</div>
      {!cover && (
        <>
          <Audio src={staticFile(DATA.audioFile)} />
          <Audio src={staticFile("audio/bgm.wav")} volume={0.13} loop />
          {SCENES.filter((s) => s.kind === "mate").map((s) => (
            <Sequence key={`sfx-${s.id}`} from={secToF(s.start)} durationInFrames={14}>
              <Audio src={staticFile("audio/whoosh.wav")} volume={0.14} />
            </Sequence>
          ))}
          {SCENES.filter((s) => s.kind === "mate").map((s) => (
            <Sequence key={`pop-${s.id}`} from={secToF(s.start) + 14} durationInFrames={12}>
              <Audio src={staticFile("audio/pop.wav")} volume={0.22} />
            </Sequence>
          ))}
          {SCENES.filter((s) => s.kind === "outro").map((s) => (
            <Sequence key="ding" from={secToF(s.start) + 6} durationInFrames={40}>
              <Audio src={staticFile("audio/ding.wav")} volume={0.3} />
            </Sequence>
          ))}
        </>
      )}
    </AbsoluteFill>
  );
};
