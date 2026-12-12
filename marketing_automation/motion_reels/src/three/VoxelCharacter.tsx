import React from "react";

export type VoxelPalette = {
  hair: string;
  hairDark: string;
  hoodie: string;
  hoodieAccent: string;
  pants: string;
  skin: string;
  shoe: string;
};

export const VOXEL_PALETTES = {
  water: {
    hair: "#4ea8de",
    hairDark: "#3282b8",
    hoodie: "#74c0fc",
    hoodieAccent: "#e7f5ff",
    pants: "#4a607a",
    skin: "#ffdec7",
    shoe: "#f8f9fa",
  },
  fire: {
    hair: "#f76707",
    hairDark: "#d9480f",
    hoodie: "#fcc419",
    hoodieAccent: "#fff9db",
    pants: "#5c5470",
    skin: "#ffdec7",
    shoe: "#f8f9fa",
  },
  wood: {
    hair: "#6d4c3d",
    hairDark: "#4a3525",
    hoodie: "#40c057",
    hoodieAccent: "#ebfbee",
    pants: "#4c6b58",
    skin: "#ffdec7",
    shoe: "#f8f9fa",
  },
  earth: {
    hair: "#8d6e63",
    hairDark: "#6d4c41",
    hoodie: "#e0b46c",
    hoodieAccent: "#fff4e0",
    pants: "#6b5a4a",
    skin: "#ffdec7",
    shoe: "#f8f9fa",
  },
  metal: {
    hair: "#868e96",
    hairDark: "#495057",
    hoodie: "#e9ecef",
    hoodieAccent: "#ffffff",
    pants: "#5c677d",
    skin: "#ffdec7",
    shoe: "#f8f9fa",
  },
} as const;

export type VoxelMood = "happy" | "puzzled" | "curious" | "tired" | "joy";

/** 씬마다 다른 연기를 주기 위한 동작 세트. 미지정이면 기존(레거시) 동작을 유지한다. */
export type VoxelAction =
  | "idle"
  | "think"
  | "shrug"
  | "point"
  | "cheer"
  | "nod"
  | "lean"
  | "sway"
  | "surprise"
  | "facepalm"
  | "walk";
export const VOXEL_ACTIONS: VoxelAction[] = [
  "idle", "think", "shrug", "point", "cheer", "nod", "lean", "sway", "surprise", "facepalm", "walk",
];
export type VoxelEffect = "none" | "question" | "exclaim" | "heart" | "spark" | "dots" | "drop";
export type VoxelEntrance = "none" | "drop" | "slide" | "pop";

type Props = {
  frame: number;
  palette?: VoxelPalette;
  mood?: VoxelMood;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  talk?: boolean;
  /** 지정하면 TTS 단어 구간과 입 모양을 동기화한다(true=말하는 중). */
  speaking?: boolean;
  wave?: boolean;
  jump?: boolean;
  scarfColor?: string;
  phase?: number;
  action?: VoxelAction;
  effect?: VoxelEffect;
  entrance?: VoxelEntrance;
  /** slide 입장 방향 (-1: 왼쪽에서, 1: 오른쪽에서) */
  entranceDir?: number;
  /** 성별: "♀"/"female" 이면 긴머리·리본·치마, 그 외는 남성형(짧은 머리). 미지정=남성형 */
  gender?: string;
  /** 머리 모양 변주(0..2) */
  style?: number;
};

