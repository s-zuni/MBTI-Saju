import React from "react";
import { useCurrentFrame } from "remotion";
import { pop } from "./anim";
import { C } from "./theme";

export type Mood = "smile" | "talk" | "tired" | "sleep" | "shock" | "happy";
export type Look = { skin: string; hair: string; shirt: string; pants?: string; sun?: boolean };

export const LOOKS: Record<string, Look> = {
  byeong: { skin: "#ffd9b3", hair: "#ff6a13", shirt: "#ffc21a", pants: "#3b2a6b", sun: true },
  wood: { skin: "#ffd9b3", hair: "#2e7d32", shirt: "#66bb6a", pants: "#2b3550" },
  water: { skin: "#f6cfa8", hair: "#1e3a8a", shirt: "#42a5f5", pants: "#263045" },
  metal: { skin: "#ffe0c2", hair: "#8d8d99", shirt: "#eceff1", pants: "#384057" },
  earth: { skin: "#f2c79b", hair: "#6d4c41", shirt: "#d7a86e", pants: "#3a2e2a" },
};

const R: React.FC<{ x: number; y: number; w: number; h: number; c: string; o?: number }> = ({ x, y, w, h, c, o }) => (
  <rect x={x} y={y} width={w} height={h} fill={c} opacity={o} />
);

