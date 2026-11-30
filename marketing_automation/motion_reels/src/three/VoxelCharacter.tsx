import React from "react";
import { interpolate } from "remotion";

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
} as const;

export type VoxelMood = "happy" | "puzzled" | "curious" | "tired" | "joy";

type Props = {
  frame: number;
  palette?: VoxelPalette;
  mood?: VoxelMood;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  talk?: boolean;
  wave?: boolean;
  jump?: boolean;
  scarfColor?: string;
  phase?: number;
};

export const VoxelCharacter: React.FC<Props> = ({
  frame,
  palette = VOXEL_PALETTES.water,
  mood = "happy",
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  talk = false,
  wave = false,
  jump = false,
  scarfColor,
  phase = 0,
}) => {
  const t = (frame + phase) / 30;
  const idleBob = Math.sin(t * 3.2) * 0.045;
  const jumpY = jump ? Math.abs(Math.sin(t * 5.2)) * 0.38 : 0;
  const headTiltZ = mood === "puzzled" ? 0.14 : Math.sin(t * 2.1) * 0.05;
  const headPitch = mood === "tired" ? 0.14 : mood === "curious" ? -0.1 : Math.sin(t * 1.7) * 0.04;

  const blinkCycle = (frame + phase * 3) % 92;
  const eyeScaleY = blinkCycle >= 86 && blinkCycle <= 89 ? 0.12 : 1;

  const talkOpen = talk ? 0.05 + Math.abs(Math.sin(t * 14)) * 0.11 : mood === "joy" ? 0.13 : 0.045;

  // Right arm (+X): +Z swings outward & up; Left arm (-X): -Z swings outward & up
  const rightArmRotZ = wave
    ? 2.35 + Math.sin(t * 10) * 0.32
    : mood === "joy"
      ? 2.55 + Math.sin(t * 6) * 0.16
      : 0.14 + Math.sin(t * 3) * 0.07;
  const leftArmRotZ =
    mood === "joy"
      ? -2.55 - Math.sin(t * 6) * 0.16
      : -0.14 - Math.sin(t * 3) * 0.07;

  const browRot = mood === "puzzled" ? 0.22 : mood === "tired" ? -0.18 : 0;
  const legSwing = jump ? Math.sin(t * 5.2) * 0.22 : 0;

  return (
    <group position={[position[0], position[1] + idleBob + jumpY, position[2]]} rotation={rotation} scale={scale}>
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
        <group position={[-0.56, 0.3, 0]} rotation={[0, 0, leftArmRotZ]}>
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
        <group position={[0.56, 0.3, 0]} rotation={[0, 0, rightArmRotZ]}>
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
        <mesh position={[0, 0.04, -0.46]} castShadow>
          <boxGeometry args={[1.22, 0.96, 0.28]} />
          <meshStandardMaterial color={palette.hairDark} roughness={0.58} />
        </mesh>
        {/* Side hair tufts */}
        <mesh position={[-0.58, 0.2, -0.06]} castShadow>
          <boxGeometry args={[0.16, 0.56, 0.94]} />
          <meshStandardMaterial color={palette.hair} roughness={0.55} />
        </mesh>
        <mesh position={[0.58, 0.2, -0.06]} castShadow>
          <boxGeometry args={[0.16, 0.56, 0.94]} />
          <meshStandardMaterial color={palette.hair} roughness={0.55} />
        </mesh>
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
    </group>
  );
};
