import React from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import timeline from "../data/timeline.json";
import { appear, clamp, move, pop, secToF } from "./anim";
import { Cafe, Hills, Night, Pastel, Room, Sky, Space, Street, Sunrise } from "./Backgrounds";
import { Battery, Bubble, Char, Chip, Keyword, LOOKS, Nameplate, PixelSun, Placed } from "./Pixel";
import { C, FPS } from "./theme";

type Word = { w: string; s: number; e: number };
type SceneT = { id: string; bg: string; keyword: string; text: string; start: number; end: number; words: Word[] };
const TL = timeline as { duration: number; title: string; scenes: SceneT[] };

/** 쉼표/마침표 기준 절 단위로 단어를 묶는다 */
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

/** 씬 중간 컷 위치: 씬 길이 3.2초 이상이면 중간에 가장 가까운 절 경계에서 앵글 전환 */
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

const NO_CUT = new Set(["why", "cta", "reveal", "tip"]);
const FOCUS: Record<string, string> = {
  hook: "540px 900px",
  sun: "540px 1100px",
  insider: "430px 950px",
  cut: "540px 1050px",
  drained: "560px 900px",
  why: "540px 900px",
  night: "540px 1000px",
  sunrise: "540px 1050px",
  cta: "540px 900px",
};

const Camera: React.FC<{ f: number; dur: number; cut: number | null; focus: string; children: React.ReactNode }> = ({ f, dur, cut, focus, children }) => {
  const second = cut !== null && f >= cut;
  const lf = second ? f - (cut as number) : f;
  const ld = second ? dur - (cut as number) : cut ?? dur;
  const punch = 1 + 0.08 * (1 - appear(lf, 0, 8));
  const push = interpolate(lf, [0, ld], [1, 1.07], clamp);
  const base = second ? 1.28 : 1;
  return <AbsoluteFill style={{ transform: `scale(${base * push * punch})`, transformOrigin: second ? focus : "540px 1000px" }}>{children}</AbsoluteFill>;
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
        return <div key={i} style={{ position: "absolute", left: x + Math.cos(a) * r - s / 2, top: y + Math.sin(a) * r - s / 2, width: s, height: s, background: color, transform: "rotate(45deg)", boxShadow: `0 0 20px ${color}` }} />;
      })}
    </>
  );
};

const PixelHeart: React.FC<{ x: number; y: number; s?: number; delay?: number }> = ({ x, y, s = 1, delay = 0 }) => {
  const f = useCurrentFrame();
  const p = pop(f, delay);
  const dy = Math.max(0, f - delay) * -2;
  return (
    <svg style={{ position: "absolute", left: x, top: y + dy, transform: `scale(${p * s})` }} width={110} height={100} viewBox="0 0 11 10" shapeRendering="crispEdges">
      <path d="M1 1h3v1h1v1h1V2h1V1h3v1h1v4h-1v1h-1v1h-1v1h-1v1H5V9H4V8H3V7H2V6H1V5H0V2h1z" fill="#ff4f8b" stroke="#1b1030" strokeWidth={0.6} />
      <rect x={2} y={2} width={1} height={1} fill="#fff" />
    </svg>
  );
};