/** 블록형 픽셀 캐릭터. 12칸 폭 그리드, u = 1칸 픽셀 크기 */
export const Char: React.FC<{
  look: Look;
  mood?: Mood;
  u?: number;
  wave?: boolean;
  talk?: boolean;
  bob?: number;
  phase?: number;
  jump?: boolean;
  dim?: number;
}> = ({ look, mood = "smile", u = 14, wave = false, talk = false, bob = 1, phase = 0, jump = false, dim = 0 }) => {
  const f = useCurrentFrame() + phase;
  const jumpY = jump ? -Math.abs(Math.sin(f / 5)) * 4.5 : 0;
  const y = Math.sin(f / 6) * 0.25 * bob + jumpY;
  const open = talk && Math.floor(f / 3.5) % 2 === 0;
  const armR = wave ? -110 + Math.sin(f / 2.6) * 28 : Math.sin(f / 9) * 5;
  const armL = jump ? 30 + Math.sin(f / 5) * 20 : -Math.sin(f / 9) * 5;
  const squash = talk ? 1 + (open ? 0.02 : 0) : 1;
  const ink = "#1d1426";
  const eyes = (() => {
    switch (mood) {
      case "happy":
        return (
          <>
            <R x={2.2} y={6} w={0.8} h={0.8} c={ink} />
            <R x={3} y={5.2} w={0.8} h={0.8} c={ink} />
            <R x={3.8} y={6} w={0.8} h={0.8} c={ink} />
            <R x={7.4} y={6} w={0.8} h={0.8} c={ink} />
            <R x={8.2} y={5.2} w={0.8} h={0.8} c={ink} />
            <R x={9} y={6} w={0.8} h={0.8} c={ink} />
          </>
        );
      case "tired":
      case "sleep":
        return (
          <>
            <R x={2.2} y={6.2} w={2.4} h={0.55} c={ink} />
            <R x={7.4} y={6.2} w={2.4} h={0.55} c={ink} />
            {mood === "tired" && (
              <>
                <R x={2.4} y={7} w={2} h={0.35} c="#b98a8a" o={0.6} />
                <R x={7.6} y={7} w={2} h={0.35} c="#b98a8a" o={0.6} />
              </>
            )}
          </>
        );
      case "shock":
        return (
          <>
            <R x={2.6} y={4.8} w={1.6} h={2} c={ink} />
            <R x={7.8} y={4.8} w={1.6} h={2} c={ink} />
            <R x={3.2} y={5} w={0.5} h={0.5} c="#fff" />
            <R x={8.4} y={5} w={0.5} h={0.5} c="#fff" />
          </>
        );
      default:
        return (
          <>
            <R x={3} y={5} w={1} h={1.8} c={ink} />
            <R x={8} y={5} w={1} h={1.8} c={ink} />
            <R x={3.15} y={5.15} w={0.4} h={0.4} c="#fff" />
            <R x={8.15} y={5.15} w={0.4} h={0.4} c="#fff" />
          </>
        );
    }
  })();
  const mouth = (() => {
    if (mood === "shock") return <R x={5.3} y={8.2} w={1.4} h={1.4} c="#7a1f2b" />;
    if (open) return <R x={4.9} y={8} w={2.2} h={1.5} c="#7a1f2b" />;
    if (mood === "tired" || mood === "sleep") return <R x={5.2} y={8.6} w={1.6} h={0.4} c="#7a1f2b" />;
    if (mood === "happy")
      return (
        <>
          <R x={4.6} y={8} w={2.8} h={0.9} c="#7a1f2b" />
          <R x={5.2} y={8.9} w={1.6} h={0.5} c="#7a1f2b" />
        </>
      );
    return (
      <>
        <R x={4.8} y={8} w={0.6} h={0.6} c="#7a1f2b" />
        <R x={5.4} y={8.6} w={1.2} h={0.6} c="#7a1f2b" />
        <R x={6.6} y={8} w={0.6} h={0.6} c="#7a1f2b" />
      </>
    );
  })();
  const pants = look.pants ?? "#2b2f45";
  const shade = "rgba(0,0,0,0.14)";
  const rayPulse = 0.7 + 0.3 * Math.sin(f / 4);
  return (
    <div style={{ width: 12 * u, height: 21 * u, transform: `translateY(${y * u}px) scaleY(${squash})`, transformOrigin: "50% 100%", filter: dim ? `brightness(${1 - dim})` : undefined }}>
      <svg width={12 * u} height={21 * u} viewBox="0 -3 12 21" shapeRendering="crispEdges" style={{ overflow: "visible" }}>
        {/* legs */}
        <R x={3} y={15} w={2.6} h={3} c={pants} />
        <R x={6.4} y={15} w={2.6} h={3} c={pants} />
        <R x={3} y={17.3} w={2.6} h={0.7} c="#151020" />
        <R x={6.4} y={17.3} w={2.6} h={0.7} c="#151020" />
        {/* arms */}
        <g transform={`rotate(${armL}, 2, 10.6)`}>
          <R x={0.6} y={10} w={1.6} h={4} c={look.shirt} />
          <R x={0.6} y={13.4} w={1.6} h={0.4} c={shade} />
          <R x={0.6} y={14} w={1.6} h={1} c={look.skin} />
        </g>
        <g transform={`rotate(${armR}, 10, 10.6)`}>
          <R x={9.8} y={10} w={1.6} h={4} c={look.shirt} />
          <R x={9.8} y={13.4} w={1.6} h={0.4} c={shade} />
          <R x={9.8} y={14} w={1.6} h={1} c={look.skin} />
        </g>
        {/* body */}
        <R x={2} y={10} w={8} h={5.2} c={look.shirt} />
        <R x={2} y={14.4} w={8} h={0.8} c={shade} />
        <R x={4.2} y={10} w={0.4} h={1.6} c="#fff" o={0.8} />
        <R x={7.4} y={10} w={0.4} h={1.6} c="#fff" o={0.8} />
        {look.sun && (
          <>
            <R x={5.2} y={11.6} w={1.6} h={1.6} c={C.orange} />
            <R x={5.6} y={11} w={0.8} h={0.5} c={C.orange} />
            <R x={5.6} y={13.3} w={0.8} h={0.5} c={C.orange} />
            <R x={4.6} y={12} w={0.5} h={0.8} c={C.orange} />
            <R x={6.9} y={12} w={0.5} h={0.8} c={C.orange} />
          </>
        )}
        {/* head */}
        <R x={0} y={0} w={12} h={10} c={look.skin} />
        <R x={0} y={9.2} w={12} h={0.8} c={shade} />
        <R x={0} y={0} w={12} h={2.6} c={look.hair} />
        <R x={0} y={2.6} w={1.4} h={3} c={look.hair} />
        <R x={10.6} y={2.6} w={1.4} h={2.2} c={look.hair} />
        <R x={2.6} y={2.6} w={3.4} h={1} c={look.hair} />
        <R x={1} y={0.4} w={3} h={0.5} c="#fff" o={0.25} />
        {eyes}
        <R x={1.6} y={7.3} w={1.4} h={0.8} c={C.pink} o={0.55} />
        <R x={9} y={7.3} w={1.4} h={0.8} c={C.pink} o={0.55} />
        {mouth}
        {look.sun && (
          <g opacity={rayPulse}>
            <R x={1} y={-1.8} w={1} h={1.4} c="#ffe14d" />
            <R x={3.4} y={-1.2} w={1} h={1} c="#ffb02e" />
            <R x={5.5} y={-2.8} w={1} h={2.4} c="#ffe14d" />
            <R x={7.6} y={-1.2} w={1} h={1} c="#ffb02e" />
            <R x={10} y={-1.8} w={1} h={1.4} c="#ffe14d" />
          </g>
        )}
      </svg>
    </div>
  );
};

