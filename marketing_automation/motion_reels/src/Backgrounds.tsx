import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { PixelCloud } from "./Pixel";

const Tiles: React.FC<{ top: number; a: string; b: string; size?: number }> = ({ top, a, b, size = 90 }) => (
  <div style={{ position: "absolute", left: -200, right: -200, top, bottom: -200, background: a, backgroundImage: `linear-gradient(45deg, ${b} 25%, transparent 25%, transparent 75%, ${b} 75%), linear-gradient(45deg, ${b} 25%, transparent 25%, transparent 75%, ${b} 75%)`, backgroundSize: `${size * 2}px ${size * 2}px`, backgroundPosition: `0 0, ${size}px ${size}px` }} />
);

const Lights: React.FC<{ y: number }> = ({ y }) => {
  const f = useCurrentFrame();
  const colors = ["#ffe9a8", "#ffd27a", "#ffb3c7", "#c9f0ff"];
  return (
    <svg style={{ position: "absolute", left: -40, top: y }} width={1160} height={160}>
      <path d={`M0 20 Q 290 130 580 40 T 1160 30`} stroke="#3a2416" strokeWidth={5} fill="none" />
      {Array.from({ length: 22 }).map((_, i) => {
        const t = i / 21;
        const x = t * 1160;
        const yy = t < 0.5 ? 20 + 110 * Math.sin(t * 2 * Math.PI) * 0.75 : 40 - 10 * (t - 0.5) * 2 + 60 * Math.sin((t - 0.5) * 2 * Math.PI);
        const on = 0.6 + 0.4 * Math.sin(f / 5 + i * 1.7);
        return (
          <g key={i}>
            <circle cx={x} cy={yy + 18} r={26} fill={colors[i % 4]} opacity={0.18 * on} />
            <rect x={x - 9} y={yy + 8} width={18} height={20} fill={colors[i % 4]} opacity={on} />
          </g>
        );
      })}
    </svg>
  );
};

export const Sky: React.FC<{ bright?: number }> = ({ bright = 0 }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: "linear-gradient(#4aa8ff 0%, #8fd0ff 55%, #d9f2ff 70%)" }}>
      <PixelCloud x={-80 + f * 0.6} y={180} s={1.3} />
      <PixelCloud x={640 - f * 0.4} y={420} s={0.9} o={0.85} />
      <PixelCloud x={300 + f * 0.3} y={650} s={0.6} o={0.7} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 1080, height: 130, background: "#2f8fe0" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 1080, height: 14, background: "#bfe8ff", opacity: 0.6 }} />
      <Tiles top={1200} a="#e9d3a8" b="#dcc292" />
      {bright > 0 && <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 45%, rgba(255,240,170,0.9), rgba(255,220,120,0) 60%)", opacity: bright }} />}
    </AbsoluteFill>
  );
};

export const Cafe: React.FC = () => (
  <AbsoluteFill style={{ background: "linear-gradient(#3b2416, #6b4329 60%)" }}>
    <div style={{ position: "absolute", inset: 0, backgroundImage: "linear-gradient(90deg, rgba(0,0,0,0.12) 2px, transparent 2px)", backgroundSize: "120px 100%" }} />
    <Lights y={170} />
    <Lights y={520} />
    <Tiles top={1250} a="#7a4a2c" b="#6a3f25" size={110} />
  </AbsoluteFill>
);

export const Street: React.FC = () => (
  <AbsoluteFill style={{ background: "linear-gradient(#3a2b6b 0%, #b65fa8 55%, #ffb38a 72%)" }}>
    {[120, 860].map((x) => (
      <div key={x} style={{ position: "absolute", left: x, top: 640, width: 24, height: 620, background: "#2a2040" }}>
        <div style={{ position: "absolute", left: -38, top: -30, width: 100, height: 40, background: "#2a2040" }} />
        <div style={{ position: "absolute", left: -24, top: 10, width: 72, height: 30, background: "#ffe39a", boxShadow: "0 0 80px 30px rgba(255,220,140,0.45)" }} />
      </div>
    ))}
    <div style={{ position: "absolute", left: 0, right: 0, top: 980, height: 280, background: "linear-gradient(#5b3f7a, #4a3268)" }} />
    {Array.from({ length: 9 }).map((_, i) => (
      <div key={i} style={{ position: "absolute", left: i * 130 - 20, top: 860 - (i % 3) * 60, width: 110, height: 140 + (i % 3) * 60, background: "#46305f" }}>
        <div style={{ margin: 18, width: 22, height: 22, background: i % 2 ? "#ffd27a" : "#2f2142" }} />
      </div>
    ))}
    <Tiles top={1250} a="#5a5470" b="#4e4864" />
  </AbsoluteFill>
);

