/**
 * 서비스 캐릭터 '말랑 사주 메이트' 9종의 복셀 버전 (public/images/saju-mates/*.jpg 가 기준 그림).
 * 통통한 머리-몸 한 덩어리 + 종마다 다른 귀/꼬리/날개/소품. 사람형 VoxelCharacter 와 별개.
 */
import React from "react";

export type MateId = "mochi" | "bory" | "ttokki" | "yuzu" | "dori" | "horang" | "sori" | "maru" | "poni";
type V3 = [number, number, number];

const INK = "#3b2a2a";

const Bx: React.FC<{ p: V3; s: V3; c: string; r?: V3; o?: number; glow?: string }> = ({ p, s, c, r, o, glow }) => (
  <mesh position={p} rotation={r} castShadow>
    <boxGeometry args={s} />
    <meshStandardMaterial
      color={c}
      roughness={0.62}
      transparent={o !== undefined}
      opacity={o ?? 1}
      emissive={glow ?? "#000000"}
      emissiveIntensity={glow ? 0.7 : 0}
    />
  </mesh>
);

type Spec = {
  body: string;
  belly: string;
  cheek: string;
  wing: string;
  ear: "round" | "cat" | "rabbit" | "fox" | "panda" | "tiger" | "none" | "squirrel";
  earColor: string;
  earInner: string;
  tail: "none" | "pom" | "fox" | "stripe" | "curl";
  tailColor: string;
  tailTip?: string;
  prop: "clover" | "star" | "wand" | "tea" | "compass" | "bowstar" | "lantern" | "book";
  beak?: boolean;
  flippers?: boolean;
};

export const MATE_SPECS: Record<MateId, Spec> = {
  mochi: { body: "#fff3dc", belly: "#fffaf0", cheek: "#ffb3b3", wing: "#d8f5e4", ear: "round", earColor: "#b8e6c9", earInner: "#fff3dc", tail: "pom", tailColor: "#fffaf0", prop: "clover" },
  bory: { body: "#f1f7ff", belly: "#ffffff", cheek: "#ffb3c1", wing: "#cfe8ff", ear: "cat", earColor: "#a9d6ff", earInner: "#e3f2ff", tail: "pom", tailColor: "#a9d6ff", prop: "star" },
  ttokki: { body: "#ffe48a", belly: "#fff6cf", cheek: "#ffb08a", wing: "#e5dcff", ear: "rabbit", earColor: "#ffe48a", earInner: "#ffc2cf", tail: "pom", tailColor: "#fff6cf", prop: "star" },
  yuzu: { body: "#ffb48a", belly: "#ffe3cc", cheek: "#ff8f8f", wing: "#e7ddff", ear: "fox", earColor: "#ff9d6e", earInner: "#ffd9c2", tail: "fox", tailColor: "#ffa072", tailTip: "#fff3e6", prop: "wand" },
  dori: { body: "#c98a5a", belly: "#f6e7d4", cheek: "#ff9f8f", wing: "#e4e0ff", ear: "panda", earColor: "#c98a5a", earInner: "#ffffff", tail: "stripe", tailColor: "#b97544", tailTip: "#f1d7b8", prop: "tea" },
  horang: { body: "#fbf6ea", belly: "#ffffff", cheek: "#ffb7a6", wing: "#d7e3ff", ear: "tiger", earColor: "#fbf6ea", earInner: "#cfd6df", tail: "stripe", tailColor: "#fbf6ea", tailTip: "#8e9aa8", prop: "compass" },
  sori: { body: "#f6f2ff", belly: "#ffffff", cheek: "#ffbfd0", wing: "#d9d3ff", ear: "none", earColor: "#f6f2ff", earInner: "#ffffff", tail: "none", tailColor: "#f6f2ff", prop: "bowstar", beak: true },
  maru: { body: "#cfe8ff", belly: "#f1f9ff", cheek: "#ffb3c1", wing: "#dcefff", ear: "none", earColor: "#cfe8ff", earInner: "#ffffff", tail: "none", tailColor: "#cfe8ff", prop: "lantern", flippers: true },
  poni: { body: "#ff9fc3", belly: "#ffd6e6", cheek: "#ff7fa6", wing: "#ffd0e4", ear: "squirrel", earColor: "#ff8db6", earInner: "#ffd6e6", tail: "curl", tailColor: "#ff8db6", tailTip: "#ffc1da", prop: "book" },
};