const GLYPHS: Record<Exclude<VoxelEffect, "none">, { rows: string[]; color: string }> = {
  question: { rows: [".###.", "#...#", "....#", "..##.", "..#..", ".....", "..#.."], color: "#ffe066" },
  exclaim: { rows: ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."], color: "#ff6b6b" },
  heart: { rows: [".#.#.", "#####", "#####", ".###.", "..#.."], color: "#ff8fab" },
  spark: { rows: ["..#..", "..#..", "#####", "..#..", "..#.."], color: "#fff3a0" },
  dots: { rows: ["#.#.#"], color: "#adb5bd" },
  drop: { rows: ["..#..", ".###.", "#####", "#####", ".###."], color: "#74c0fc" },
};

const Glyph: React.FC<{ kind: Exclude<VoxelEffect, "none">; frame: number; delay?: number }> = ({ kind, frame, delay = 10 }) => {
  const g = GLYPHS[kind];
  const local = frame - delay;
  if (local < 0) return null;
  const pop = Math.min(1, local / 8);
  const k = 0.13;
  const h = g.rows.length;
  const w = g.rows[0].length;
  const bob = Math.sin(frame / 7) * 0.08;
  return (
    <group position={[0.85, 3.15 + bob, 0.1]} scale={pop * (1 + 0.08 * Math.sin(frame / 5))} rotation={[0, Math.sin(frame / 20) * 0.3, 0]}>
      {g.rows.flatMap((row, ry) =>
        row.split("").map((c, cx) =>
          c === "#" ? (
            <mesh key={`${ry}-${cx}`} position={[(cx - (w - 1) / 2) * k, ((h - 1) / 2 - ry) * k, 0]}>
              <boxGeometry args={[k * 0.94, k * 0.94, k * 0.9]} />
              <meshStandardMaterial color={g.color} emissive={g.color} emissiveIntensity={0.55} roughness={0.4} />
            </mesh>
          ) : null
        )
      )}
    </group>
  );
};

const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

type Pose = {
  rx?: number; rz?: number; lx?: number; lz?: number;
  headPitch?: number; headTilt?: number;
  bodyY?: number; bodyPitch?: number; bodyYaw?: number;
  leg?: number; eye?: number;
};

const poseFor = (a: VoxelAction, t: number, frame: number): Pose => {
  switch (a) {
    case "think":
      return { rx: -2.1 + Math.sin(t * 2) * 0.05, rz: -0.15, headTilt: 0.16, headPitch: 0.08 + Math.sin(t * 1.6) * 0.04, bodyYaw: Math.sin(t * 1.2) * 0.12 };
    case "shrug":
      return { rx: -0.4, rz: 1.0 + Math.sin(t * 5) * 0.1, lx: -0.4, lz: -1.0 - Math.sin(t * 5) * 0.1, headTilt: Math.sin(t * 3) * 0.15, bodyY: Math.abs(Math.sin(t * 5)) * 0.04 };
    case "point":
      return { rx: -1.45 + Math.sin(t * 8) * 0.07, rz: 0.35, headPitch: -0.05, bodyYaw: -0.2 };
    case "cheer":
      return { rz: 2.7 + Math.sin(t * 9) * 0.2, lz: -2.7 - Math.sin(t * 9) * 0.2, bodyY: Math.abs(Math.sin(t * 6)) * 0.3, leg: Math.sin(t * 6) * 0.2 };
    case "nod":
      return { headPitch: 0.1 + Math.sin(t * 6) * 0.14, rz: 0.3 + Math.sin(t * 3) * 0.1, lz: -0.3 };
    case "lean":
      return { bodyPitch: 0.2, rz: 0.5 + Math.sin(t * 4) * 0.25, rx: -0.5, headPitch: -0.05 };
    case "sway":
      return { bodyYaw: Math.sin(t * 2.2) * 0.35, rz: 0.35 + Math.sin(t * 4.4) * 0.25, lz: -0.35 - Math.sin(t * 4.4 + 1.5) * 0.25, bodyY: Math.abs(Math.sin(t * 2.2)) * 0.03 };
    case "surprise": {
      const hop = Math.max(0, Math.sin((Math.min(frame, 12) / 12) * Math.PI)) * 0.45;
      return { rz: 1.25, lz: -1.25, rx: -0.3, lx: -0.3, headPitch: -0.18, bodyY: hop, bodyPitch: -0.12, eye: 1.25 };
    }
    case "facepalm":
      return { rx: -2.55, rz: -0.45, headPitch: 0.28, headTilt: -0.1, bodyY: -0.02 };
    case "walk":
      return { leg: Math.sin(t * 9) * 0.5, rx: Math.sin(t * 9) * 0.6, lx: -Math.sin(t * 9) * 0.6, bodyY: Math.abs(Math.sin(t * 9)) * 0.06 };
    default:
      return {};
  }
};

export const VoxelCharacter: React.FC<Props> = ({
  frame,
  palette = VOXEL_PALETTES.water,
  mood = "happy",
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  talk = false,
  speaking,
  wave = false,
  jump = false,
  scarfColor,
  phase = 0,
  action,
  effect = "none",
  entrance = "none",
  entranceDir = 1,
  gender,
  style = 0,
}) => {
  const female = gender === "♀" || gender === "female";
  const sty = ((style % 3) + 3) % 3;
  const t = (frame + phase) / 30;
  const pose: Pose = action ? poseFor(action, t, frame) : {};
  // 동작 전환이 튀지 않도록 첫 8프레임 동안 포즈를 서서히 적용
  const blend = action ? Math.min(1, frame / 8) : 1;
  const mix = (target: number | undefined, base: number) => (target === undefined ? base : base + (target - base) * blend);

  const en = entrance === "none" ? 1 : easeOutBack(Math.min(1, frame / 14));
  const enY = entrance === "drop" ? (1 - Math.min(1, en)) * 2.4 : 0;
  const enX = entrance === "slide" ? (1 - Math.min(1, en)) * 2.6 * entranceDir : 0;
  const enS = entrance === "pop" ? Math.max(0.05, en) : 1;
  const walkLegs = entrance === "slide" && frame < 14 ? Math.sin(frame * 0.9) * 0.45 : 0;

  const idleBob = Math.sin(t * 3.2) * 0.045;
  const jumpY = jump ? Math.abs(Math.sin(t * 5.2)) * 0.38 : 0;
  const headTiltZ = mix(pose.headTilt, mood === "puzzled" ? 0.14 : Math.sin(t * 2.1) * 0.05);
  const headPitch = mix(pose.headPitch, mood === "tired" ? 0.14 : mood === "curious" ? -0.1 : Math.sin(t * 1.7) * 0.04);

  const blinkCycle = (frame + phase * 3) % 92;
  const blink = blinkCycle >= 86 && blinkCycle <= 89 ? 0.12 : 1;
  const eyeScaleY = blink === 1 ? (pose.eye ?? 1) : blink;

  const speakNow = speaking === undefined ? talk : speaking;
  const talkOpen = speakNow
    ? 0.05 + Math.abs(Math.sin(t * 14)) * 0.11
    : speaking === false
      ? 0.035
      : mood === "joy"
        ? 0.13
        : 0.045;

  // Right arm (+X): +Z swings outward & up; Left arm (-X): -Z swings outward & up
  const legacyR = wave
    ? 2.35 + Math.sin(t * 10) * 0.32
    : mood === "joy"
      ? 2.55 + Math.sin(t * 6) * 0.16
      : 0.14 + Math.sin(t * 3) * 0.07;
  const legacyL = mood === "joy" ? -2.55 - Math.sin(t * 6) * 0.16 : -0.14 - Math.sin(t * 3) * 0.07;
  const rightArmRotZ = mix(pose.rz, legacyR);
  const leftArmRotZ = mix(pose.lz, legacyL);
  const rightArmRotX = mix(pose.rx, 0);
  const leftArmRotX = mix(pose.lx, 0);

  const browRot = mood === "puzzled" ? 0.22 : mood === "tired" ? -0.18 : 0;
  const legSwing = mix(pose.leg, jump ? Math.sin(t * 5.2) * 0.22 : 0) + walkLegs;
  const bodyY = mix(pose.bodyY, 0);
  const bodyPitch = mix(pose.bodyPitch, 0);
  const bodyYaw = mix(pose.bodyYaw, 0);

  return (
    <group
      position={[position[0] + enX, position[1] + idleBob + jumpY + bodyY + enY, position[2]]}
      rotation={[rotation[0] + bodyPitch, rotation[1] + bodyYaw, rotation[2]]}
      scale={scale * enS}
    >
      {/* Legs */}
      <group position={[-0.22, 0.42, 0]} rotation={[legSwing, 0, 0]}>
        <mesh position={[0, -0.18, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.32, 0.56, 0.32]} />
          <meshStandardMaterial color={palette.pants} roughness={0.75} />
        </mesh>
        <mesh position={[0, -0.46, 0.05]} castShadow receiveShadow>
          <boxGeometry args={[0.35, 0.16, 0.42]} />
          <meshStandardMaterial color={palette.shoe} roughness={0.5} />
        </mesh>
      </group>
      <group position={[0.22, 0.42, 0]} rotation={[-legSwing, 0, 0]}>
        <mesh position={[0, -0.18, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.32, 0.56, 0.32]} />
          <meshStandardMaterial color={palette.pants} roughness={0.75} />
        </mesh>
        <mesh position={[0, -0.46, 0.05]} castShadow receiveShadow>
          <boxGeometry args={[0.35, 0.16, 0.42]} />
          <meshStandardMaterial color={palette.shoe} roughness={0.5} />
        </mesh>
      </group>

      {female && (
        <mesh position={[0, 0.62, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.98, 0.3, 0.62]} />
          <meshStandardMaterial color={palette.hoodieAccent} roughness={0.7} />
        </mesh>
      )}

      {/* Torso (Hoodie) */}
      <group position={[0, 1.05, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.84, 0.86, 0.48]} />
          <meshStandardMaterial color={palette.hoodie} roughness={0.65} />
        </mesh>
        {/* Front kangaroo pocket */}
        <mesh position={[0, -0.2, 0.25]} castShadow>
          <boxGeometry args={[0.52, 0.26, 0.06]} />
          <meshStandardMaterial color={palette.hoodie} roughness={0.7} />
        </mesh>
        {/* Hoodie collar & drawstrings */}
        <mesh position={[0, 0.42, -0.04]} castShadow>
          <boxGeometry args={[0.68, 0.14, 0.54]} />
          <meshStandardMaterial color={palette.hoodie} roughness={0.65} />
        </mesh>
        <mesh position={[-0.12, 0.18, 0.25]}>
          <boxGeometry args={[0.045, 0.28, 0.03]} />
          <meshStandardMaterial color={palette.hoodieAccent} roughness={0.5} />
        </mesh>
        <mesh position={[0.12, 0.18, 0.25]}>
          <boxGeometry args={[0.045, 0.28, 0.03]} />
          <meshStandardMaterial color={palette.hoodieAccent} roughness={0.5} />
        </mesh>
        {/* Optional cozy scarf */}
        {scarfColor && (
          <>
            <mesh position={[0, 0.44, 0.02]} castShadow>
              <boxGeometry args={[0.76, 0.22, 0.58]} />
              <meshStandardMaterial color={scarfColor} roughness={0.85} />
            </mesh>
            <mesh position={[0.24, 0.15, 0.29]} castShadow>
              <boxGeometry args={[0.2, 0.46, 0.1]} />
              <meshStandardMaterial color={scarfColor} roughness={0.85} />
            </mesh>
          </>
        )}

        {/* Left Arm */}
        <group position={[-0.56, 0.3, 0]} rotation={[leftArmRotX, 0, leftArmRotZ]}>
          <mesh position={[0, -0.26, 0]} castShadow>
            <boxGeometry args={[0.26, 0.64, 0.28]} />
            <meshStandardMaterial color={palette.hoodie} roughness={0.65} />
          </mesh>
          <mesh position={[0, -0.62, 0]} castShadow>
            <boxGeometry args={[0.22, 0.2, 0.22]} />
            <meshStandardMaterial color={palette.skin} roughness={0.6} />
          </mesh>
        </group>

        {/* Right Arm */}
        <group position={[0.56, 0.3, 0]} rotation={[rightArmRotX, 0, rightArmRotZ]}>
          <mesh position={[0, -0.26, 0]} castShadow>
            <boxGeometry args={[0.26, 0.64, 0.28]} />
            <meshStandardMaterial color={palette.hoodie} roughness={0.65} />
          </mesh>
          <mesh position={[0, -0.62, 0]} castShadow>
            <boxGeometry args={[0.22, 0.2, 0.22]} />
            <meshStandardMaterial color={palette.skin} roughness={0.6} />
          </mesh>
        </group>
      </group>

      {/* Head */}
      <group position={[0, 2.02, 0]} rotation={[headPitch, 0, headTiltZ]}>
        {/* Main head cube */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.14, 1.06, 1.04]} />
          <meshStandardMaterial color={palette.skin} roughness={0.58} />
        </mesh>

        {/* Ears */}
        <mesh position={[-0.6, -0.02, 0]} castShadow>
          <boxGeometry args={[0.14, 0.24, 0.18]} />
          <meshStandardMaterial color={palette.skin} roughness={0.6} />
        </mesh>
        <mesh position={[0.6, -0.02, 0]} castShadow>
          <boxGeometry args={[0.14, 0.24, 0.18]} />
          <meshStandardMaterial color={palette.skin} roughness={0.6} />
        </mesh>

        {/* Layered Voxel Hair */}
        <mesh position={[0, 0.48, -0.04]} castShadow>
          <boxGeometry args={[1.24, 0.34, 1.14]} />
          <meshStandardMaterial color={palette.hair} roughness={0.55} />
        </mesh>
        {/* Back hair */}
        {female ? (
          sty === 1 ? null : (
            <mesh position={[0, sty === 2 ? -0.14 : -0.5, -0.46]} castShadow>
              <boxGeometry args={[1.22, sty === 2 ? 1.2 : 1.9, 0.28]} />
              <meshStandardMaterial color={palette.hairDark} roughness={0.58} />
            </mesh>
          )
        ) : (
          <mesh position={[0, 0.14, -0.46]} castShadow>
            <boxGeometry args={[1.22, 0.7, 0.28]} />
            <meshStandardMaterial color={palette.hairDark} roughness={0.58} />
          </mesh>
        )}
        {/* Side hair */}
        {([-1, 1] as const).map((sx) => (
          <mesh key={sx} position={[sx * 0.58, female ? -0.08 : 0.28, female ? 0.0 : -0.06]} castShadow>
            <boxGeometry args={[0.16, female ? 0.98 : 0.4, female ? 0.6 : 0.94]} />
            <meshStandardMaterial color={palette.hair} roughness={0.55} />
          </mesh>
        ))}
        {/* 여성: 리본 / 양갈래 / 포니테일 장식 */}
        {female && sty === 0 && (
          <mesh position={[0.5, 0.55, 0.3]} castShadow>
            <boxGeometry args={[0.34, 0.2, 0.16]} />
            <meshStandardMaterial color={palette.hoodieAccent} roughness={0.5} />
          </mesh>
        )}
        {female && sty === 1 &&
          ([-1, 1] as const).map((sx) => (
            <group key={sx}>
              <mesh position={[sx * 0.78, -0.3, -0.05]} castShadow>
                <boxGeometry args={[0.3, 1.1, 0.3]} />
                <meshStandardMaterial color={palette.hair} roughness={0.55} />
              </mesh>
              <mesh position={[sx * 0.78, 0.28, -0.05]} castShadow>
                <boxGeometry args={[0.34, 0.12, 0.34]} />
                <meshStandardMaterial color={palette.hoodieAccent} roughness={0.5} />
              </mesh>
            </group>
          ))}
        {female && sty === 2 && (
          <mesh position={[0, 0.5, -0.62]} castShadow>
            <boxGeometry args={[0.3, 0.3, 0.3]} />
            <meshStandardMaterial color={palette.hoodieAccent} roughness={0.5} />
          </mesh>
        )}
        {/* 남성: 스타일별 윗머리 볼륨 */}
        {!female && sty === 1 && (
          <mesh position={[0, 0.8, 0.2]} castShadow>
            <boxGeometry args={[0.7, 0.24, 0.5]} />
            <meshStandardMaterial color={palette.hair} roughness={0.52} />
          </mesh>
        )}
        {!female && sty === 2 && (
          <mesh position={[0, 0.7, -0.1]} castShadow>
            <boxGeometry args={[0.9, 0.2, 0.9]} />
            <meshStandardMaterial color={palette.hairDark} roughness={0.52} />
          </mesh>
        )}
        {/* Front bangs voxel blocks */}
        <mesh position={[-0.32, 0.34, 0.53]} castShadow>
          <boxGeometry args={[0.36, 0.24, 0.14]} />
          <meshStandardMaterial color={palette.hair} roughness={0.55} />
        </mesh>
        <mesh position={[0.04, 0.38, 0.54]} castShadow>
          <boxGeometry args={[0.34, 0.28, 0.14]} />
          <meshStandardMaterial color={palette.hairDark} roughness={0.55} />
        </mesh>
        <mesh position={[0.38, 0.33, 0.53]} castShadow>
          <boxGeometry args={[0.3, 0.22, 0.14]} />
          <meshStandardMaterial color={palette.hair} roughness={0.55} />
        </mesh>
        {/* Top hair ahoge / voxel tufts */}
        <mesh position={[-0.18, 0.72, 0.08]} castShadow>
          <boxGeometry args={[0.28, 0.2, 0.28]} />
          <meshStandardMaterial color={palette.hair} roughness={0.52} />
        </mesh>
        <mesh position={[0.2, 0.69, -0.05]} castShadow>
          <boxGeometry args={[0.24, 0.16, 0.24]} />
          <meshStandardMaterial color={palette.hairDark} roughness={0.52} />
        </mesh>

        {/* Eyes */}
        {[-0.26, 0.26].map((ex, idx) => (
          <group key={idx} position={[ex, 0.02, 0.53]} scale={[1, eyeScaleY, 1]}>
            <mesh>
              <boxGeometry args={[0.2, 0.24, 0.04]} />
              <meshStandardMaterial color="#ffffff" roughness={0.2} />
            </mesh>
            <mesh position={[0, -0.01, 0.02]}>
              <boxGeometry args={[0.13, 0.18, 0.03]} />
              <meshStandardMaterial color="#242952" roughness={0.15} />
            </mesh>
            <mesh position={[0.035, 0.045, 0.036]}>
              <boxGeometry args={[0.045, 0.045, 0.02]} />
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.4} />
            </mesh>
          </group>
        ))}

        {/* Eyebrows */}
        <mesh position={[-0.26, 0.22, 0.54]} rotation={[0, 0, browRot]}>
          <boxGeometry args={[0.24, 0.06, 0.04]} />
          <meshStandardMaterial color={palette.hairDark} roughness={0.6} />
        </mesh>
        <mesh position={[0.26, 0.22, 0.54]} rotation={[0, 0, -browRot]}>
          <boxGeometry args={[0.24, 0.06, 0.04]} />
          <meshStandardMaterial color={palette.hairDark} roughness={0.6} />
        </mesh>

        {/* Rosy Cheeks */}
        <mesh position={[-0.4, -0.14, 0.525]}>
          <boxGeometry args={[0.18, 0.09, 0.02]} />
          <meshStandardMaterial color="#ff99a8" roughness={0.8} transparent opacity={0.75} />
        </mesh>
        <mesh position={[0.4, -0.14, 0.525]}>
          <boxGeometry args={[0.18, 0.09, 0.02]} />
          <meshStandardMaterial color="#ff99a8" roughness={0.8} transparent opacity={0.75} />
        </mesh>

        {/* Mouth */}
        <mesh position={[0, -0.23, 0.53]}>
          <boxGeometry args={[mood === "joy" ? 0.3 : 0.22, talkOpen, 0.04]} />
          <meshStandardMaterial color={mood === "joy" || talk ? "#7c2d3e" : "#4a2e38"} roughness={0.5} />
        </mesh>
      </group>
      {effect !== "none" && <Glyph kind={effect} frame={frame} />}
    </group>
  );
};