const PhoneCard: React.FC<{ f: number; cut: number }> = ({ f, cut }) => {
  const top = 600;
  return (
    <div style={{ position: "absolute", left: 200, top, width: 680, height: 860, background: "#fff", borderRadius: 60, border: `14px solid ${C.ink}`, boxShadow: "0 18px 0 rgba(27,16,48,0.25)", overflow: "hidden", transform: `translateY(${(1 - appear(f, 0, 10)) * 400}px)` }}>
      <div style={{ height: 120, background: "#f3eefe", display: "flex", alignItems: "center", gap: 18, padding: "0 34px", fontSize: 46, fontWeight: 900, color: C.ink }}>
        <div style={{ width: 70, height: 70, background: C.yellow, borderRadius: 18, border: `4px solid ${C.ink}` }} />
        병화
      </div>
      <div style={{ padding: 30, display: "flex", flexDirection: "column", gap: 26 }}>
        <div style={{ alignSelf: "flex-end", display: "flex", alignItems: "flex-end", gap: 10, transform: `scale(${pop(f, 6)})`, transformOrigin: "100% 100%" }}>
          <span style={{ color: C.yellow, fontWeight: 900, fontSize: 40 }}>1</span>
          <div style={{ background: C.purple, color: "#fff", fontSize: 44, fontWeight: 800, padding: "20px 28px", borderRadius: 28 }}>오늘 잘 들어갔어?</div>
        </div>
        {f >= cut && (
          <div style={{ alignSelf: "center", background: "#ece7f7", color: "#6a5d8a", fontWeight: 800, fontSize: 38, padding: "10px 26px", borderRadius: 999, transform: `scale(${pop(f, cut)})` }}>3시간 후...</div>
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
};

const GAN = [
  ["갑", "#4caf50"], ["을", "#81c784"], ["병", "#ff7043"], ["정", "#ff8a65"], ["무", "#c8a165"],
  ["기", "#dbb87f"], ["경", "#b0bec5"], ["신", "#cfd8dc"], ["임", "#42a5f5"], ["계", "#64b5f6"],
] as const;

const Stage: React.FC<{ s: SceneT; f: number; dur: number; cut: number | null }> = ({ s, f, dur, cut }) => {
  const second = cut !== null && f >= cut;
  const B = LOOKS.byeong;
  switch (s.id) {
    case "hook":
      return (
        <>
          <Cafe />
          <Placed x={180} y={1300} u={18}><Char look={LOOKS.wood} mood="happy" phase={5} /></Placed>
          <Placed x={900} y={1300} u={18}><Char look={LOOKS.water} mood="happy" phase={11} /></Placed>
          <Placed x={540} y={1330} u={24}><Char look={B} mood={second ? "smile" : "talk"} talk={!second} wave={!second} /></Placed>
          <div style={{ position: "absolute", left: 60, top: 1190, width: 960, height: 60, background: "#a8673a", borderTop: "14px solid #c98a55" }} />
          <div style={{ position: "absolute", left: 60, top: 1250, width: 960, height: 160, background: "#7d4a28" }} />
          {!second && <Bubble text="ㅋㅋㅋㅋㅋ!!" x={730} y={700} delay={4} size={60} />}
          {!second && <Chip text="ㅋㅋㅋ" x={180} y={860} delay={10} />}
          {!second && <Chip text="와하하" x={900} y={840} delay={16} />}
          {second && <Bubble text="(...집 가고 싶다)" x={720} y={740} delay={(cut ?? 0) + 3} size={46} bg="#ece9f5" color="#4a3d6a" />}
        </>
      );
    case "reveal":
      return (
        <>
          <Sky />
          <Placed x={540} y={1380} u={27}><Char look={B} mood="happy" jump /></Placed>
          <Sparkles x={540} y={1030} r={360} delay={3} />
          <Nameplate tag="병화 일간" label="태양" x={540} y={700} delay={4} />
        </>
      );
    case "sun": {
      const rise = move(f, 0, 28);
      return (
        <>
          <Sky bright={second ? 0.55 : 0.15} />
          {!second && <PixelSun size={420} x={540} y={interpolate(rise, [0, 1], [1150, 640])} />}
          {second && <PixelSun size={260} x={880} y={520} />}
          {second && <Placed x={190} y={1330} u={18}><Char look={LOOKS.wood} mood="happy" jump phase={4} /></Placed>}
          {second && <Placed x={890} y={1330} u={18}><Char look={LOOKS.metal} mood="happy" jump phase={9} /></Placed>}
          <Placed x={540} y={1360} u={23}><Char look={B} mood="happy" wave={second} /></Placed>
          {second && <Sparkles x={540} y={1100} r={260} delay={(cut ?? 0) + 2} />}
        </>
      );
    }
    case "insider":
      return (
        <>
          <Cafe />
          <Placed x={380} y={1340} u={23}><Char look={B} mood="talk" talk wave /></Placed>
          <Placed x={830} y={1320} u={18}><Char look={LOOKS.metal} mood={f > 18 ? "happy" : "shock"} phase={7} /></Placed>
          <Bubble text="안녕하세요!! 저 병화예요!" x={500} y={730} delay={3} size={46} />
          <Chip text="리액션 장인" x={830} y={820} delay={14} bg={C.yellow} />
          <Chip text="ㅋㅋㅋㅋ" x={160} y={980} delay={22} />
          <Chip text="대박!!" x={900} y={1010} delay={30} bg={C.pink} />
        </>
      );
    case "cut": {
      const walk = move(f, 4, 40);
      return (
        <>
          <Street />
          {!second && <Placed x={220 - walk * 360} y={1320} u={17}><Char look={LOOKS.wood} phase={3} /></Placed>}
          {!second && <Placed x={860 + walk * 360} y={1320} u={17}><Char look={LOOKS.water} phase={8} /></Placed>}
          {second && (
            <div style={{ position: "absolute", left: 540 - 190, top: 1300 - 50, width: 380, height: 100, borderRadius: "50%", border: "10px dashed #ff3b4e", opacity: appear(f, cut ?? 0, 8) }} />
          )}
          <Placed x={540} y={1340} u={21}><Char look={B} mood={second ? "tired" : "happy"} wave={!second} bob={second ? 0.3 : 1} /></Placed>
          {!second && <Bubble text="다음에 또 보자~!" x={700} y={790} delay={3} size={48} />}
          {second && <Chip text="연락 OFF" x={540} y={780} delay={(cut ?? 0) + 4} bg="#2a2040" color="#fff" drift={0} />}
        </>
      );
    }
    case "drained": {
      const dark = interpolate(f, [9, 11], [0, 0.6], clamp);
      return (
        <>
          <Room dark={dark} />
          <Placed x={920} y={1080} u={18} rot={-90}><Char look={B} mood={f < 10 ? "smile" : "sleep"} bob={0.2} dim={dark * 0.6} /></Placed>
          {f >= 9 && f < 14 && <AbsoluteFill style={{ background: "#fff", opacity: 0.25 }} />}
          <Battery level={0.05} x={540} y={700} blink label="5%" />
          {f > 20 && <Chip text="Z" x={380} y={900} delay={20} bg="transparent" color="#fff" size={70} />}
          {f > 34 && <Chip text="z" x={330} y={860} delay={34} bg="transparent" color="#fff" size={54} />}
        </>
      );
    }
    case "why": {
      const lvl = interpolate(f, [0, dur], [1, 0.12], clamp);
      const tired = lvl < 0.45;
      return (
        <>
          <Space />
          {Array.from({ length: 6 }).map((_, i) => {
            const a = (i / 6) * Math.PI * 2 - Math.PI / 2 + 0.3;
            const r = 350;
            const x = 540 + Math.cos(a) * r;
            const y = 930 + Math.sin(a) * r;
            const looks = [LOOKS.wood, LOOKS.water, LOOKS.metal, LOOKS.earth, LOOKS.wood, LOOKS.water];
            return (
              <React.Fragment key={i}>
                <div style={{ position: "absolute", left: 540, top: 930, width: r - 60, height: 14, transformOrigin: "0 50%", transform: `rotate(${(a * 180) / Math.PI}deg)`, background: `repeating-linear-gradient(90deg, rgba(255,214,64,0.9) 0 30px, rgba(255,214,64,0) 30px 50px)`, backgroundPositionX: f * 6, opacity: 0.4 + 0.6 * lvl }} />
                <div style={{ position: "absolute", left: x, top: y, transform: "translate(-50%,-60%)" }}>
                  <Char look={looks[i]} mood={tired ? "shock" : "happy"} u={8} phase={i * 5} />
                </div>
              </React.Fragment>
            );
          })}
          <PixelSun size={300} x={540} y={930} mood={tired ? "tired" : "smile"} spin={lvl} />
          <div style={{ position: "absolute", left: 140, top: 1300, width: 800 }}>
            <div style={{ fontSize: 46, fontWeight: 900, color: "#fff", marginBottom: 12, display: "flex", justifyContent: "space-between" }}>
              <span>에너지</span>
              <span style={{ color: lvl < 0.3 ? "#ff5a6a" : C.yellow }}>{Math.round(lvl * 100)}%</span>
            </div>
            <div style={{ height: 50, border: "8px solid #fff", padding: 6 }}>
              <div style={{ width: `${lvl * 100}%`, height: "100%", background: lvl < 0.3 ? "#ff3b4e" : C.yellow }} />
            </div>
          </div>
        </>
      );
    }
    case "night": {
      const lvl = 0.15 + 0.85 * ((f % 40) / 40) * Math.min(1, f / 30) + 0.0;
      return (
        <>
          <Night />
          <svg style={{ position: "absolute", left: 270, top: 760 }} width={540} height={480} shapeRendering="crispEdges">
            <path d="M270 0 L540 170 L0 170 Z" fill="#6b3fa0" />
            <rect x={40} y={170} width={460} height={310} fill="#c9a77a" />
            <rect x={40} y={170} width={460} height={20} fill="#a8865c" />
            <rect x={300} y={300} width={110} height={180} fill="#5a3a22" />
          </svg>
          <div style={{ position: "absolute", left: 360, top: 990, width: 170, height: 150, background: "#ffd98a", boxShadow: "0 0 90px 25px rgba(255,210,120,0.45)", overflow: "hidden", border: "10px solid #5a3a22" }}>
            <div style={{ position: "absolute", left: 30, top: 18 }}>
              <Char look={B} mood="sleep" u={9} bob={0.4} />
            </div>
          </div>
          <Battery level={Math.min(1, lvl)} x={540} y={1350} scale={0.7} label="혼자만의 밤" />
          <Sparkles x={540} y={980} r={360} delay={4} color="#fff6c8" />
        </>
      );
    }
    case "tip":
      return (
        <>
          <Pastel />
          <PhoneCard f={f} cut={secToF(1.4)} />
        </>
      );
    case "sunrise": {
      const p = move(f, 0, 40);
      return (
        <>
          <Sunrise p={p} />
          <PixelSun size={320} x={540} y={interpolate(p, [0, 1], [1250, 800])} />
          <Hills />
          <Placed x={540} y={1360} u={23}><Char look={B} mood="happy" jump={f > 16} wave={f > 16} /></Placed>
          <Battery level={interpolate(f, [8, 40], [0.2, 1], clamp)} x={860} y={980} scale={0.6} />
          {f > 40 && <Chip text="완충!" x={860} y={850} delay={40} bg="#3ee07a" drift={0.3} />}
        </>
      );
    }
    case "share": {
      const fly = move(f, 6, 40);
      return (
        <>
          <Sky />
          <Placed x={200} y={1330} u={18}><Char look={LOOKS.water} mood="happy" jump phase={6} /></Placed>
          <Placed x={880} y={1330} u={18}><Char look={LOOKS.earth} mood="happy" jump phase={12} /></Placed>
          <Placed x={540} y={1360} u={23}><Char look={B} mood="happy" wave /></Placed>
          <svg style={{ position: "absolute", left: interpolate(fly, [0, 1], [-200, 1150]), top: interpolate(fly, [0, 1], [1100, 500]), transform: "rotate(-20deg)" }} width={190} height={130} viewBox="0 0 19 13" shapeRendering="crispEdges">
            <path d="M0 6 L19 0 L12 13 L9 8 Z" fill="#fff" stroke="#1b1030" strokeWidth={0.8} />
            <path d="M9 8 L19 0" stroke="#1b1030" strokeWidth={0.6} />
          </svg>
          <PixelHeart x={150} y={820} delay={10} />
          <PixelHeart x={820} y={780} delay={18} s={0.8} />
          <PixelHeart x={480} y={650} delay={26} s={1.2} />
        </>
      );
    }
    case "cta": {
      const landF = Math.round(dur * 0.45);
      const idx = f < landF ? Math.floor(f / 2.2) % 10 : 2;
      const landed = f >= landF;
      return (
        <>
          <AbsoluteFill style={{ background: "linear-gradient(170deg, #5b2bd6, #8f5bff 55%, #ff8fc7)" }} />
          <div style={{ position: "absolute", left: 90, top: 600, width: 900, display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 22 }}>
            {GAN.map(([g, col], i) => {
              const on = i === idx;
              const p = pop(f, i * 1.5);
              return (
                <div key={g} style={{ height: 170, background: on ? col : "rgba(255,255,255,0.16)", border: `6px solid ${on ? "#fff" : "rgba(255,255,255,0.35)"}`, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 84, fontWeight: 900, color: on ? C.ink : "#fff", transform: `scale(${p * (on && landed ? 1.15 + 0.04 * Math.sin(f / 4) : 1)})`, boxShadow: on ? "0 0 50px rgba(255,255,255,0.7)" : "none" }}>
                  {g}
                </div>
              );
            })}
          </div>
          {landed && <Sparkles x={360} y={690} r={150} delay={landF} />}
          {landed && <Nameplate tag="병화" label="바로 나!" x={540} y={1030} delay={landF} />}
          <div style={{ position: "absolute", left: 140, top: 1130, width: 800, height: 120, background: C.yellow, border: `7px solid ${C.ink}`, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 50, fontWeight: 900, color: C.ink, boxShadow: "0 10px 0 #1b1030", transform: `scale(${pop(f, 10) * (1 + 0.03 * Math.sin(f / 5))})` }}>
            프로필 링크에서 무료 확인 →
          </div>
          <svg style={{ position: "absolute", left: 800, top: 1170 + Math.abs(Math.sin(f / 6)) * 24, opacity: appear(f, 18) }} width={110} height={130} viewBox="0 0 11 13" shapeRendering="crispEdges">
            <path d="M3 0h2v5h1V4h2v1h1v1h1v5H9v2H3v-2H2V9H1V7H0V6h2v1h1z" fill="#fff" stroke="#1b1030" strokeWidth={0.6} />
          </svg>
          <div style={{ position: "absolute", left: 0, right: 0, top: 1330, textAlign: "center", fontSize: 40, fontWeight: 800, color: "rgba(255,255,255,0.85)" }}>MBTIJU · 만세력 기반 무료 일간 확인</div>
        </>
      );
    }
    default:
      return <Sky />;
  }
};

const SceneView: React.FC<{ s: SceneT; dur: number }> = ({ s, dur }) => {
  const f = useCurrentFrame();
  const cut = cutFrame(s);
  const showKw = s.keyword && s.id !== "reveal" && s.id !== "hook";
  const kwColor: Record<string, string> = { 방전: "#ff5a6a", "연락 두절": "#ff8a9a", "충전 중": "#7dffb0", "다시 뜬다": C.yellow, 태양: C.yellow, "내 일간은?": C.yellow };
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Camera f={f} dur={dur} cut={cut} focus={FOCUS[s.id] ?? "540px 1000px"}>
        <Stage s={s} f={f} dur={dur} cut={cut} />
      </Camera>
      {showKw && <Keyword text={s.keyword} color={kwColor[s.keyword] ?? "#fff"} />}
      {/* 컷 순간 흰 플래시 */}
      {cut !== null && f >= cut && f < cut + 3 && <AbsoluteFill style={{ background: "#fff", opacity: 0.35 }} />}
    </AbsoluteFill>
  );
};

const TopTitle: React.FC<{ until: number }> = ({ until }) => {
  const f = useCurrentFrame();
  if (f >= until) return null;
  const p = pop(f, 0);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 150, transform: `scale(${p})`, transformOrigin: "50% 30%" }}>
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
          <span key={i} style={{ fontSize: 66, fontWeight: 900, lineHeight: 1.25, color: on ? "#fff" : "rgba(255,255,255,0.55)", WebkitTextStroke: "14px #120a24", paintOrder: "stroke fill", textShadow: "0 6px 0 rgba(0,0,0,0.35)" }}>
            {w.w}
          </span>
        );
      })}
    </div>
  );
};

