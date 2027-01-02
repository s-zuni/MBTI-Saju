/**
 * "만약 A 사주와 B 사주가 연애한다면?" 상황극 포맷.
 * 공통 규칙(2026-12-17 개편): 30초 안팎 · 씬당 카메라 1개(씬 안 컷 없음) · 씬 사이 크로스페이드
 * · 소품·칩은 필요한 씬에만 · 온도계 폐지
 * · 챕터 제목 · 영상 안 판매 문구는 마지막 1초 엔드카드만 · 첫 프레임 = 커버.
 */
import React from "react";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import active from "../data/active_whatif_reel.json";
import { appear, clamp, easeOut, pop, secToF, soft } from "./anim";
import { FPS, H, W } from "./theme";
import { BackdropKey, BrightVoxelStage, CamPreset, PaletteKey } from "./three/BrightVoxelScenes";
import { VoxelAction, VoxelEffect } from "./three/VoxelCharacter";
import { FocusDim, MG, MotionGraphic } from "./MotionGraphics";

type Word = { w: string; s: number; e: number };
type SceneT = {
  id: string;
  text: string;
  chapter?: string;
  chip?: string;
  prop?: PropKind;
  gauge: number;
  gaugeLabel?: string;
  backdrop: BackdropKey;
  cams: CamPreset[];
  solo?: PaletteKey;
  action?: VoxelAction;
  partnerAction?: VoxelAction;
  effect?: VoxelEffect;
  /** 시리즈 2: 뒤쪽 군중(= 주인공 팔레트) 표시 */
  crowd?: boolean;
  /** 시리즈 2: 점수표 씬 */
  scores?: { label: string; value: string }[];
  /** 필요한 순간에만 올리는 2D 모션그래픽 (켜지면 3D를 눌러 시선 집중, 소품·칩은 숨김) */
  mg?: MG;
  start: number;
  end: number;
  words: Word[];
};
type PropKind =
  | "letter" | "calendar" | "checklist" | "wave" | "flame" | "bubbles" | "phone" | "xmark" | "question" | "sunriver"
  | "ring" | "suitcase" | "clock" | "bulb" | "heartbreak" | "house";
type CastT = { name: string; gender?: string; sub: string; traits: string[]; palette: PaletteKey; color: string };
/** 자동화(pipeline/whatif_runner.py)가 매 편 덮어쓰는 단일 입력 파일 */
type ActiveT = {
  id: string;
  title: string;
  titleLines: string[];
  endCard: string;
  hero: CastT;
  partner: CastT;
  gaugeTitle?: string;
  startGauge?: number;
  /** false면 상단 온도계를 숨긴다 (시리즈 2 '온 세상이 ○○라면') */
  showGauge?: boolean;
  audioFile: string;
  duration: number;
  scenes: SceneT[];
  /** "zh" 이면 중국어 편(샤오홍슈용): 간체 폰트 폴백, 자막 토큰 사이 간격 없음 */
  lang?: string;
  /** 하단 고지 문구 (기본: 한국어) */
  disclaimer?: string;
  /** 선택적 시리즈 번호 배지 (예: "짝사랑 08") */
  seriesBadge?: string;
};

const DATA = active as unknown as ActiveT;
const SCENES = DATA.scenes;
const DURATION = DATA.duration;
const TITLE_LINES: string[] = DATA.titleLines;
const END_CARD: string = DATA.endCard;
const INK = "#281e54";
const HERO: PaletteKey = DATA.hero.palette;
const PARTNER: PaletteKey = DATA.partner.palette;
/** 씬 사이 크로스페이드 길이(프레임). 하드컷 대신 부드럽게 이어 붙인다 (2026-12-17) */
const XFADE = 9;
const IS_ZH = DATA.lang === "zh";
/** Pretendard 에는 간체 한자가 없어 중국어 편은 시스템 중국어 폰트로 폴백 */
const FONT = IS_ZH ? "Pretendard, 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', sans-serif" : "Pretendard";
const DISCLAIMER = DATA.disclaimer || "사주는 재미로 봐주세요 :)";
const PUNCT_END = /[,.?!，。？！、…]$/;
const PUNCT_ALL = /[\s,.?!，。？！、…]/g;
const CLAUSE_MAX = IS_ZH ? 11 : 14;

