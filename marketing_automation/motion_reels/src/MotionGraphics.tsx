/**
 * 3D 복셀 장면 위에 '필요한 순간에만' 올리는 2D 모션그래픽 (WhatIfReel 전용).
 * 씬의 `mg` 필드로 켜지고, 켜진 씬에서는 3D가 살짝 어두워지고 소품·칩은 숨겨 시선을 그래픽 하나에 모은다.
 *
 * - chat:    대사 인용 → 말풍선이 '입력 중…' 점 3개 뒤에 도착
 * - stat:    실제 비율 → 사람 아이콘 격자(100명/10명) 중 해당 인원만 차례로 불이 켜짐
 * - counter: 인구 전환 → 숫자가 굴러 올라가 '80억'에서 멈추며 흔들림
 * - bignum:  펀치 씬의 숫자 → 화면 중앙에 크게 '쾅' 찍히는 키네틱 타이포
 * - dday:    위기 날짜 → D+1부터 D+n까지 빠르게 넘어가는 날짜판
 * - news:    '속보' → 빨간 속보 배지 + 헤드라인 바가 옆에서 밀려 들어옴
 */
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { appear, clamp, easeOut, pop } from "./anim";

export type MG =
  | { type: "chat"; who: string; text: string; side?: "left" | "right" }
  | { type: "stat"; of: number; n: number; label: string; caption: string }
  | { type: "counter"; to: number; unit: string; label: string }
  | { type: "bignum"; text: string }
  | { type: "dday"; n: number; label?: string }
  | { type: "news"; text: string };

const INK = "#281e54";
const ACCENT = "#ffe066";

/** 8000000000 → "80억", 640000000 → "6억 4000만", 12345 → "1만 2345" */
const korNum = (v: number) => {
  const n = Math.round(v);
  const eok = Math.floor(n / 1e8);
  const man = Math.floor((n % 1e8) / 1e4);
  const rest = n % 1e4;
  const parts: string[] = [];
  if (eok) parts.push(`${eok.toLocaleString("en-US")}억`);
  if (man) parts.push(`${man}만`);
  if (!eok && rest) parts.push(`${rest}`);
  return parts.join(" ") || "0";
};

const Panel: React.FC<{ children: React.ReactNode; p: number; top?: number }> = ({ children, p, top = 610 }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top, display: "flex", justifyContent: "center", transform: `scale(${0.6 + 0.4 * p})`, opacity: p }}>
    {children}
  </div>
);

const Chat: React.FC<{ mg: Extract<MG, { type: "chat" }>; f: number }> = ({ mg, f }) => {
  const right = mg.side === "right";
  const arrive = 16; // 입력 중 점 3개 → 말풍선 도착
  const typing = f < arrive;
  const p = typing ? appear(f, 0, 6) : pop(f, arrive);
  return (
    <Panel p={appear(f, 0, 6)} top={640}>
      <div style={{ width: 900, display: "flex", flexDirection: "column", alignItems: right ? "flex-end" : "flex-start" }}>
        <div style={{ fontSize: 40, fontWeight: 900, color: "#fff", WebkitTextStroke: `9px ${INK}`, paintOrder: "stroke fill", margin: "0 18px 8px" }}>{mg.who}</div>
        <div
          style={{
            maxWidth: 820,
            transform: `scale(${p})`,
            transformOrigin: right ? "100% 0" : "0 0",
            background: right ? ACCENT : "#ffffff",
            border: `6px solid ${INK}`,
            borderRadius: 44,
            borderTopLeftRadius: right ? 44 : 10,
            borderTopRightRadius: right ? 10 : 44,
            padding: "22px 40px 28px",
            boxShadow: `0 10px 0 ${INK}`,
            fontSize: 66,
            fontWeight: 900,
            color: INK,
            lineHeight: 1.25,
          }}
        >
          {typing ? (
            <span style={{ letterSpacing: 14 }}>
              {[0, 1, 2].map((i) => (
                <span key={i} style={{ opacity: 0.3 + 0.7 * Math.abs(Math.sin((f - i * 4) / 5)) }}>●</span>
              ))}
            </span>
          ) : (
            mg.text
          )}
        </div>
      </div>
    </Panel>
  );
};

const Person: React.FC<{ on: number; size: number }> = ({ on, size }) => {
  const c = on > 0.5 ? ACCENT : "rgba(255,255,255,0.55)";
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" style={{ transform: `scale(${1 + 0.35 * Math.max(0, 1 - Math.abs(on - 0.6) * 3)})` }}>
      <rect x={6} y={1} width={8} height={8} rx={2} fill={c} stroke={INK} strokeWidth={1.6} />
      <rect x={3.5} y={10} width={13} height={9} rx={3} fill={c} stroke={INK} strokeWidth={1.6} />
    </svg>
  );
};