export const Reel: React.FC = () => {
  const total = Math.ceil(TL.duration * FPS);
  const reveal = TL.scenes.find((s) => s.id === "reveal");
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: "Pretendard" }}>
      {TL.scenes.map((s, i) => {
        const from = secToF(s.start);
        const to = i + 1 < TL.scenes.length ? secToF(TL.scenes[i + 1].start) : total;
        return (
          <Sequence key={s.id} from={from} durationInFrames={to - from}>
            <SceneView s={s} dur={to - from} />
          </Sequence>
        );
      })}
      <TopTitle until={secToF(reveal?.end ?? 6)} />
      <Subtitles />
      <div style={{ position: "absolute", right: 40, top: 70, fontSize: 34, fontWeight: 900, color: "rgba(255,255,255,0.7)", textShadow: "0 3px 0 rgba(0,0,0,0.4)" }}>MBTIJU</div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 40, textAlign: "center", fontSize: 26, fontWeight: 700, color: "rgba(255,255,255,0.6)" }}>사주는 재미로 봐주세요 :)</div>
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
        const s = TL.scenes.find((x) => x.id === id)!;
        return (
          <Sequence key="click" from={secToF(s.start) + 9} durationInFrames={10}>
            <Audio src={staticFile("audio/click.wav")} volume={0.7} />
          </Sequence>
        );
      })}
      {["sunrise", "cta"].map((id) => {
        const s = TL.scenes.find((x) => x.id === id)!;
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
