import React from "react";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame } from "remotion";
import activeReel from "../data/active_voxel_reel.json";
import { appear, pop, secToF } from "./anim";
import { C, FPS, H, W } from "./theme";
import { BackdropKey, BrightVoxelStage, CamPreset, PaletteKey } from "./three/BrightVoxelScenes";
import { VoxelAction, VoxelEffect, VoxelMood } from "./three/VoxelCharacter";

type Word = { w: string; s: number; e: number };
export type DynamicSceneT = {
  id: string;
  backdrop?: BackdropKey;
  mood?: VoxelMood;
  palette?: PaletteKey;
  partnerPalette?: PaletteKey | null;
  camera?: CamPreset;
  action?: VoxelAction;
  partnerAction?: VoxelAction;
  effect?: VoxelEffect;
  keyword?: string;
  keywordColor?: string;
  text: string;
  start: number;
  end: number;
  words: Word[];
};

export type ActiveVoxelReelT = {
  id: string;
  category: string;
  title: string;
  hookLines: string[];
  coverBadge: string;
  coverTitleLines: string[];
  coverBackdrop?: BackdropKey;
  coverPalette?: PaletteKey;
  coverPartnerPalette?: PaletteKey | null;
  heroTag?: string;
  heroLabel?: string;
  audioFile?: string;
  duration: number;
  scenes: DynamicSceneT[];
};

const DATA = activeReel as ActiveVoxelReelT;
const INDIGO = "#281e54";

const MAX_CLAUSE_CHARS = 15;
const clauses = (words: Word[]) => {
  const out: Word[][] = [];
  let cur: Word[] = [];
  let chars = 0;
  words.forEach((w, i) => {
    cur.push(w);
    chars += w.w.replace(/[\s,.?!]/g, "").length;
    const next = words[i + 1];
    const nextLen = next ? next.w.replace(/[\s,.?!]/g, "").length : 0;
    const punct = /[,.?!]$/.test(w.w);
    if (punct || chars + nextLen > MAX_CLAUSE_CHARS) {
      out.push(cur);
      cur = [];
      chars = 0;
    }
  });
  if (cur.length) out.push(cur);
  return out;
};

const Sparkles: React.FC<{ x: number; y: number; r: number; delay?: number; color?: string }> = ({
  x,
  y,
  r,
  delay = 0,
  color = "#fff6a8",
}) => {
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

const BrightKeyword: React.FC<{ text: string; y?: number; delay?: number; color?: string }> = ({
  text,
  y = 245,
  delay = 2,
  color = "#ffe066",
}) => {
  const f = useCurrentFrame();
  const p = pop(f, delay);
  const wob = Math.sin((f - delay) / 7) * 1.4;
  if (f < delay || !text) return null;
  const charCount = Math.max(text.replace(/\s+/g, "").length, 3);
  const size = Math.min(118, Math.max(66, Math.floor(820 / charCount)));
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: y,
        display: "flex",
        justifyContent: "center",
        transform: `scale(${p}) rotate(${-2.5 + wob}deg)`,
        transformOrigin: "50% 50%",
      }}
    >
      <svg width={1040} height={size * 1.5} style={{ overflow: "visible" }}>
        <text
          x={520}
          y={size * 1.1 + 12}
          textAnchor="middle"
          fontFamily="Pretendard"
          fontWeight={900}
          fontSize={size}
          fill="#372b75"
          stroke="#372b75"
          strokeWidth={22}
          strokeLinejoin="round"
        >
          {text}
        </text>
        <text
          x={520}
          y={size * 1.1}
          textAnchor="middle"
          fontFamily="Pretendard"
          fontWeight={900}
          fontSize={size}
          fill={color}
          stroke={INDIGO}
          strokeWidth={18}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {text}
        </text>
      </svg>
    </div>
  );
};