const Stat: React.FC<{ mg: Extract<MG, { type: "stat" }>; f: number }> = ({ mg, f }) => {
  const cols = mg.of >= 100 ? 10 : 5;
  const size = mg.of >= 100 ? 62 : 118;
  // 켜질 칸은 가운데부터 흩어지게 (항상 같은 배치 = 결정론)
  const order = Array.from({ length: mg.of }, (_, i) => i).sort((a, b) => ((a * 37) % mg.of) - ((b * 37) % mg.of));
  const lit = new Set(order.slice(0, mg.n));
  const rank = new Map(order.slice(0, mg.n).map((v, k) => [v, k]));
  const count = Math.round(interpolate(f, [10, 10 + Math.max(8, mg.n * 3)], [0, mg.n], { ...clamp, easing: easeOut }));
  return (
    <Panel p={appear(f, 0, 8)} top={560}>
      <div style={{ background: "rgba(40,30,84,0.82)", border: `6px solid ${INK}`, borderRadius: 40, padding: "26px 34px 30px", textAlign: "center" }}>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${size}px)`, gap: 6, justifyContent: "center" }}>
          {Array.from({ length: mg.of }, (_, i) => {
            const k = rank.get(i);
            const on = lit.has(i) && k !== undefined && k < count ? Math.min(1, (f - 10 - k * 3) / 6 + 0.6) : 0;
            return <Person key={i} on={on} size={size} />;
          })}
        </div>
        <div style={{ marginTop: 18, fontSize: 58, fontWeight: 900, color: "#fff" }}>
          <span style={{ color: ACCENT }}>{mg.label}</span> {mg.caption.replace("{n}", String(count))}
        </div>
      </div>
    </Panel>
  );
};

const Counter: React.FC<{ mg: Extract<MG, { type: "counter" }>; f: number }> = ({ mg, f }) => {
  const p = interpolate(f, [4, 34], [0, 1], { ...clamp, easing: easeOut });
  const v = Math.pow(p, 3) * mg.to;
  const landed = p >= 0.999;
  const shake = landed ? Math.sin((f - 34) * 1.8) * Math.max(0, 1 - (f - 34) / 14) * 12 : 0;
  return (
    <Panel p={appear(f, 0, 6)} top={660}>
      <div style={{ textAlign: "center", transform: `translateX(${shake}px)` }}>
        <div style={{ fontSize: 46, fontWeight: 900, color: "#fff", WebkitTextStroke: `10px ${INK}`, paintOrder: "stroke fill" }}>{mg.label}</div>
        <div
          style={{
            fontSize: landed ? 190 : 160,
            fontWeight: 900,
            color: landed ? ACCENT : "#fff",
            WebkitTextStroke: `20px ${INK}`,
            paintOrder: "stroke fill",
            fontVariantNumeric: "tabular-nums",
            lineHeight: 1.05,
          }}
        >
          {korNum(v)}
          <span style={{ fontSize: 90 }}> {mg.unit}</span>
        </div>
      </div>
    </Panel>
  );
};

const BigNum: React.FC<{ mg: Extract<MG, { type: "bignum" }>; f: number }> = ({ mg, f }) => {
  const s = interpolate(f, [2, 9], [2.6, 1], { ...clamp, easing: easeOut });
  const o = appear(f, 2, 4);
  const shake = f >= 9 && f < 17 ? Math.sin(f * 2.4) * (17 - f) * 1.6 : 0;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 700, textAlign: "center", opacity: o, transform: `translate(${shake}px, 0) scale(${s}) rotate(-4deg)` }}>
      <span style={{ fontSize: 230, fontWeight: 900, color: ACCENT, WebkitTextStroke: `24px ${INK}`, paintOrder: "stroke fill" }}>{mg.text}</span>
    </div>
  );
};

const DDay: React.FC<{ mg: Extract<MG, { type: "dday" }>; f: number }> = ({ mg, f }) => {
  const p = interpolate(f, [2, 26], [0, 1], { ...clamp, easing: easeOut });
  const n = Math.max(1, Math.round(p * mg.n));
  const landed = p >= 0.999;
  return (
    <Panel p={pop(f, 0)} top={640}>
      <div
        style={{
          background: "#fff",
          border: `8px solid ${INK}`,
          borderRadius: 36,
          boxShadow: `0 12px 0 ${INK}`,
          padding: "10px 60px 22px",
          transform: `rotate(${landed ? -3 : 0}deg)`,
        }}
      >
        <div style={{ fontSize: 44, fontWeight: 900, color: "#868e96", textAlign: "center" }}>{mg.label || "만난 지"}</div>
        <div style={{ fontSize: 170, fontWeight: 900, color: landed ? "#e03131" : INK, fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>D+{n}</div>
      </div>
    </Panel>
  );
};

const News: React.FC<{ mg: Extract<MG, { type: "news" }>; f: number }> = ({ mg, f }) => {
  const x = interpolate(f, [0, 10], [-1100, 0], { ...clamp, easing: easeOut });
  const blink = Math.floor(f / 8) % 2 === 0 ? 1 : 0.55;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 1110, transform: `translateX(${x}px)` }}>
      <div style={{ display: "flex", alignItems: "stretch", margin: "0 40px", border: `6px solid ${INK}`, boxShadow: `0 10px 0 ${INK}`, borderRadius: 18, overflow: "hidden" }}>
        <div style={{ background: "#e03131", color: "#fff", fontSize: 58, fontWeight: 900, padding: "14px 26px", opacity: blink, whiteSpace: "nowrap" }}>속보</div>
        <div style={{ background: "#fff", color: INK, fontSize: 50, fontWeight: 900, padding: "16px 26px", lineHeight: 1.2, flex: 1 }}>{mg.text}</div>
      </div>
    </div>
  );
};

/** 씬 하나의 모션그래픽. f = 씬 시작 기준 프레임 */
export const MotionGraphic: React.FC<{ mg: MG; f: number }> = ({ mg, f }) => {
  switch (mg.type) {
    case "chat":
      return <Chat mg={mg} f={f} />;
    case "stat":
      return <Stat mg={mg} f={f} />;
    case "counter":
      return <Counter mg={mg} f={f} />;
    case "bignum":
      return <BigNum mg={mg} f={f} />;
    case "dday":
      return <DDay mg={mg} f={f} />;
    case "news":
      return <News mg={mg} f={f} />;
    default:
      return null;
  }
};

/** 모션그래픽이 켜진 씬에서 3D를 살짝 눌러 시선을 모으는 막 */
export const FocusDim: React.FC<{ f: number }> = ({ f }) => (
  <div style={{ position: "absolute", inset: 0, background: INK, opacity: 0.38 * appear(f, 0, 6) }} />
);