/* ----------------------------- 부위 ----------------------------- */
const Ears: React.FC<{ s: Spec }> = ({ s }) => {
  const xs = [-1, 1] as const;
  switch (s.ear) {
    case "round":
    case "tiger":
      return (
        <>
          {xs.map((x) => (
            <group key={x}>
              <Bx p={[x * 0.62, 1.88, 0]} s={[0.42, 0.4, 0.3]} c={s.earColor} />
              <Bx p={[x * 0.62, 1.88, 0.16]} s={[0.22, 0.22, 0.06]} c={s.earInner} />
            </group>
          ))}
        </>
      );
    case "cat":
      return (
        <>
          {xs.map((x) => (
            <group key={x}>
              <Bx p={[x * 0.58, 1.9, 0]} s={[0.5, 0.3, 0.28]} c={s.earColor} />
              <Bx p={[x * 0.62, 2.14, 0]} s={[0.28, 0.24, 0.26]} c={s.earColor} />
              <Bx p={[x * 0.58, 1.9, 0.15]} s={[0.26, 0.18, 0.05]} c={s.earInner} />
            </group>
          ))}
        </>
      );
    case "rabbit":
      return (
        <>
          {xs.map((x) => (
            <group key={x} rotation={[0, 0, -x * 0.12]}>
              <Bx p={[x * 0.42, 2.55, -0.02]} s={[0.34, 1.15, 0.24]} c={s.earColor} />
              <Bx p={[x * 0.42, 2.5, 0.1]} s={[0.16, 0.8, 0.05]} c={s.earInner} />
            </group>
          ))}
        </>
      );
    case "fox":
      return (
        <>
          {xs.map((x) => (
            <group key={x}>
              <Bx p={[x * 0.6, 1.98, 0]} s={[0.6, 0.45, 0.26]} c={s.earColor} />
              <Bx p={[x * 0.66, 2.34, 0]} s={[0.38, 0.38, 0.24]} c={s.earColor} />
              <Bx p={[x * 0.7, 2.62, 0]} s={[0.18, 0.22, 0.22]} c={s.earColor} />
              <Bx p={[x * 0.6, 2.0, 0.14]} s={[0.34, 0.5, 0.05]} c={s.earInner} />
            </group>
          ))}
        </>
      );
    case "panda":
      return (
        <>
          {xs.map((x) => (
            <group key={x}>
              <Bx p={[x * 0.7, 1.9, 0]} s={[0.46, 0.42, 0.3]} c={s.earColor} />
              <Bx p={[x * 0.7, 2.14, 0.0]} s={[0.4, 0.14, 0.32]} c="#ffffff" />
              <Bx p={[x * 0.7, 1.9, 0.16]} s={[0.22, 0.2, 0.05]} c={s.earInner} />
            </group>
          ))}
        </>
      );
    case "squirrel":
      return (
        <>
          {xs.map((x) => (
            <group key={x}>
              <Bx p={[x * 0.66, 1.9, 0]} s={[0.36, 0.38, 0.26]} c={s.earColor} />
              <Bx p={[x * 0.66, 1.9, 0.14]} s={[0.18, 0.2, 0.05]} c={s.earInner} />
            </group>
          ))}
          {/* 빨간 리본 */}
          <group position={[0.55, 2.02, 0.28]} rotation={[0, 0, -0.35]}>
            <Bx p={[-0.2, 0, 0]} s={[0.3, 0.26, 0.14]} c="#e8473f" />
            <Bx p={[0.2, 0, 0]} s={[0.3, 0.26, 0.14]} c="#e8473f" />
            <Bx p={[0, 0, 0.03]} s={[0.14, 0.14, 0.16]} c="#c93228" />
          </group>
        </>
      );
    default:
      return (
        <>
          <Bx p={[0, 1.93, 0.05]} s={[0.22, 0.2, 0.2]} c={s.earColor} />
        </>
      );
  }
};