/* ---------- 공통 텍스트 ---------- */
const Outlined: React.FC<{ text: string; size: number; color: string; y: number; stroke?: number }> = ({ text, size, color, y, stroke = 18 }) => (
  <text
    x={540}
    y={y}
    textAnchor="middle"
    fontFamily={FONT}
    fontWeight={900}
    fontSize={size}
    fill={color}
    stroke={INK}
    strokeWidth={stroke}
    strokeLinejoin="round"
    paintOrder="stroke"
  >
    {text}
  </text>
);

const fit = (line: string, base: number, maxChars = 11) => {
  const len = line.replace(/\s+/g, "").length;
  return len <= maxChars ? base : Math.round((base * maxChars) / len);
};

/** 인스타 프로필 그리드는 1080x1920 릴스를 4:5로 중앙 크롭(위아래 285px 잘림). 썸네일 글자는 이 안쪽에 둔다. */
const COVER_TITLE_TOP = 330;
const TopTitle: React.FC<{ until: number; cover: boolean }> = ({ until, cover }) => {
  const f = useCurrentFrame();
  if (!cover && f >= until) return null;
  // 첫 프레임부터 완성된 상태(= 커버). 끝날 때만 살짝 줄어들며 퇴장
  const out = cover ? 0 : interpolate(f, [until - 6, until], [0, 1], clamp);
  return (
    <>
      {DATA.seriesBadge && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: cover ? 255 : 42,
            display: "flex",
            justifyContent: "center",
            opacity: 1 - out,
          }}
        >
          <div
            style={{
              background: INK,
              color: "#ffe066",
              borderRadius: 999,
              padding: "6px 24px 8px",
              fontSize: 30,
              fontWeight: 900,
              letterSpacing: 1,
              boxShadow: "0 4px 12px rgba(40,30,84,0.28)",
            }}
          >
            {DATA.seriesBadge}
          </div>
        </div>
      )}
      <svg width={1080} height={340} style={{ position: "absolute", left: 0, top: cover ? COVER_TITLE_TOP : 110, opacity: 1 - out, transform: `scale(${1 - out * 0.15})` }}>
        <Outlined text={TITLE_LINES[0]} size={fit(TITLE_LINES[0], cover ? 104 : 92, cover ? 10 : 11)} color="#ffffff" y={110} />
        <Outlined text={TITLE_LINES[1] || ""} size={fit(TITLE_LINES[1] || "", cover ? 128 : 112, cover ? 9 : 11)} color="#ffe066" y={cover ? 262 : 250} />
      </svg>
    </>
  );
};

const Chapter: React.FC<{ text: string; startF: number }> = ({ text, startF }) => {
  const f = useCurrentFrame();
  const p = soft(f, startF);
  return (
    <svg width={1080} height={200} style={{ position: "absolute", left: 0, top: 165, opacity: Math.min(1, p * 1.2), transform: `scale(${0.9 + 0.1 * p}) rotate(-2deg)`, transformOrigin: "50% 50%" }}>
      <Outlined text={text} size={fit(text, 120, 6)} color="#8ce99a" y={140} stroke={20} />
    </svg>
  );
};

/* ---------- #특징 칩 ---------- */
const Chip: React.FC<{ text: string; startF: number }> = ({ text, startF }) => {
  const f = useCurrentFrame();
  const p = soft(f, startF + 6);
  if (f < startF + 6) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 680, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          transform: `scale(${0.85 + 0.15 * p}) rotate(-3deg)`,
          opacity: Math.min(1, p * 1.2),
          background: "#ffe066",
          color: INK,
          border: `6px solid ${INK}`,
          borderRadius: 999,
          padding: "6px 30px 10px",
          fontSize: 50,
          fontWeight: 900,
          boxShadow: `0 7px 0 ${INK}`,
        }}
      >
        {text}
      </div>
    </div>
  );
};