const BrightNameplate: React.FC<{ tag: string; label: string; x: number; y: number; delay?: number }> = ({
  tag,
  label,
  x,
  y,
  delay = 4,
}) => {
  const f = useCurrentFrame();
  const p = pop(f, delay);
  if (f < delay) return null;
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(-50%,-50%) scale(${p})` }}>
      <div
        style={{
          background: "rgba(40,30,84,0.88)",
          border: "4px solid #ffffff",
          borderRadius: 16,
          padding: "10px 26px",
          fontSize: 36,
          fontWeight: 900,
          color: "#fff",
          whiteSpace: "nowrap",
          boxShadow: "0 8px 20px rgba(40,30,84,0.28)",
        }}
      >
        <span style={{ color: C.yellow }}>[{tag}]</span>{label ? ` ${label}` : ""}
      </div>
    </div>
  );
};

const CtaRouletteOverlay: React.FC<{ f: number; dur: number }> = ({ f, dur }) => {
  const landF = Math.round(dur * 0.45);
  const idx = f < landF ? Math.floor(f / 2.2) % 10 : 9;
  const landed = f >= landF;
  return (
    <>
      {/* Bright lavender-purple translucent veil (zero black) */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(170deg, rgba(108,76,224,0.72), rgba(143,91,255,0.68) 55%, rgba(255,143,199,0.68))",
        }}
      />
      <div style={{ position: "absolute", left: 90, top: 600, width: 900, display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 22 }}>
        {GAN.map(([g, col], i) => {
          const on = i === idx;
          const p = pop(f, i * 1.5);
          return (
            <div
              key={g}
              style={{
                height: 170,
                background: on ? col : "rgba(255,255,255,0.24)",
                border: `6px solid ${on ? "#fff" : "rgba(255,255,255,0.5)"}`,
                borderRadius: 22,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 84,
                fontWeight: 900,
                color: on ? INDIGO : "#fff",
                transform: `scale(${p * (on && landed ? 1.15 + 0.04 * Math.sin(f / 4) : 1)})`,
                boxShadow: on ? "0 0 42px rgba(255,255,255,0.75)" : "none",
              }}
            >
              {g}
            </div>
          );
        })}
      </div>
      {landed && <Sparkles x={890} y={880} r={140} delay={landF} />}
      {landed && <BrightNameplate tag="내 일간 × 올해 타이밍" label="무료 확인" x={540} y={1030} delay={landF} />}
      <div
        style={{
          position: "absolute",
          left: 140,
          top: 1130,
          width: 800,
          height: 120,
          background: C.yellow,
          border: `7px solid ${INDIGO}`,
          borderRadius: 999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 50,
          fontWeight: 900,
          color: INDIGO,
          boxShadow: `0 10px 0 ${INDIGO}`,
          transform: `scale(${pop(f, 10) * (1 + 0.03 * Math.sin(f / 5))})`,
        }}
      >
        프로필 링크에서 무료 확인 →
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1330, textAlign: "center", fontSize: 40, fontWeight: 800, color: "rgba(255,255,255,0.95)" }}>
        MBTIJU · 만세력 기반 무료 운세·타이밍
      </div>
    </>
  );
};

const FALLBACK_ACTIONS: VoxelAction[] = ["surprise", "think", "point", "nod", "cheer", "lean", "sway"];
const FALLBACK_CAMS: CamPreset[] = ["push", "orbitL", "close", "orbitR", "low", "wide", "high"];
const FALLBACK_EFFECTS: VoxelEffect[] = ["question", "dots", "spark", "none", "heart", "none", "spark"];

const SceneView: React.FC<{ s: DynamicSceneT; dur: number; isFirst: boolean; isLast: boolean; index: number; startF: number }> = ({
  s,
  dur,
  isFirst,
  isLast,
  index,
  startF,
}) => {
  const f = useCurrentFrame();
  const tAbs = (startF + f) / FPS;
  const speaking = s.words.some((w) => tAbs >= w.s - 0.03 && tAbs <= w.e + 0.05);
  const action = s.action || FALLBACK_ACTIONS[index % FALLBACK_ACTIONS.length];
  const camera = s.camera || FALLBACK_CAMS[index % FALLBACK_CAMS.length];
  const effect = s.effect || FALLBACK_EFFECTS[index % FALLBACK_EFFECTS.length];
  const backdrop: BackdropKey = s.backdrop || (isLast ? "sky" : "cafe");
  const mood: VoxelMood = s.mood || (isLast ? "joy" : isFirst ? "puzzled" : "happy");
  const palette: PaletteKey = s.palette || "water";
  const partnerPalette = s.partnerPalette === undefined ? null : s.partnerPalette;
  const showKw = Boolean(s.keyword) && !isFirst;

  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#dbe4ff" }}>
      <ThreeCanvas width={W} height={H} shadows>
        <BrightVoxelStage
          backdrop={backdrop}
          frame={f}
          dur={dur}
          mood={mood}
          palette={palette}
          partnerPalette={partnerPalette}
          talk
          speaking={speaking}
          action={action}
          partnerAction={s.partnerAction}
          effect={effect}
          camera={camera}
          variant={index}
          wave={isLast}
          jump={mood === "joy" && action === "cheer" ? true : isLast}
        />
      </ThreeCanvas>

      {/* Soft lavender/indigo gradient scrims (NO black boxes or black shadow) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: 500,
          background: "linear-gradient(180deg, rgba(42,34,88,0.22) 0%, rgba(42,34,88,0.08) 55%, rgba(42,34,88,0) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 480,
          background: "linear-gradient(0deg, rgba(42,34,88,0.26) 0%, rgba(42,34,88,0.10) 58%, rgba(42,34,88,0) 100%)",
        }}
      />

      {s.id === "secret" && <BrightNameplate tag="MBTI × 사주" label={DATA.category || "핵심 풀이"} x={540} y={185} delay={4} />}
      {DATA.heroTag && !isLast && (index === 0 || s.id === "saju_deep") && (
        <BrightNameplate tag={DATA.heroTag} label={DATA.heroLabel || ""} x={540} y={1370} delay={10} />
      )}
      {isLast && <CtaRouletteOverlay f={f} dur={dur} />}
      {showKw && <BrightKeyword text={s.keyword || ""} color={s.keywordColor || C.yellow} y={s.id === "secret" ? 285 : 245} />}
    </AbsoluteFill>
  );
};

const fitTitleSize = (line: string, base: number) => {
  const len = line.replace(/\s+/g, "").length;
  if (len <= 10) return base;
  if (len <= 14) return Math.round(base * 0.84);
  if (len <= 18) return Math.round(base * 0.72);
  return Math.round(base * 0.62);
};

const TopTitle: React.FC<{ lines: string[]; until: number }> = ({ lines, until }) => {
  const f = useCurrentFrame();
  if (f >= until) return null;
  const p = pop(f, 0);
  const line1 = lines[0] || DATA.title;
  const line2 = lines[1] || "";
  const s1 = fitTitleSize(line1, 86);
  const s2 = fitTitleSize(line2, 92);

  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 165, transform: `scale(${p})`, transformOrigin: "50% 30%" }}>
      <svg width={1080} height={340}>
        <text
          x={540}
          y={115}
          textAnchor="middle"
          fontFamily="Pretendard"
          fontWeight={900}
          fontSize={s1}
          fill="#ffffff"
          stroke={INDIGO}
          strokeWidth={18}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {line1}
        </text>
        {line2 && (
          <text
            x={540}
            y={245}
            textAnchor="middle"
            fontFamily="Pretendard"
            fontWeight={900}
            fontSize={s2}
            fill={C.yellow}
            stroke={INDIGO}
            strokeWidth={18}
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            {line2}
          </text>
        )}
      </svg>
    </div>
  );
};

const SUB_LEAD = 0.06; // 자막이 음성보다 살짝 먼저 뜨도록
const SUB_TAIL = 0.28; // 마지막 단어 뒤 유지 시간

const Subtitles: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const all = React.useMemo(() => DATA.scenes.flatMap((s) => clauses(s.words)), []);
  const idx = all.findIndex((c, i) => {
    const start = c[0].s - SUB_LEAD;
    const nextStart = all[i + 1] ? all[i + 1][0].s - SUB_LEAD : DATA.duration;
    const end = Math.min(nextStart, c[c.length - 1].e + SUB_TAIL);
    return t >= start && t < end;
  });
  if (idx < 0) return null;
  const c = all[idx];
  const local = f - secToF(c[0].s - SUB_LEAD);
  const p = appear(local, 0, 4);
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: 60,
        top: 1500,
        display: "flex",
        justifyContent: "center",
        flexWrap: "wrap",
        columnGap: 18,
        rowGap: 4,
        transform: `translateY(${(1 - p) * 14}px)`,
        opacity: p,
      }}
    >
      {c.map((w, i) => {
        const started = t >= w.s - 0.02;
        const current = started && t < w.e;
        return (
          <span
            key={i}
            style={{
              fontSize: 64,
              fontWeight: 900,
              lineHeight: 1.25,
              color: current ? "#ffe066" : started ? "#ffffff" : "rgba(255,255,255,0.62)",
              WebkitTextStroke: `13px ${INDIGO}`,
              paintOrder: "stroke fill",
              textShadow: "0 5px 0 rgba(40,30,84,0.35)",
              display: "inline-block",
              transform: current ? "scale(1.07)" : "scale(1)",
            }}
          >
            {w.w}
          </span>
        );
      })}
    </div>
  );
};

export const DynamicThreeVoxelReel: React.FC = () => {
  const total = Math.max(90, Math.ceil(DATA.duration * FPS));
  const firstScene = DATA.scenes[0];
  const audioRel = DATA.audioFile || "audio/voice_auto.wav";
  const hookLines = DATA.hookLines?.length ? DATA.hookLines : [DATA.title];

  return (
    <AbsoluteFill style={{ background: "#dbe4ff", fontFamily: "Pretendard" }}>
      {DATA.scenes.map((s, i) => {
        const from = secToF(s.start);
        const to = i + 1 < DATA.scenes.length ? secToF(DATA.scenes[i + 1].start) : total;
        const dur = Math.max(1, to - from);
        return (
          <Sequence key={`${s.id}-${i}`} from={from} durationInFrames={dur}>
            <SceneView s={s} dur={dur} isFirst={i === 0} isLast={i === DATA.scenes.length - 1 || s.id === "cta"} index={i} startF={from} />
          </Sequence>
        );
      })}
      <TopTitle lines={hookLines} until={secToF(firstScene?.end ?? 5.5)} />
      <Subtitles />
      <div
        style={{
          position: "absolute",
          right: 40,
          top: 70,
          fontSize: 34,
          fontWeight: 900,
          color: "#281e54",
          textShadow: "0 2px 0 rgba(255,255,255,0.75)",
        }}
      >
        MBTIJU
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 40,
          textAlign: "center",
          fontSize: 26,
          fontWeight: 700,
          color: "rgba(255,255,255,0.92)",
          textShadow: "0 2px 6px rgba(40,30,84,0.45)",
        }}
      >
        사주는 재미로 봐주세요 :)
      </div>
      <Audio src={staticFile(audioRel)} />
      <Audio src={staticFile("audio/bgm.wav")} volume={0.14} loop />
      {DATA.scenes.map((s, i) => (
        <Sequence key={`sfx-${s.id}-${i}`} from={secToF(s.start)} durationInFrames={20}>
          <Audio src={staticFile(i === 0 || s.id === "secret" ? "audio/pop.wav" : "audio/whoosh.wav")} volume={0.48} />
        </Sequence>
      ))}
      {DATA.scenes.filter((s, i) => Boolean(s.keyword) && i > 0).map((s, i) => (
        <Sequence key={`kw-${s.id}-${i}`} from={secToF(s.start) + 2} durationInFrames={20}>
          <Audio src={staticFile("audio/pop.wav")} volume={0.42} />
        </Sequence>
      ))}
      {DATA.scenes
        .filter((s, i) => i === DATA.scenes.length - 1 || s.id === "solution" || s.id === "cta")
        .map((s, i) => {
          const isLast = s.id === "cta";
          const off = isLast ? Math.round((s.end - s.start) * FPS * 0.45) : 10;
          return (
            <Sequence key={`ding-${s.id}-${i}`} from={secToF(s.start) + off} durationInFrames={40}>
              <Audio src={staticFile("audio/ding.wav")} volume={0.48} />
            </Sequence>
          );
        })}
    </AbsoluteFill>
  );
};