const Tail: React.FC<{ s: Spec }> = ({ s }) => {
  switch (s.tail) {
    case "pom":
      return <Bx p={[0, 0.55, -0.78]} s={[0.4, 0.4, 0.36]} c={s.tailColor} />;
    case "fox":
      return (
        <group position={[0.7, 0.55, -0.7]} rotation={[0, -0.5, 0.35]}>
          <Bx p={[0.2, 0, 0]} s={[0.6, 0.5, 0.5]} c={s.tailColor} />
          <Bx p={[0.65, 0.1, 0]} s={[0.4, 0.42, 0.44]} c={s.tailColor} />
          <Bx p={[0.95, 0.15, 0]} s={[0.24, 0.34, 0.36]} c={s.tailTip ?? "#fff"} />
        </group>
      );
    case "stripe":
      return (
        <group position={[0.75, 0.45, -0.7]} rotation={[0, -0.6, 0.25]}>
          {[0, 1, 2, 3].map((i) => (
            <Bx key={i} p={[0.22 * i + 0.1, i * 0.04, 0]} s={[0.24, 0.34, 0.34]} c={i % 2 === 0 ? s.tailColor : s.tailTip ?? "#fff"} />
          ))}
        </group>
      );
    case "curl":
      return (
        <group position={[0.8, 0.5, -0.7]}>
          <Bx p={[0, 0.25, 0]} s={[0.55, 0.7, 0.5]} c={s.tailColor} />
          <Bx p={[0, 0.8, 0.1]} s={[0.6, 0.5, 0.5]} c={s.tailColor} />
          <Bx p={[-0.15, 1.15, 0.22]} s={[0.4, 0.3, 0.4]} c={s.tailTip ?? "#fff"} />
        </group>
      );
    default:
      return null;
  }
};

const Prop: React.FC<{ kind: Spec["prop"]; t: number }> = ({ kind, t }) => {
  switch (kind) {
    case "clover":
      return (
        <group position={[0, 0.82, 0.92]}>
          <Bx p={[0, 0.0, 0]} s={[0.12, 0.5, 0.08]} c="#4caf50" />
          {[[-0.15, 0.28], [0.15, 0.28], [-0.15, 0.5], [0.15, 0.5]].map(([x, y], i) => (
            <Bx key={i} p={[x, y, 0]} s={[0.24, 0.24, 0.1]} c="#43b86b" />
          ))}
        </group>
      );
    case "star":
    case "bowstar": {
      const c = kind === "star" ? "#ffe066" : "#d6d9ee";
      return (
        <group position={[0, 0.85, 0.95]} rotation={[0, 0, Math.sin(t * 3) * 0.1]}>
          <Bx p={[0, 0, 0]} s={[0.56, 0.2, 0.14]} c={c} glow={c} />
          <Bx p={[0, 0, 0]} s={[0.2, 0.56, 0.14]} c={c} glow={c} />
          <Bx p={[0, 0, 0]} s={[0.4, 0.4, 0.14]} c={c} r={[0, 0, Math.PI / 4]} glow={c} />
          {kind === "bowstar" && (
            <group position={[0, 0.42, 0]}>
              <Bx p={[-0.14, 0, 0]} s={[0.2, 0.18, 0.1]} c="#b9a8ff" />
              <Bx p={[0.14, 0, 0]} s={[0.2, 0.18, 0.1]} c="#b9a8ff" />
              <Bx p={[0, 0, 0.02]} s={[0.1, 0.1, 0.12]} c="#8e7cf0" />
            </group>
          )}
        </group>
      );
    }
    case "wand":
      return (
        <group position={[0.45, 0.78, 0.9]} rotation={[0, 0, -0.25]}>
          <Bx p={[0, -0.15, 0]} s={[0.08, 0.8, 0.08]} c="#f5c36b" />
          <group position={[0, 0.45, 0]}>
            <Bx p={[0, 0, 0]} s={[0.42, 0.16, 0.12]} c="#ffe066" glow="#ffe066" />
            <Bx p={[0, 0, 0]} s={[0.16, 0.42, 0.12]} c="#ffe066" glow="#ffe066" />
            <Bx p={[0, 0, 0]} s={[0.3, 0.3, 0.12]} c="#ffe066" r={[0, 0, Math.PI / 4]} glow="#ffe066" />
          </group>
        </group>
      );
    case "tea":
      return (
        <group position={[0, 0.75, 0.92]}>
          <Bx p={[-0.3, 0, 0]} s={[0.28, 0.26, 0.28]} c="#ffffff" />
          <Bx p={[-0.3, 0.15, 0]} s={[0.22, 0.04, 0.22]} c="#a8693a" />
          <Bx p={[-0.12, 0, 0]} s={[0.08, 0.14, 0.08]} c="#ffffff" />
          <Bx p={[-0.3, 0.32 + Math.sin(t * 4) * 0.03, 0]} s={[0.06, 0.12, 0.06]} c="#ffffff" o={0.55} />
          <Bx p={[0.3, 0, 0]} s={[0.46, 0.2, 0.26]} c="#f0b56b" r={[0, 0, 0.3]} />
          <Bx p={[0.3, 0.06, 0]} s={[0.3, 0.12, 0.2]} c="#e39a4c" r={[0, 0, 0.3]} />
        </group>
      );
    case "compass":
      return (
        <group position={[-0.6, 0.7, 0.85]} rotation={[0, 0.3, 0]}>
          <Bx p={[0, 0, 0]} s={[0.42, 0.42, 0.12]} c="#e2b23c" />
          <Bx p={[0, 0, 0.07]} s={[0.3, 0.3, 0.04]} c="#fff9e6" />
          <Bx p={[0, 0, 0.1]} s={[0.05, 0.26, 0.03]} c="#d9483b" r={[0, 0, 0.6 + Math.sin(t * 3) * 0.2]} />
          <Bx p={[0, 0.3, 0]} s={[0.1, 0.12, 0.08]} c="#e2b23c" />
        </group>
      );
    case "lantern":
      return (
        <group position={[0, 0.78, 0.92]}>
          <Bx p={[0, 0.3, 0]} s={[0.22, 0.14, 0.04]} c="#e2b23c" />
          <Bx p={[0, 0.1, 0]} s={[0.4, 0.1, 0.34]} c="#e2b23c" />
          <Bx p={[0, -0.12, 0]} s={[0.32, 0.34, 0.28]} c="#fff1b0" glow="#ffe066" o={0.9} />
          <Bx p={[0, -0.12, 0.02]} s={[0.14, 0.14, 0.14]} c="#ffd43b" glow="#ffd43b" />
          <Bx p={[0, -0.34, 0]} s={[0.4, 0.08, 0.34]} c="#e2b23c" />
        </group>
      );
    case "book":
      return (
        <group position={[0.0, 0.8, 0.95]} rotation={[0, 0, 0.08]}>
          <Bx p={[0, 0, 0]} s={[0.66, 0.86, 0.18]} c="#8fc7ee" />
          <Bx p={[0, 0, 0.1]} s={[0.56, 0.76, 0.03]} c="#a8d8f5" />
          <Bx p={[0, 0.02, 0.13]} s={[0.2, 0.2, 0.03]} c="#ffd43b" />
        </group>
      );
  }
};