/* ---------- 이름표 (훅) ---------- */
const Plate: React.FC<{ x: number; y: number; name: string; sub: string; traits: string[]; color: string; delay: number; cover: boolean }> = ({
  x,
  y,
  name,
  sub,
  traits,
  color,
  delay,
  cover,
}) => {
  const f = useCurrentFrame();
  const p = cover ? 1 : pop(f, delay);
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(-50%,0) scale(${p})`, transformOrigin: "50% 100%", textAlign: "center" }}>
      <div style={{ fontSize: 72, fontWeight: 900, whiteSpace: "nowrap", color, WebkitTextStroke: `13px ${INK}`, paintOrder: "stroke fill", lineHeight: 1.1 }}>{name}</div>
      {!cover && <div style={{ fontSize: 38, fontWeight: 900, whiteSpace: "nowrap", color: "#fff", WebkitTextStroke: `9px ${INK}`, paintOrder: "stroke fill", marginTop: 2 }}>{sub}</div>}
      <div style={{ display: cover ? "none" : "flex", gap: 8, justifyContent: "center", marginTop: 10 }}>
        {traits.map((t) => (
          <span key={t} style={{ background: "#fff", color: INK, border: `4px solid ${INK}`, borderRadius: 999, padding: "2px 14px 5px", fontSize: 32, fontWeight: 900, whiteSpace: "nowrap" }}>
            {t}
          </span>
        ))}
      </div>
    </div>
  );
};

/* ---------- 소품 스티커 (SVG, 외부 에셋 없음) ---------- */
const PropArt: React.FC<{ kind: PropKind; f: number }> = ({ kind, f }) => {
  const sw = 8;
  switch (kind) {
    case "letter":
      return (
        <g>
          <rect x={20} y={50} width={160} height={110} rx={10} fill="#fff" stroke={INK} strokeWidth={sw} />
          <path d="M20 58 L100 118 L180 58" fill="none" stroke={INK} strokeWidth={sw} strokeLinejoin="round" />
          <path d="M100 150 C70 128 62 112 72 100 C82 90 96 94 100 104 C104 94 118 90 128 100 C138 112 130 128 100 150Z" fill="#ff6b6b" stroke={INK} strokeWidth={6} />
        </g>
      );
    case "calendar":
      return (
        <g>
          <rect x={25} y={30} width={150} height={150} rx={14} fill="#fff" stroke={INK} strokeWidth={sw} />
          <rect x={25} y={30} width={150} height={46} rx={10} fill="#ff6b6b" stroke={INK} strokeWidth={sw} />
          <rect x={55} y={16} width={14} height={30} rx={6} fill={INK} />
          <rect x={131} y={16} width={14} height={30} rx={6} fill={INK} />
          <text x={100} y={150} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={60} fill={INK}>
            D+7
          </text>
        </g>
      );
    case "checklist":
      return (
        <g>
          <rect x={35} y={10} width={130} height={180} rx={10} fill="#fff" stroke={INK} strokeWidth={sw} />
          {Array.from({ length: 5 }).map((_, i) => (
            <g key={i}>
              <path d={`M52 ${42 + i * 30} l8 8 l14 -16`} fill="none" stroke="#40c057" strokeWidth={7} strokeLinecap="round" />
              <rect x={84} y={38 + i * 30} width={62} height={10} rx={5} fill="#ced4da" />
            </g>
          ))}
          <circle cx={160} cy={160} r={34} fill="#ffe066" stroke={INK} strokeWidth={sw} />
          <text x={160} y={174} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={40} fill={INK}>
            10
          </text>
        </g>
      );
    case "wave":
      return (
        <g>
          {[0, 1, 2].map((i) => {
            const o = Math.sin(f / 6 + i) * 8;
            return (
              <path
                key={i}
                d={`M10 ${70 + i * 40} q30 -30 60 0 t60 0 t60 0 v40 h-180z`}
                transform={`translate(${o},0)`}
                fill={["#a5d8ff", "#4dabf7", "#1c7ed6"][i]}
                stroke={INK}
                strokeWidth={6}
              />
            );
          })}
        </g>
      );
    case "flame": {
      const s = 1 + Math.sin(f / 2.5) * 0.06;
      return (
        <g transform={`translate(100,190) scale(${s}) translate(-100,-190)`}>
          <path d="M100 15 C130 60 170 80 160 135 C152 175 125 190 100 190 C75 190 45 175 40 135 C34 95 70 90 72 55 C90 75 92 95 100 100 C110 75 95 45 100 15Z" fill="#ff922b" stroke={INK} strokeWidth={sw} />
          <path d="M100 95 C118 120 135 135 128 160 C122 180 78 180 72 160 C68 140 88 132 100 95Z" fill="#ffe066" />
        </g>
      );
    }
    case "bubbles":
      return (
        <g>
          {[
            [70, 150, 30],
            [130, 110, 22],
            [80, 70, 16],
            [140, 40, 12],
          ].map(([cx, cy, r], i) => (
            <circle key={i} cx={cx} cy={cy - ((f * 2 + i * 20) % 30)} r={r} fill="#d0ebff" stroke={INK} strokeWidth={6} />
          ))}
        </g>
      );
    case "phone":
      return (
        <g>
          <rect x={45} y={10} width={110} height={180} rx={18} fill={INK} />
          <rect x={55} y={28} width={90} height={140} rx={8} fill="#e7f5ff" />
          <rect x={62} y={110} width={58} height={34} rx={14} fill="#fff" stroke={INK} strokeWidth={4} />
          <text x={91} y={136} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={26} fill={INK}>
            ㅇㅇ
          </text>
          <circle cx={150} cy={22} r={32} fill="#ff6b6b" stroke={INK} strokeWidth={6} />
          <text x={150} y={33} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={30} fill="#fff">
            99+
          </text>
        </g>
      );
    case "xmark":
      return (
        <g>
          <path d="M40 40 L160 160 M160 40 L40 160" stroke={INK} strokeWidth={46} strokeLinecap="round" />
          <path d="M40 40 L160 160 M160 40 L40 160" stroke="#ff6b6b" strokeWidth={30} strokeLinecap="round" />
        </g>
      );
    case "question":
      return (
        <text x={100} y={175} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={190} fill="#ffe066" stroke={INK} strokeWidth={12} paintOrder="stroke">
          ?
        </text>
      );
    case "sunriver":
      return (
        <g>
          {Array.from({ length: 8 }).map((_, i) => {
            const a = (i / 8) * Math.PI * 2 + f / 30;
            return <rect key={i} x={96} y={10} width={8} height={22} rx={4} fill="#ffd43b" transform={`rotate(${(a * 180) / Math.PI} 100 75)`} />;
          })}
          <circle cx={100} cy={75} r={40} fill="#ffd43b" stroke={INK} strokeWidth={sw} />
          <rect x={10} y={128} width={180} height={62} rx={12} fill="#4dabf7" stroke={INK} strokeWidth={sw} />
          {[0, 1, 2].map((i) => (
            <rect key={i} x={80 + Math.sin(f / 5 + i) * 6} y={140 + i * 15} width={40 - i * 8} height={7} rx={3} fill="#fff3bf" />
          ))}
        </g>
      );
    case "ring":
      return (
        <g>
          <circle cx={100} cy={125} r={55} fill="none" stroke={INK} strokeWidth={26} />
          <circle cx={100} cy={125} r={55} fill="none" stroke="#ffd43b" strokeWidth={14} />
          <path d="M70 55 L100 20 L130 55 L100 80Z" fill="#d0ebff" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          {Math.sin(f / 4) > 0 && <path d="M150 30 l6 14 l14 6 l-14 6 l-6 14 l-6 -14 l-14 -6 l14 -6z" fill="#fff" stroke={INK} strokeWidth={3} />}
        </g>
      );
    case "suitcase":
      return (
        <g>
          <rect x={70} y={22} width={60} height={34} rx={10} fill="none" stroke={INK} strokeWidth={sw} />
          <rect x={30} y={50} width={140} height={130} rx={16} fill="#ff922b" stroke={INK} strokeWidth={sw} />
          <rect x={30} y={95} width={140} height={14} fill="#fff3bf" stroke={INK} strokeWidth={4} />
          <rect x={58} y={60} width={10} height={110} fill={INK} opacity={0.25} />
          <rect x={132} y={60} width={10} height={110} fill={INK} opacity={0.25} />
        </g>
      );
    case "clock": {
      const a = f * 12;
      return (
        <g>
          <circle cx={100} cy={105} r={78} fill="#fff" stroke={INK} strokeWidth={sw} />
          <rect x={96} y={50} width={8} height={58} rx={4} fill={INK} transform={`rotate(${a} 100 105)`} />
          <rect x={96} y={70} width={8} height={38} rx={4} fill="#ff6b6b" transform={`rotate(${a / 12 + 90} 100 105)`} />
          <circle cx={100} cy={105} r={9} fill={INK} />
        </g>
      );
    }
    case "bulb":
      return (
        <g>
          <circle cx={100} cy={85} r={60} fill="#ffe066" stroke={INK} strokeWidth={sw} opacity={0.7 + 0.3 * Math.abs(Math.sin(f / 5))} />
          <rect x={72} y={140} width={56} height={40} rx={8} fill="#adb5bd" stroke={INK} strokeWidth={sw} />
          <path d="M85 100 L100 70 L115 100" fill="none" stroke={INK} strokeWidth={6} />
        </g>
      );
    case "heartbreak":
      return (
        <g>
          <path d="M100 180 C40 135 15 100 30 65 C45 32 85 35 100 65 C115 35 155 32 170 65 C185 100 160 135 100 180Z" fill="#ff6b6b" stroke={INK} strokeWidth={sw} />
          <path d="M100 65 L85 100 L112 118 L92 160" fill="none" stroke={INK} strokeWidth={8} strokeLinejoin="round" />
        </g>
      );
    case "house":
      return (
        <g>
          <path d="M20 95 L100 25 L180 95Z" fill="#ff8787" stroke={INK} strokeWidth={sw} strokeLinejoin="round" />
          <rect x={40} y={92} width={120} height={88} fill="#fff4e6" stroke={INK} strokeWidth={sw} />
          <rect x={86} y={125} width={30} height={55} fill="#a9744f" stroke={INK} strokeWidth={5} />
          <rect x={52} y={110} width={24} height={24} fill="#a5d8ff" stroke={INK} strokeWidth={5} />
        </g>
      );
  }
};

const PROP_POS: Record<PropKind, [number, number]> = {
  letter: [790, 760],
  calendar: [800, 760],
  checklist: [270, 760],
  wave: [800, 780],
  flame: [800, 740],
  bubbles: [800, 760],
  phone: [810, 760],
  xmark: [540, 820],
  question: [540, 760],
  sunriver: [540, 900],
  ring: [800, 760],
  suitcase: [800, 780],
  clock: [800, 760],
  bulb: [270, 760],
  heartbreak: [540, 820],
  house: [800, 780],
};

const Prop: React.FC<{ kind: PropKind; startF: number }> = ({ kind, startF }) => {
  const f = useCurrentFrame();
  const local = f - startF - 8;
  if (local < 0) return null;
  const p = soft(local, 0);
  const [x, y] = PROP_POS[kind];
  const size = kind === "xmark" || kind === "sunriver" ? 360 : 260;
  const rot = Math.sin(local / 14) * 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      style={{ position: "absolute", left: x - size / 2, top: y - size / 2, opacity: Math.min(1, p * 1.2), transform: `scale(${0.8 + 0.2 * p}) rotate(${rot}deg)`, overflow: "visible", filter: "drop-shadow(0 10px 0 rgba(40,30,84,0.25))" }}
    >
      <PropArt kind={kind} f={local} />
    </svg>
  );
};

/* ---------- 점수표 (시리즈 2: "정리하면, 평화지수 99점, ...") ---------- */
const ScoreBoard: React.FC<{ s: SceneT; startF: number; cover: boolean }> = ({ s, startF, cover }) => {
  const f = useCurrentFrame();
  const rows = s.scores || [];
  // 각 행은 내레이션에서 그 항목 이름이 불리는 순간 튀어나온다 (못 찾으면 균등 분배)
  const appearAt = rows.map((r, i) => {
    const key = r.label.replace(/\s/g, "").slice(0, 2);
    const w = s.words.find((x) => x.w.replace(/\s/g, "").includes(key));
    const t = w ? w.s : s.start + ((s.end - s.start) * (i + 1)) / (rows.length + 1);
    return secToF(t) - startF;
  });
  return (
    <div style={{ position: "absolute", left: 110, right: 110, top: 520, display: "flex", flexDirection: "column", gap: 22 }}>
      {rows.map((r, i) => {
        const p = cover ? 1 : pop(f, appearAt[i]);
        if (!cover && f < appearAt[i]) return null;
        const good = i < 2;
        return (
          <div
            key={i}
            style={{
              transform: `scale(${p}) rotate(${good ? -1.5 : 1.5}deg)`,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              background: good ? "#ffffff" : "#ffe3e3",
              border: `6px solid ${INK}`,
              borderRadius: 28,
              padding: "12px 34px 16px",
              boxShadow: `0 8px 0 ${INK}`,
              fontWeight: 900,
              color: INK,
            }}
          >
            <span style={{ fontSize: 54 }}>{r.label}</span>
            <span style={{ fontSize: 64, color: good ? "#2f9e44" : "#e03131" }}>{r.value}</span>
          </div>
        );
      })}
    </div>
  );
};

/* ---------- 씬 ---------- */
/**
 * 씬 하나 = 카메라 하나가 씬 길이 동안 천천히 움직인다(씬 안 컷 분할·플래시 없음, 2026-12-17).
 * Sequence는 lead 프레임 일찍 시작해 이전 씬 위로 서서히 겹쳐 들어온다(크로스페이드).
 * 소품·칩·모션그래픽은 전환이 끝난 뒤(= 씬 시작 시점)부터 나온다.
 */
const SceneView: React.FC<{ s: SceneT; index: number; dur: number; startF: number; lead: number; cover: boolean }> = ({ s, index, dur, startF, lead, cover }) => {
  const raw = useCurrentFrame();
  const f = raw - lead; // 씬 시작 기준 프레임 (전환 중엔 음수)
  const f3d = Math.max(0, f);
  const fadeIn = lead > 0 ? interpolate(raw, [0, lead], [0, 1], { ...clamp, easing: easeOut }) : 1;
  const tAbs = (startF + f) / FPS;
  const camera = s.cams[0] || "front";
  const speaking = s.words.some((w) => tAbs >= w.s - 0.03 && tAbs <= w.e + 0.05);
  const solo = s.solo;
  const isHook = index === 0;
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#dbe4ff", opacity: fadeIn }}>
      <AbsoluteFill>
        <ThreeCanvas width={W} height={H} shadows>
          <BrightVoxelStage
            backdrop={s.backdrop}
            frame={f3d}
            dur={dur}
            mood={["reveal", "tag", "verdict", "bright", "next", "score"].includes(s.id) ? "joy" : ["clash", "crisis", "problem"].includes(s.id) ? "tired" : "happy"}
            palette={solo || HERO}
            partnerPalette={solo ? null : PARTNER}
            talk
            speaking={speaking}
            action={s.action}
            partnerAction={s.partnerAction}
            effect={s.effect}
            camera={camera}
            variant={index}
            coverMode={isHook}
            jump={s.id === "reveal" || s.id === "shift"}
            crowd={s.crowd ? PARTNER : null}
            heroGender={DATA.hero.gender}
            partnerGender={DATA.partner.gender}
          />
        </ThreeCanvas>
      </AbsoluteFill>
      {/* 글자 가독성용 그라디언트 (박스 아님) */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 720, background: "linear-gradient(180deg, rgba(40,30,84,0.32), rgba(40,30,84,0))" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 560, background: "linear-gradient(0deg, rgba(40,30,84,0.34), rgba(40,30,84,0))" }} />
      <Sequence from={lead} layout="none">
        {isHook && (
          <>
            <Plate x={280} y={cover ? 690 : 700} name={`${DATA.hero.name}${DATA.hero.gender ? " " + DATA.hero.gender : ""}`} sub={DATA.hero.sub} traits={DATA.hero.traits} color={DATA.hero.color} delay={8} cover={cover} />
            <Plate x={800} y={cover ? 690 : 700} name={`${DATA.partner.name}${DATA.partner.gender ? " " + DATA.partner.gender : ""}`} sub={DATA.partner.sub} traits={DATA.partner.traits} color={DATA.partner.color} delay={14} cover={cover} />
          </>
        )}
        {s.mg && !cover && <FocusDim f={f3d} />}
        {s.mg && !cover && <MotionGraphic mg={s.mg} f={f3d} />}
        {s.scores && <ScoreBoard s={s} startF={startF} cover={cover} />}
        {s.prop && !s.mg && <Prop kind={s.prop} startF={0} />}
        {s.chip && !s.mg && <Chip text={s.chip} startF={0} />}
      </Sequence>
    </AbsoluteFill>
  );
};

/* ---------- 자막 (절 단위 + 단어 강조) ---------- */
const clauses = (words: Word[]) => {
  const out: Word[][] = [];
  let cur: Word[] = [];
  let chars = 0;
  words.forEach((w, i) => {
    cur.push(w);
    chars += w.w.replace(PUNCT_ALL, "").length;
    const next = words[i + 1];
    const nextLen = next ? next.w.replace(PUNCT_ALL, "").length : 0;
    if (PUNCT_END.test(w.w) || chars + nextLen > CLAUSE_MAX) {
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
    const nextStart = all[i + 1] ? all[i + 1][0].s - 0.06 : DURATION;
    return t >= start && t < Math.min(nextStart, c[c.length - 1].e + 0.3);
  });
  if (idx < 0) return null;
  const c = all[idx];
  return (
    <div style={{ position: "absolute", left: 60, right: 60, top: 1480, display: "flex", justifyContent: "center", flexWrap: "wrap", columnGap: IS_ZH ? 0 : 18 }}>
      {c.map((w, i) => {
        const started = t >= w.s - 0.02;
        if (!started) return null; // 레퍼런스처럼 말하는 순서대로 단어가 쌓인다
        const current = t < w.e;
        const p = appear((t - w.s + 0.02) * FPS, 0, 4);
        return (
          <span
            key={i}
            style={{
              fontSize: 70,
              fontWeight: 900,
              lineHeight: 1.25,
              color: current ? "#ffe066" : "#ffffff",
              WebkitTextStroke: `14px ${INK}`,
              paintOrder: "stroke fill",
              display: "inline-block",
              transform: `scale(${0.85 + 0.15 * p + (current ? 0.05 : 0)})`,
              opacity: p,
            }}
          >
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
      <div
        style={{
          transform: `scale(${p})`,
          background: "#ffe066",
          color: INK,
          border: `6px solid ${INK}`,
          borderRadius: 999,
          padding: "8px 36px 12px",
          fontSize: 46,
          fontWeight: 900,
          boxShadow: `0 7px 0 ${INK}`,
        }}
      >
        {END_CARD}
      </div>
    </div>
  );
};

export const WHATIF_FRAMES = Math.ceil(DURATION * FPS);

export const WhatIfReel: React.FC<{ cover?: boolean }> = ({ cover = false }) => {
  const total = WHATIF_FRAMES;
  // 챕터는 다음 챕터가 나올 때까지 유지
  const chapterSpans = SCENES.map((s, i) => ({ s, i })).filter(({ s }) => s.chapter);
  return (
    <AbsoluteFill lang={IS_ZH ? "zh-Hans" : "ko"} style={{ background: "#dbe4ff", fontFamily: FONT }}>
      {SCENES.map((s, i) => {
        const from = secToF(s.start);
        const to = i + 1 < SCENES.length ? secToF(SCENES[i + 1].start) : total;
        if (cover && i > 0) return null;
        // 첫 씬 외에는 XFADE 프레임 일찍 시작해 이전 씬 위로 겹쳐 들어온다 (이전 씬은 from까지 그대로 유지)
        const lead = i === 0 || cover ? 0 : Math.min(XFADE, Math.max(0, from - secToF(SCENES[i - 1].start) - 1));
        return (
          <Sequence key={s.id} from={from - lead} durationInFrames={Math.max(1, to - from + lead)}>
            <SceneView s={s} index={i} dur={to - from} startF={from} lead={lead} cover={cover} />
          </Sequence>
        );
      })}
      <TopTitle until={secToF(SCENES[0].end)} cover={cover} />
      {!cover &&
        chapterSpans.map(({ s }, j) => {
          const from = secToF(s.start);
          const next = chapterSpans[j + 1];
          const to = next ? secToF(next.s.start) : total;
          return (
            <Sequence key={`ch-${s.id}`} from={from} durationInFrames={to - from}>
              <Chapter text={s.chapter!} startF={0} />
            </Sequence>
          );
        })}
      {!cover && <Subtitles />}
      {!cover && <EndCard fromF={total - 40} />}
      <div style={{ position: "absolute", right: 40, top: cover ? 1560 : 70, fontSize: 34, fontWeight: 900, color: "#fff", WebkitTextStroke: `8px ${INK}`, paintOrder: "stroke fill" }}>MBTIJU</div>
      {!cover && (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 40, textAlign: "center", fontSize: 26, fontWeight: 700, color: "rgba(255,255,255,0.92)", textShadow: "0 2px 6px rgba(40,30,84,0.5)" }}>
          {DISCLAIMER}
        </div>
      )}
      {!cover && (
        <>
          <Audio src={staticFile(DATA.audioFile)} />
          <Audio src={staticFile("audio/bgm.wav")} volume={0.13} loop />
          {/* 효과음은 절제: 컷마다 X. 챕터가 바뀔 때만 약한 휙, 모션그래픽이 '도착'하는 순간만 팝 */}
          {SCENES.filter((s, i) => i > 0 && s.chapter).map((s) => (
            <Sequence key={`ch-sfx-${s.id}`} from={secToF(s.start)} durationInFrames={12}>
              <Audio src={staticFile("audio/whoosh.wav")} volume={0.14} />
            </Sequence>
          ))}
          {SCENES.filter((s) => s.mg).map((s) => (
            <Sequence key={`mg-sfx-${s.id}`} from={secToF(s.start) + (s.mg!.type === "chat" ? 16 : s.mg!.type === "counter" ? 34 : s.mg!.type === "dday" ? 26 : s.mg!.type === "news" ? 2 : 8)} durationInFrames={12}>
              <Audio src={staticFile("audio/pop.wav")} volume={0.26} />
            </Sequence>
          ))}
          {SCENES.filter((s) => s.id === "reveal" || s.id === "score").slice(0, 1).map((s) => (
            <Sequence key="ding" from={secToF(s.start) + 6} durationInFrames={40}>
              <Audio src={staticFile("audio/ding.wav")} volume={0.32} />
            </Sequence>
          ))}
        </>
      )}
    </AbsoluteFill>
  );
};