export const Room: React.FC<{ dark: number }> = ({ dark }) => (
  <AbsoluteFill style={{ background: "linear-gradient(#5a4a8a, #3a2f60)" }}>
    {/* window */}
    <div style={{ position: "absolute", left: 640, top: 420, width: 300, height: 300, background: "#16163a", border: "16px solid #2a2048" }}>
      <div style={{ position: "absolute", left: 160, top: 50, width: 70, height: 70, background: "#fff6c8", borderRadius: 4, boxShadow: "0 0 60px 10px rgba(255,246,200,0.5)" }} />
      <div style={{ position: "absolute", left: 134, top: 0, width: 16, height: "100%", background: "#2a2048" }} />
    </div>
    {/* bed */}
    <div style={{ position: "absolute", left: 90, top: 1060, width: 900, height: 180, background: "#7d5cc7", borderTop: "24px solid #e9e0ff" }} />
    <div style={{ position: "absolute", left: 90, top: 940, width: 40, height: 300, background: "#4b3577" }} />
    <div style={{ position: "absolute", left: 950, top: 990, width: 40, height: 250, background: "#4b3577" }} />
    <div style={{ position: "absolute", left: 140, top: 990, width: 200, height: 90, background: "#fff", borderRadius: 18 }} />
    <Tiles top={1240} a="#4a3a6a" b="#433460" />
    <AbsoluteFill style={{ background: "#05041a", opacity: dark }} />
  </AbsoluteFill>
);

export const Space: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 45%, #2a1b5e, #0b0820 70%)" }}>
      {Array.from({ length: 70 }).map((_, i) => {
        const x = (i * 157) % 1080;
        const y = (i * 263) % 1920;
        return <div key={i} style={{ position: "absolute", left: x, top: y, width: 6 + (i % 3) * 3, height: 6 + (i % 3) * 3, background: "#fff", opacity: 0.3 + 0.7 * Math.abs(Math.sin(f / 9 + i)) }} />;
      })}
    </AbsoluteFill>
  );
};

export const Night: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: "linear-gradient(#0d1033 0%, #26215c 60%, #3b2c6e 75%)" }}>
      {Array.from({ length: 40 }).map((_, i) => (
        <div key={i} style={{ position: "absolute", left: (i * 211) % 1080, top: (i * 97) % 900, width: 8, height: 8, background: "#fff", opacity: 0.25 + 0.75 * Math.abs(Math.sin(f / 11 + i * 2)) }} />
      ))}
      <div style={{ position: "absolute", left: 760, top: 200, width: 150, height: 150, borderRadius: "50%", background: "#fff6c8", boxShadow: "0 0 120px 30px rgba(255,246,200,0.35)" }}>
        <div style={{ position: "absolute", left: 50, top: -10, width: 150, height: 150, borderRadius: "50%", background: "#1a1a48" }} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1150, bottom: 0, background: "#1f4a2e" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 1150, height: 40, background: "#2d6b40" }} />
    </AbsoluteFill>
  );
};

export const Sunrise: React.FC<{ p: number }> = ({ p }) => (
  <AbsoluteFill style={{ background: `linear-gradient(${p > 0.5 ? "#6fc3ff" : "#5b3f9a"} 0%, #ff9a8b 55%, #ffd27a 72%)` }}>
    <AbsoluteFill style={{ background: "linear-gradient(#58b8ff 0%, #a6dcff 55%, #fff1c2 72%)", opacity: p }} />
  </AbsoluteFill>
);

export const Hills: React.FC = () => (
  <>
    <svg style={{ position: "absolute", left: 0, top: 960 }} width={1080} height={400} shapeRendering="crispEdges">
      <path d="M0 160 L120 160 L120 120 L260 120 L260 80 L420 80 L420 130 L560 130 L560 60 L720 60 L720 110 L880 110 L880 140 L1080 140 L1080 400 L0 400 Z" fill="#3f8f55" />
      <path d="M0 230 L200 230 L200 200 L480 200 L480 220 L760 220 L760 190 L1080 190 L1080 400 L0 400 Z" fill="#57b06a" />
    </svg>
    <Tiles top={1250} a="#6cc27c" b="#61b671" />
  </>
);

export const Pastel: React.FC<{ a?: string; b?: string }> = ({ a = "#ffd6ec", b = "#c9b8ff" }) => (
  <AbsoluteFill style={{ background: `linear-gradient(160deg, ${a}, ${b})` }}>
    <AbsoluteFill style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.45) 3px, transparent 3px)", backgroundSize: "60px 60px" }} />
  </AbsoluteFill>
);