/* ----------------------------- 본체 ----------------------------- */
export const VoxelMate: React.FC<{
  id: MateId;
  frame: number;
  position?: V3;
  scale?: number;
  /** 입장 팝(프레임 기준). 커버면 0 으로 즉시 완성 */
  popAt?: number;
  /** 폴짝 강조 */
  hop?: boolean;
  rotY?: number;
  still?: boolean;
}> = ({ id, frame, position = [0, 0, 0], scale = 1, popAt = 0, hop = false, rotY = 0, still = false }) => {
  const s = MATE_SPECS[id];
  const t = frame / 30;
  const k = still ? 1 : Math.min(1, Math.max(0, (frame - popAt) / 12));
  const ease = 1 - Math.pow(1 - k, 3);
  const over = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.18 : 1;
  const sc = still ? 1 : Math.max(0.001, ease * over);
  const bob = Math.sin(t * 3.4 + id.length) * 0.05;
  const jump = hop ? Math.abs(Math.sin(t * 6)) * 0.45 : 0;
  const flap = 0.55 + Math.sin(t * 11 + id.length) * 0.22;
  const blink = (frame + id.length * 9) % 96 > 91 ? 0.15 : 1;
  const sway = Math.sin(t * 1.8 + id.length) * 0.08;
  const armUp = hop ? 0.6 + Math.sin(t * 12) * 0.3 : 0.15;

  return (
    <group position={[position[0], position[1] + bob + jump, position[2]]} rotation={[0, rotY + sway, 0]} scale={scale * sc}>
      {/* 날개 */}
      {([-1, 1] as const).map((x) => (
        <group key={x} position={[x * 0.9, 1.15, -0.25]} rotation={[0, x * 0.2, x * flap]}>
          <Bx p={[x * 0.18, 0.2, 0]} s={[0.46, 0.8, 0.07]} c={s.wing} o={0.82} />
          <Bx p={[x * 0.12, -0.2, 0]} s={[0.3, 0.4, 0.07]} c={s.wing} o={0.7} />
        </group>
      ))}
      <Tail s={s} />
      {/* 발 */}
      {([-1, 1] as const).map((x) => (
        <Bx key={x} p={[x * 0.45, 0.13, 0.12]} s={[0.46, 0.26, 0.56]} c={s.body} />
      ))}
      {/* 머리-몸 한 덩어리 */}
      <Bx p={[0, 1.0, 0]} s={[1.74, 1.4, 1.34]} c={s.body} />
      <Bx p={[0, 1.78, 0]} s={[1.5, 0.22, 1.12]} c={s.body} />
      <Bx p={[0, 0.27, 0]} s={[1.5, 0.2, 1.12]} c={s.body} />
      <Bx p={[0, 0.62, 0.68]} s={[1.0, 0.62, 0.05]} c={s.belly} />
      {/* 팔 */}
      {([-1, 1] as const).map((x) => (
        <group key={x} position={[x * 0.92, 0.82, 0.25]} rotation={[0, 0, -x * armUp]}>
          <Bx p={[x * 0.05, -0.08, 0.25]} s={[0.3, 0.34, 0.5]} c={s.flippers ? s.body : s.body} />
        </group>
      ))}
      {/* 종별 장식 */}
      {id === "bory" && (
        <group position={[0, 1.58, 0.68]}>
          <Bx p={[-0.07, 0.03, 0]} s={[0.1, 0.1, 0.05]} c="#7ec3ff" />
          <Bx p={[0.07, 0.03, 0]} s={[0.1, 0.1, 0.05]} c="#7ec3ff" />
          <Bx p={[0, -0.04, 0]} s={[0.12, 0.1, 0.05]} c="#7ec3ff" />
        </group>
      )}
      {id === "horang" && (
        <>
          {[-0.34, 0, 0.34].map((x) => (
            <Bx key={x} p={[x, 1.62, 0.68]} s={[0.1, 0.34, 0.05]} c="#8e9aa8" />
          ))}
          {([-1, 1] as const).map((x) => (
            <group key={x}>
              <Bx p={[x * 0.88, 1.2, 0.1]} s={[0.05, 0.12, 0.5]} c="#8e9aa8" />
              <Bx p={[x * 0.88, 0.95, 0.1]} s={[0.05, 0.12, 0.5]} c="#8e9aa8" />
            </group>
          ))}
          {/* 청록 스카프 */}
          <Bx p={[0, 0.44, 0.02]} s={[1.78, 0.16, 1.38]} c="#5cc6b5" />
          <Bx p={[0.42, 0.28, 0.72]} s={[0.3, 0.36, 0.1]} c="#2f4a7a" />
        </>
      )}
      {id === "dori" && (
        <>
          <Bx p={[0, 0.98, 0.68]} s={[1.0, 0.34, 0.05]} c="#fff4e6" />
          <Bx p={[0, 0.62, 0.7]} s={[1.14, 0.56, 0.05]} c="#ead2ac" />
          <Bx p={[-0.55, 1.2, 0.68]} s={[0.12, 0.3, 0.05]} c="#fff4e6" />
          <Bx p={[0.55, 1.2, 0.68]} s={[0.12, 0.3, 0.05]} c="#fff4e6" />
        </>
      )}
      {id === "ttokki" && (
        <>
          <Bx p={[1.3 + Math.sin(t * 5) * 0.1, 2.3, 0.2]} s={[0.12, 0.12, 0.12]} c="#fff3a0" glow="#fff3a0" />
          <Bx p={[-1.25, 1.7 + Math.sin(t * 4) * 0.1, 0.3]} s={[0.1, 0.1, 0.1]} c="#fff3a0" glow="#fff3a0" />
        </>
      )}
      {id === "sori" && <Bx p={[0, 1.02, 0.72]} s={[0.18, 0.14, 0.16]} c="#c98f4a" />}
      <Ears s={s} />
      {/* 얼굴 */}
      {([-1, 1] as const).map((x) => (
        <group key={x}>
          <Bx p={[x * 0.46, 1.22, 0.69]} s={[0.17, 0.24 * blink, 0.05]} c={INK} />
          <Bx p={[x * 0.43, 1.28, 0.72]} s={[0.06, 0.07, 0.03]} c="#ffffff" />
          <Bx p={[x * 0.7, 0.98, 0.68]} s={[0.26, 0.14, 0.04]} c={s.cheek} o={0.8} />
        </group>
      ))}
      {!s.beak && <Bx p={[0, 1.04, 0.7]} s={[0.12, 0.08, 0.05]} c={INK} />}
      <Bx p={[0, 0.9, 0.7]} s={[0.16, 0.04, 0.04]} c={INK} />
      <Prop kind={s.prop} t={t} />
    </group>
  );
};