/** 발밑 그림자 + 캐릭터를 캔버스 좌표(x=중심, y=발끝)에 배치 */
export const Placed: React.FC<{ x: number; y: number; u?: number; children: React.ReactNode; scale?: number; rot?: number }> = ({ x, y, u = 14, children, scale = 1, rot = 0 }) => (
  <div style={{ position: "absolute", left: x - 6 * u, top: y - 21 * u, width: 12 * u, height: 21 * u, transform: `scale(${scale}) rotate(${rot}deg)`, transformOrigin: "50% 100%" }}>
    <div style={{ position: "absolute", left: u * 1.5, top: u * 20.3, width: u * 9, height: u * 1.6, borderRadius: "50%", background: "rgba(0,0,0,0.22)" }} />
    {children}
  </div>
);

export const Nameplate: React.FC<{ tag: string; label: string; x: number; y: number; delay?: number }> = ({ tag, label, x, y, delay = 0 }) => {
  const f = useCurrentFrame();
  const p = pop(f, delay);
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(-50%,-50%) scale(${p})`, padding: "10px 26px", borderRadius: 14, background: "rgba(24,14,48,0.9)", border: "4px solid #fff", fontSize: 46, fontWeight: 800, color: "#fff", whiteSpace: "nowrap", boxShadow: "0 6px 0 rgba(0,0,0,0.35)" }}>
      <span style={{ color: C.yellow }}>[{tag}]</span> {label}
    </div>
  );
};

export const Bubble: React.FC<{ text: string; x: number; y: number; delay?: number; size?: number; tail?: "left" | "right" | "none"; bg?: string; color?: string }> = ({ text, x, y, delay = 0, size = 52, tail = "left", bg = "#fff", color = C.ink }) => {
  const f = useCurrentFrame();
  const p = pop(f, delay);
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(-50%,-100%) scale(${p})`, transformOrigin: tail === "right" ? "85% 100%" : "15% 100%" }}>
      <div style={{ background: bg, color, fontSize: size, fontWeight: 800, padding: "18px 30px", borderRadius: 30, border: `5px solid ${C.ink}`, whiteSpace: "nowrap", boxShadow: "0 7px 0 rgba(0,0,0,0.25)" }}>{text}</div>
      {tail !== "none" && (
        <div style={{ position: "absolute", bottom: -24, [tail === "left" ? "left" : "right"]: 46, width: 0, height: 0, borderLeft: "18px solid transparent", borderRight: "18px solid transparent", borderTop: `28px solid ${C.ink}` }} />
      )}
    </div>
  );
};

export const Battery: React.FC<{ level: number; x: number; y: number; blink?: boolean; scale?: number; label?: string }> = ({ level, x, y, blink, scale = 1, label }) => {
  const f = useCurrentFrame();
  const col = level < 0.2 ? "#ff3b4e" : level < 0.5 ? "#ffb02e" : "#3ee07a";
  const vis = blink && level < 0.2 ? (Math.floor(f / 6) % 2 === 0 ? 1 : 0.35) : 1;
  const bars = 5;
  const lit = Math.max(level > 0.01 ? 1 : 0, Math.round(level * bars));
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(-50%,-50%) scale(${scale})`, opacity: vis, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <div style={{ width: 220, height: 104, border: "10px solid #fff", borderRadius: 18, padding: 8, display: "flex", gap: 7, background: "rgba(0,0,0,0.35)", boxShadow: "0 6px 0 rgba(0,0,0,0.3)" }}>
          {Array.from({ length: bars }).map((_, i) => (
            <div key={i} style={{ flex: 1, background: i < lit ? col : "transparent", borderRadius: 4 }} />
          ))}
        </div>
        <div style={{ width: 16, height: 44, background: "#fff", borderRadius: "0 8px 8px 0" }} />
      </div>
      <div style={{ fontSize: 48, fontWeight: 900, color: "#fff", textShadow: "0 4px 0 rgba(0,0,0,0.5)" }}>{label ?? `${Math.round(level * 100)}%`}</div>
    </div>
  );
};

/** 픽셀 태양 (얼굴 포함, 광선 회전) */
export const PixelSun: React.FC<{ size: number; x: number; y: number; spin?: number; mood?: "smile" | "tired" }> = ({ size, x, y, spin = 1, mood = "smile" }) => {
  const f = useCurrentFrame();
  const rays = Array.from({ length: 12 });
  return (
    <div style={{ position: "absolute", left: x - size / 2, top: y - size / 2, width: size, height: size }}>
      <div style={{ position: "absolute", inset: -size * 0.6, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,214,64,0.55) 0%, rgba(255,160,40,0.18) 45%, rgba(255,160,40,0) 70%)" }} />
      <div style={{ position: "absolute", inset: 0, transform: `rotate(${f * 0.8 * spin}deg)` }}>
        {rays.map((_, i) => (
          <div key={i} style={{ position: "absolute", left: size / 2 - size * 0.05, top: -size * 0.32, width: size * 0.1, height: size * 0.24, background: i % 2 ? "#ffb02e" : "#ffe14d", transformOrigin: `50% ${size * 0.82}px`, transform: `rotate(${i * 30}deg) scaleY(${0.85 + 0.15 * Math.sin(f / 5 + i)})` }} />
        ))}
      </div>
      <div style={{ position: "absolute", inset: size * 0.08, background: "#ffd23f", borderRadius: size * 0.14, boxShadow: `inset 0 -${size * 0.06}px 0 #ffab1f, inset 0 ${size * 0.04}px 0 #fff2a8` }}>
        <svg viewBox="0 0 12 12" width="100%" height="100%" shapeRendering="crispEdges">
          {mood === "smile" ? (
            <>
              <rect x={3} y={4} width={1.2} height={2} fill="#5a2a00" />
              <rect x={7.8} y={4} width={1.2} height={2} fill="#5a2a00" />
              <rect x={4.6} y={7.6} width={2.8} height={0.9} fill="#5a2a00" />
              <rect x={4} y={7} width={0.7} height={0.7} fill="#5a2a00" />
              <rect x={7.3} y={7} width={0.7} height={0.7} fill="#5a2a00" />
            </>
          ) : (
            <>
              <rect x={2.6} y={5} width={2} height={0.6} fill="#5a2a00" />
              <rect x={7.4} y={5} width={2} height={0.6} fill="#5a2a00" />
              <rect x={5} y={8} width={2} height={0.5} fill="#5a2a00" />
            </>
          )}
          <rect x={1.6} y={6.6} width={1.4} height={0.8} fill="#ff7e5f" opacity={0.6} />
          <rect x={9} y={6.6} width={1.4} height={0.8} fill="#ff7e5f" opacity={0.6} />
        </svg>
      </div>
    </div>
  );
};

export const PixelCloud: React.FC<{ x: number; y: number; s?: number; o?: number }> = ({ x, y, s = 1, o = 0.95 }) => (
  <svg style={{ position: "absolute", left: x, top: y, opacity: o }} width={240 * s} height={90 * s} viewBox="0 0 24 9" shapeRendering="crispEdges">
    <rect x={4} y={3} width={16} height={6} fill="#fff" />
    <rect x={7} y={0} width={7} height={3} fill="#fff" />
    <rect x={14} y={1.5} width={4} height={1.5} fill="#fff" />
    <rect x={0} y={5} width={4} height={4} fill="#fff" />
    <rect x={20} y={5} width={4} height={4} fill="#fff" />
    <rect x={4} y={8} width={20} height={1} fill="#dbe9ff" />
  </svg>
);

/** 큰 키워드 팝 텍스트 (두꺼운 외곽선 + 입체 그림자) */
export const Keyword: React.FC<{ text: string; y?: number; delay?: number; color?: string; size?: number }> = ({ text, y = 330, delay = 2, color = "#fff", size = 150 }) => {
  const f = useCurrentFrame();
  const p = pop(f, delay);
  const wob = Math.sin((f - delay) / 7) * 1.5;
  if (f < delay) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: y, display: "flex", justifyContent: "center", transform: `scale(${p}) rotate(${-3 + wob}deg)`, transformOrigin: "50% 50%" }}>
      <svg width={1040} height={size * 1.5} style={{ overflow: "visible" }}>
        <text x={520} y={size * 1.1 + 14} textAnchor="middle" fontFamily="Pretendard" fontWeight={900} fontSize={size} fill="#2a1650" stroke="#2a1650" strokeWidth={26} strokeLinejoin="round">{text}</text>
        <text x={520} y={size * 1.1} textAnchor="middle" fontFamily="Pretendard" fontWeight={900} fontSize={size} fill={color} stroke="#1b1030" strokeWidth={22} strokeLinejoin="round" paintOrder="stroke">{text}</text>
      </svg>
    </div>
  );
};

export const Chip: React.FC<{ text: string; x: number; y: number; delay?: number; bg?: string; color?: string; size?: number; drift?: number }> = ({ text, x, y, delay = 0, bg = "#fff", color = C.ink, size = 46, drift = 1 }) => {
  const f = useCurrentFrame();
  const p = pop(f, delay);
  const dy = Math.max(0, f - delay) * -1.2 * drift;
  return (
    <div style={{ position: "absolute", left: x, top: y + dy, transform: `translate(-50%,-50%) scale(${p}) rotate(${Math.sin((f + x) / 9) * 5}deg)`, background: bg, color, fontWeight: 900, fontSize: size, padding: "10px 24px", borderRadius: 999, border: `4px solid ${C.ink}`, whiteSpace: "nowrap", boxShadow: "0 5px 0 rgba(0,0,0,0.25)" }}>
      {text}
    </div>
  );
};
