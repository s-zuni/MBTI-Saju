import React, { createContext, useContext, useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import { interpolate } from "remotion";
import { VOXEL_PALETTES, VoxelAction, VoxelCharacter, VoxelEffect, VoxelEntrance, VoxelMood } from "./VoxelCharacter";

export type PaletteKey = keyof typeof VOXEL_PALETTES;
export type BackdropKey = "cafe" | "office" | "garden" | "sunset" | "mint" | "sky" | "ocean";
export type CamPreset = "front" | "orbitL" | "orbitR" | "low" | "high" | "close" | "wide" | "push";

export type SceneStageProps = {
  frame: number;
  dur: number;
  mood?: VoxelMood;
  palette?: PaletteKey;
  partnerPalette?: PaletteKey | null;
  talk?: boolean;
  wave?: boolean;
  jump?: boolean;
  coverMode?: boolean;
  /** 씬 연출(카메라/동작/이펙트). 미지정이면 기존 고정 연출 */
  camera?: CamPreset;
  action?: VoxelAction;
  partnerAction?: VoxelAction;
  effect?: VoxelEffect;
  /** TTS 단어 구간과 입 모양 동기화 (true=말하는 중) */
  speaking?: boolean;
  /** 씬 번호(0..) — 입장 방식/좌우 배치 변주에 사용 */
  variant?: number;
  /** 지정하면 같은 팔레트의 군중을 뒤쪽에 깐다 ('온 세상이 ○○라면' 시리즈) */
  crowd?: PaletteKey | null;
  /** 캐러셀 정지컷용: 카메라를 위로 올려(+) 캐릭터를 화면 아래로 내리고, zoom>1이면 멀리서 본다. 미지정 시 기존 동일 */
  frameShift?: { dy: number; zoom: number };
  /** 주인공/상대 성별("♂"/"♀") — 3D 모델 외형(머리·치마)에 반영 */
  heroGender?: string;
  partnerGender?: string;
};

const CROWD_SPOTS: [number, number, number][] = [
  [-2.9, 0, -1.7], [-1.7, 0, -2.3], [-0.6, 0, -2.6], [0.6, 0, -2.6], [1.7, 0, -2.3], [2.9, 0, -1.7],
  [-2.3, 0, -3.2], [-1.1, 0, -3.5], [1.1, 0, -3.5], [2.3, 0, -3.2],
];
const CROWD_ACTIONS: VoxelAction[] = ["cheer", "sway", "nod", "think", "walk", "shrug", "cheer", "sway", "nod", "idle"];

const Crowd: React.FC<{ palette: PaletteKey; frame: number }> = ({ palette, frame }) => (
  <>
    {CROWD_SPOTS.map((p, i) => (
      <VoxelCharacter
        key={i}
        frame={frame}
        palette={resolvePalette(palette)}
        mood="happy"
        position={p}
        rotation={[0, -p[0] * 0.12, 0]}
        scale={0.5}
        gender={i % 2 === 0 ? "♀" : "♂"}
        style={i}
        phase={i * 7}
        action={CROWD_ACTIONS[i]}
      />
    ))}
  </>
);

type Direction = {
  camera: CamPreset;
  action?: VoxelAction;
  partnerAction?: VoxelAction;
  effect?: VoxelEffect;
  speaking?: boolean;
  variant: number;
  frame: number;
  dur: number;
  cover: boolean;
  frameShift?: { dy: number; zoom: number };
  heroGender?: string;
  partnerGender?: string;
};
const DirectionCtx = createContext<Direction>({ camera: "front", variant: 0, frame: 0, dur: 1, cover: false });

const PARTNER_REACT: Record<string, VoxelAction> = {
  surprise: "surprise",
  think: "nod",
  point: "nod",
  nod: "sway",
  cheer: "cheer",
  lean: "nod",
  shrug: "shrug",
  facepalm: "shrug",
  sway: "sway",
  idle: "idle",
  walk: "walk",
};

const resolvePalette = (k?: string) => {
  if (k === "fire") return VOXEL_PALETTES.fire;
  if (k === "wood") return VOXEL_PALETTES.wood;
  if (k === "earth") return VOXEL_PALETTES.earth;
  if (k === "metal") return VOXEL_PALETTES.metal;
  return VOXEL_PALETTES.water;
};

/** 캐릭터를 작게(2026-12-08 요청): 이전 0.94/1.02 → 약 0.62/0.68 */
const CHAR_SCALE_PAIR = 0.62;
const CHAR_SCALE_SOLO = 0.68;

const lerpN = (a: number, b: number, p: number) => a + (b - a) * p;

const applyCam = (
  pos: [number, number, number],
  look: [number, number, number],
  preset: CamPreset,
  p: number,
): { pos: [number, number, number]; look: [number, number, number]; fov: number } => {
  const R = Math.hypot(pos[0] - look[0], pos[2] - look[2]);
  switch (preset) {
    case "orbitL": {
      const a = lerpN(-0.55, -0.12, p);
      return { pos: [look[0] + Math.sin(a) * R, pos[1] + 0.15, look[2] + Math.cos(a) * R], look, fov: 38 };
    }
    case "orbitR": {
      const a = lerpN(0.55, 0.12, p);
      return { pos: [look[0] + Math.sin(a) * R, pos[1] + 0.15, look[2] + Math.cos(a) * R], look, fov: 38 };
    }
    case "low":
      return { pos: [pos[0] * 0.5, 0.85, look[2] + R * 0.95], look: [look[0], 2.15, look[2]], fov: 40 };
    case "high":
      return { pos: [pos[0], 4.6, look[2] + R * 0.95], look: [look[0], 1.2, look[2]], fov: 38 };
    case "close": // 확대 금지(2026-12-08): 기본 거리 유지, 살짝 낮은 각도만
      return { pos: [pos[0], 2.0, look[2] + R * 1.02], look, fov: 38 };
    case "wide":
      return { pos: [pos[0], 3.1, look[2] + R * 1.18], look, fov: 44 };
    case "push":
      return { pos: [pos[0], pos[1], look[2] + R * lerpN(1.12, 1.04, p)], look, fov: 38 };
    default:
      return { pos, look, fov: 38 };
  }
};

/** Deterministic per-frame camera controller (zero jitter in Remotion) */
const CamRig: React.FC<{
  pos: [number, number, number];
  lookAt: [number, number, number];
  fov?: number;
}> = ({ pos, lookAt }) => {
  const { camera } = useThree();
  const d = useContext(DirectionCtx);
  const preset: CamPreset = d.cover ? "front" : d.camera;
  const p = Math.min(1, d.frame / Math.max(d.dur, 1));
  const c0 = applyCam(pos, lookAt, preset, p);
  const fs = d.frameShift;
  const c = fs
    ? {
        ...c0,
        pos: [
          c0.look[0] + (c0.pos[0] - c0.look[0]) * fs.zoom,
          c0.pos[1] + fs.dy,
          c0.look[2] + (c0.pos[2] - c0.look[2]) * fs.zoom,
        ] as [number, number, number],
        look: [c0.look[0], c0.look[1] + fs.dy, c0.look[2]] as [number, number, number],
      }
    : c0;
  useLayoutEffect(() => {
    camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
    if ("fov" in camera && (camera as any).fov !== c.fov) {
      (camera as any).fov = c.fov;
      (camera as any).updateProjectionMatrix();
    }
    camera.lookAt(c.look[0], c.look[1], c.look[2]);
    camera.updateMatrixWorld();
  });
  return null;
};

const ENTRANCES: VoxelEntrance[] = ["drop", "slide", "pop", "slide"];

/** 컨텍스트 연출(동작/이펙트/입모양/입장)을 주인공에 적용 */
const Hero: React.FC<React.ComponentProps<typeof VoxelCharacter>> = (props) => {
  const d = useContext(DirectionCtx);
  return (
    <VoxelCharacter
      action={d.action}
      effect={d.effect}
      speaking={d.speaking}
      entrance={d.cover ? "none" : ENTRANCES[d.variant % ENTRANCES.length]}
      entranceDir={d.variant % 2 ? 1 : -1}
      gender={d.heroGender}
      style={0}
      scale={CHAR_SCALE_SOLO}
      {...props}
    />
  );
};

const Partner: React.FC<React.ComponentProps<typeof VoxelCharacter>> = (props) => {
  const d = useContext(DirectionCtx);
  const act = d.partnerAction || (d.action ? PARTNER_REACT[d.action] : undefined);
  return <VoxelCharacter action={act} entrance={d.cover ? "none" : "pop"} gender={d.partnerGender} style={1} scale={CHAR_SCALE_PAIR} {...props} />;
};

const TwoOrOneCharacters: React.FC<{
  frame: number;
  mood: VoxelMood;
  palette: PaletteKey;
  partnerPalette?: PaletteKey | null;
  talk?: boolean;
  wave?: boolean;
  jump?: boolean;
  spacing?: number;
}> = ({ frame, mood, palette, partnerPalette, talk = true, wave = false, jump = false, spacing = 1.18 }) => {
  const p1 = resolvePalette(palette);
  if (partnerPalette) {
    const p2 = resolvePalette(partnerPalette);
    return (
      <>
        <Hero
          frame={frame}
          palette={p1}
          mood={mood}
          position={[-spacing, 0, 0.25]}
          rotation={[0, 0.34, 0]}
          scale={CHAR_SCALE_PAIR}
          talk={talk}
          wave={wave}
          jump={jump}
        />
        <Partner
          frame={frame}
          palette={p2}
          mood={mood === "tired" ? "curious" : "happy"}
          position={[spacing, 0, 0.25]}
          rotation={[0, -0.34, 0]}
          scale={CHAR_SCALE_PAIR}
          phase={14}
          talk={false}
          speaking={false}
          jump={jump}
        />
      </>
    );
  }
  return (
    <Hero
      frame={frame}
      palette={p1}
      mood={mood}
      position={[0, 0, 0.25]}
      rotation={[0, 0.08, 0]}
      scale={CHAR_SCALE_SOLO}
      talk={talk}
      wave={wave}
      jump={jump}
    />
  );
};

/** 1. SunnyCafe3D: 크림빛 하늘 + 따뜻한 원목 카페 바닥 + 커피 테이블 + 창가 햇살 */
export const SunnyCafe3D: React.FC<SceneStageProps> = ({
  frame,
  dur,
  mood = "curious",
  palette = "water",
  partnerPalette = "fire",
  talk = true,
  wave = false,
  jump = false,
  coverMode = false,
}) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = coverMode ? 10.2 : interpolate(p, [0, 1], [9.8, 8.7]);
  const camX = coverMode ? 0 : Math.sin(frame / 48) * 0.24;

  return (
    <>
      <color attach="background" args={["#fff4e6"]} />
      <fog attach="fog" args={["#fff4e6", 12, 26]} />
      <CamRig pos={[camX, coverMode ? 2.55 : 2.3, camZ]} lookAt={[0, coverMode ? 2.05 : 1.5, 0]} />

      <hemisphereLight args={["#ffffff", "#ffd8a8", 1.15]} />
      <directionalLight position={[4, 8, 6]} intensity={1.35} color="#fff9db" castShadow />
      <pointLight position={[0, 3.8, 1.5]} intensity={1.8} distance={10} color="#ffe8cc" />

      {/* Warm Cafe Floor */}
      <mesh position={[0, -0.3, 0]} receiveShadow>
        <boxGeometry args={[16, 0.6, 16]} />
        <meshStandardMaterial color="#ffe8cc" roughness={0.7} />
      </mesh>
      {/* Pastel Rug */}
      <mesh position={[0, 0.02, 0.2]} receiveShadow>
        <boxGeometry args={[5.2, 0.05, 3.2]} />
        <meshStandardMaterial color="#ffd8a8" roughness={0.85} />
      </mesh>

      {/* Cafe Back Wall Window */}
      <group position={[0, 2.8, -3.6]}>
        <mesh>
          <boxGeometry args={[9.5, 5.8, 0.4]} />
          <meshStandardMaterial color="#fff9db" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.3, 0.22]}>
          <boxGeometry args={[4.4, 2.8, 0.12]} />
          <meshStandardMaterial color="#a5d8ff" emissive="#d0ebff" emissiveIntensity={0.45} />
        </mesh>
      </group>

      {/* Cafe Table & Coffee Cups */}
      <group position={[0, 0, 1.15]}>
        <mesh position={[0, 0.42, 0]} castShadow>
          <boxGeometry args={[0.24, 0.84, 0.24]} />
          <meshStandardMaterial color="#d4a373" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.88, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.35, 0.12, 0.95]} />
          <meshStandardMaterial color="#e6ccb2" roughness={0.6} />
        </mesh>
        <mesh position={[-0.3, 1.04, 0.05]} castShadow>
          <boxGeometry args={[0.22, 0.22, 0.22]} />
          <meshStandardMaterial color="#ffffff" roughness={0.3} />
        </mesh>
        <mesh position={[0.3, 1.04, -0.05]} castShadow>
          <boxGeometry args={[0.22, 0.22, 0.22]} />
          <meshStandardMaterial color="#ffc9c9" roughness={0.3} />
        </mesh>
      </group>

      {/* Floating Sunlight Voxel Cubes */}
      {Array.from({ length: 18 }).map((_, i) => {
        const y = 1.1 + ((frame * 0.025 + i * 0.4) % 3.8);
        return (
          <mesh key={i} position={[((i * 41) % 100) / 16 - 3.1, y, ((i * 23) % 100) / 25 - 1.5]} rotation={[frame * 0.02 + i, frame * 0.02, 0]}>
            <boxGeometry args={[0.1, 0.1, 0.1]} />
            <meshStandardMaterial color="#ffe066" emissive="#ffd43b" emissiveIntensity={0.9} />
          </mesh>
        );
      })}

      <TwoOrOneCharacters frame={frame} mood={mood} palette={palette} partnerPalette={partnerPalette} talk={talk} wave={wave} jump={jump} spacing={1.25} />
    </>
  );
};

/** 2. PastelOffice3D: 연하늘 오피스 + 밝은 메이플 바닥 + 책상/모니터 + 화분 */
export const PastelOffice3D: React.FC<SceneStageProps> = ({
  frame,
  dur,
  mood = "puzzled",
  palette = "water",
  partnerPalette = "fire",
  talk = true,
  wave = false,
  jump = false,
  coverMode = false,
}) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = coverMode ? 10.2 : interpolate(p, [0, 1], [9.8, 8.8]);
  const camX = coverMode ? 0 : Math.sin(frame / 45) * 0.22;

  return (
    <>
      <color attach="background" args={["#e7f5ff"]} />
      <fog attach="fog" args={["#e7f5ff", 12, 26]} />
      <CamRig pos={[camX, coverMode ? 2.55 : 2.3, camZ]} lookAt={[0, coverMode ? 2.05 : 1.5, 0]} />

      <hemisphereLight args={["#ffffff", "#d0ebff", 1.15]} />
      <directionalLight position={[4, 8, 6]} intensity={1.3} color="#fff9db" castShadow />

      {/* Maple Floor */}
      <mesh position={[0, -0.3, 0]} receiveShadow>
        <boxGeometry args={[16, 0.6, 16]} />
        <meshStandardMaterial color="#f8f0dc" roughness={0.68} />
      </mesh>

      {/* Office Glass Partition & Desk Props */}
      <group position={[0, 2.7, -3.5]}>
        <mesh>
          <boxGeometry args={[10, 5.6, 0.3]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.75} />
        </mesh>
        {[-2.2, 0, 2.2].map((wx, i) => (
          <mesh key={i} position={[wx, 0.4, 0.2]}>
            <boxGeometry args={[1.6, 2.6, 0.1]} />
            <meshStandardMaterial color="#bde0fe" emissive="#a5d8ff" emissiveIntensity={0.35} />
          </mesh>
        ))}
      </group>

      {/* Potted Plants Left & Right */}
      {[-2.5, 2.5].map((px, i) => (
        <group key={i} position={[px, 0, -1.2]}>
          <mesh position={[0, 0.35, 0]} castShadow>
            <boxGeometry args={[0.55, 0.7, 0.55]} />
            <meshStandardMaterial color="#fcc2d7" roughness={0.6} />
          </mesh>
          <mesh position={[0, 1.05, 0]} castShadow>
            <boxGeometry args={[0.72, 0.8, 0.72]} />
            <meshStandardMaterial color="#69db7c" roughness={0.65} />
          </mesh>
        </group>
      ))}

      {/* Desk & Pastel Monitor in Front */}
      <group position={[0, 0, 1.25]}>
        <mesh position={[0, 0.68, 0]} castShadow>
          <boxGeometry args={[1.8, 0.14, 0.85]} />
          <meshStandardMaterial color="#ffffff" roughness={0.45} />
        </mesh>
        <mesh position={[0, 1.08, -0.1]} castShadow>
          <boxGeometry args={[0.85, 0.58, 0.12]} />
          <meshStandardMaterial color="#74c0fc" emissive="#a5d8ff" emissiveIntensity={0.5} />
        </mesh>
      </group>

      {/* Floating Notification Cubes */}
      {Array.from({ length: 16 }).map((_, i) => {
        const floatY = 1.4 + Math.sin(frame / 20 + i) * 0.25 + (i % 4) * 0.8;
        return (
          <mesh key={i} position={[((i * 37) % 100) / 16 - 3.1, floatY, ((i * 29) % 100) / 24 - 1.5]} rotation={[frame * 0.02, frame * 0.025 + i, 0]}>
            <boxGeometry args={[0.12, 0.12, 0.12]} />
            <meshStandardMaterial color={i % 2 ? "#74c0fc" : "#ffd43b"} emissive={i % 2 ? "#4dabf7" : "#fcc419"} emissiveIntensity={0.7} />
          </mesh>
        );
      })}

      <TwoOrOneCharacters frame={frame} mood={mood} palette={palette} partnerPalette={partnerPalette} talk={talk} wave={wave} jump={jump} spacing={1.22} />
    </>
  );
};

/** 3. CloudGarden3D: 청량한 하늘 + 몽글 구름 + 민트 잔디 + 떠다니는 황금 모래시계 */
export const CloudGarden3D: React.FC<SceneStageProps> = ({
  frame,
  dur,
  mood = "happy",
  palette = "water",
  partnerPalette = null,
  talk = true,
  wave = false,
  jump = false,
  coverMode = false,
}) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = coverMode ? 10.0 : interpolate(p, [0, 1], [9.6, 8.4]);
  const hgY = 2.0 + Math.sin(frame / 18) * 0.14;

  return (
    <>
      <color attach="background" args={["#a5d8ff"]} />
      <fog attach="fog" args={["#d0ebff", 12, 26]} />
      <CamRig pos={[0, coverMode ? 2.55 : 2.25, camZ]} lookAt={[0, coverMode ? 2.05 : 1.5, 0]} />

      <hemisphereLight args={["#ffffff", "#8ce99a", 1.15]} />
      <directionalLight position={[4, 8, 5]} intensity={1.4} color="#fff9db" castShadow />

      {/* Mint Grass Hill */}
      <mesh position={[0, -0.45, 0]} receiveShadow>
        <boxGeometry args={[14, 0.9, 14]} />
        <meshStandardMaterial color="#8ce99a" roughness={0.7} />
      </mesh>

      {/* Fluffy White Voxel Clouds */}
      {[[-2.5, 4.4, -4.2], [2.4, 4.7, -4.8], [0, 5.0, -5.8]].map(([cx, cy, cz], i) => (
        <group key={i} position={[cx + Math.sin(frame / 45 + i) * 0.25, cy, cz]}>
          <mesh>
            <boxGeometry args={[1.9, 0.6, 1.0]} />
            <meshStandardMaterial color="#ffffff" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.36, 0]}>
            <boxGeometry args={[1.05, 0.42, 0.8]} />
            <meshStandardMaterial color="#ffffff" roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* Blooming Pastel Flowers */}
      {[-2.1, -1.35, 1.45, 2.2].map((fx, i) => (
        <group key={i} position={[fx, 0, 0.9 - (i % 2) * 0.7]}>
          <mesh position={[0, 0.3, 0]}>
            <boxGeometry args={[0.1, 0.6, 0.1]} />
            <meshStandardMaterial color="#40c057" />
          </mesh>
          <mesh position={[0, 0.68, 0]} rotation={[0, frame * 0.03 + i, 0]}>
            <boxGeometry args={[0.36, 0.26, 0.36]} />
            <meshStandardMaterial color={i % 2 ? "#ffd43b" : "#ffa8a8"} emissive={i % 2 ? "#fcc419" : "#ff8787"} emissiveIntensity={0.45} />
          </mesh>
        </group>
      ))}

      {/* Floating Golden Voxel Hourglass on Side */}
      <group position={[1.3, hgY, 0.4]} rotation={[0.12, frame * 0.025, 0.08]} scale={0.86}>
        <mesh position={[0, 0.56, 0]}>
          <boxGeometry args={[0.92, 0.14, 0.92]} />
          <meshStandardMaterial color="#f59f00" metalness={0.55} roughness={0.25} />
        </mesh>
        <mesh position={[0, -0.56, 0]}>
          <boxGeometry args={[0.92, 0.14, 0.92]} />
          <meshStandardMaterial color="#f59f00" metalness={0.55} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.26, 0]}>
          <boxGeometry args={[0.64, 0.44, 0.64]} />
          <meshStandardMaterial color="#ffe066" emissive="#fcc419" emissiveIntensity={0.85} transparent opacity={0.82} />
        </mesh>
        <mesh position={[0, -0.26, 0]}>
          <boxGeometry args={[0.64, 0.44, 0.64]} />
          <meshStandardMaterial color="#ffd43b" emissive="#f59f00" emissiveIntensity={0.95} transparent opacity={0.88} />
        </mesh>
      </group>

      {partnerPalette ? (
        <TwoOrOneCharacters frame={frame} mood={mood} palette={palette} partnerPalette={partnerPalette} talk={talk} wave={wave} jump={jump} spacing={1.15} />
      ) : (
        <Hero frame={frame} palette={resolvePalette(palette)} mood={mood} position={[-0.75, 0, 0.2]} rotation={[0, 0.28, 0]} talk={talk} wave={wave} jump={jump} />
      )}
    </>
  );
};

/** 4. SunsetTerrace3D: 복숭아 노을 하늘 + 크림 테라스 + 파스텔 나무 + 등불 큐브 */
export const SunsetTerrace3D: React.FC<SceneStageProps> = ({
  frame,
  dur,
  mood = "happy",
  palette = "water",
  partnerPalette = null,
  talk = true,
  wave = false,
  jump = false,
  coverMode = false,
}) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = coverMode ? 10.0 : interpolate(p, [0, 1], [9.6, 8.5]);

  return (
    <>
      <color attach="background" args={["#ffd8a8"]} />
      <fog attach="fog" args={["#ffe8cc", 12, 26]} />
      <CamRig pos={[0, coverMode ? 2.55 : 2.25, camZ]} lookAt={[0, coverMode ? 2.05 : 1.5, 0]} />

      <hemisphereLight args={["#fff9db", "#ffc078", 1.15]} />
      <directionalLight position={[0, 7, -4]} intensity={1.55} color="#ffd43b" castShadow />
      <directionalLight position={[3, 5, 5]} intensity={0.95} color="#ffffff" />

      {/* Cream Terrace Floor */}
      <mesh position={[0, -0.35, 0]} receiveShadow>
        <boxGeometry args={[14, 0.7, 14]} />
        <meshStandardMaterial color="#fff3bf" roughness={0.68} />
      </mesh>

      {/* Pastel Trees */}
      {[-2.35, 2.35].map((tx, i) => (
        <group key={i} position={[tx, 0, -2.0]}>
          <mesh position={[0, 0.7, 0]} castShadow>
            <boxGeometry args={[0.38, 1.4, 0.38]} />
            <meshStandardMaterial color="#b07d56" />
          </mesh>
          <mesh position={[0, 1.78, 0]} castShadow>
            <boxGeometry args={[1.45, 1.25, 1.45]} />
            <meshStandardMaterial color={i === 0 ? "#ffa8a8" : "#ffe066"} roughness={0.65} />
          </mesh>
        </group>
      ))}

      {/* Rising Warm Sun Cube */}
      <mesh position={[0, 3.8, -5.4]} rotation={[0, frame * 0.015, 0]}>
        <boxGeometry args={[2.0, 2.0, 2.0]} />
        <meshStandardMaterial color="#fff9db" emissive="#ffd43b" emissiveIntensity={1.6} />
      </mesh>

      {/* Floating Warm Lantern Sparkles */}
      {Array.from({ length: 20 }).map((_, i) => (
        <mesh
          key={i}
          position={[
            ((i * 47) % 100) / 15 - 3.3,
            ((frame * 0.04 + i * 0.35) % 4.6) + 0.25,
            ((i * 29) % 100) / 22 - 2.0,
          ]}
        >
          <boxGeometry args={[0.11, 0.11, 0.11]} />
          <meshStandardMaterial color="#fff9db" emissive="#ffd43b" emissiveIntensity={1.8} />
        </mesh>
      ))}

      <TwoOrOneCharacters frame={frame} mood={mood} palette={palette} partnerPalette={partnerPalette} talk={talk} wave={wave} jump={jump} />
    </>
  );
};

/** 5. MintRoom3D: 파스텔 민트 거실 + 노란 러그 + 소파 + 떠다니는 말풍선 큐브 */
export const MintRoom3D: React.FC<SceneStageProps> = ({
  frame,
  dur,
  mood = "curious",
  palette = "water",
  partnerPalette = null,
  talk = true,
  wave = false,
  jump = false,
  coverMode = false,
}) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = coverMode ? 10.0 : interpolate(p, [0, 1], [9.5, 8.5]);

  return (
    <>
      <color attach="background" args={["#d3f9d8"]} />
      <fog attach="fog" args={["#d3f9d8", 12, 26]} />
      <CamRig pos={[0, coverMode ? 2.55 : 2.25, camZ]} lookAt={[0, coverMode ? 2.05 : 1.5, 0]} />

      <hemisphereLight args={["#ffffff", "#b2f2bb", 1.15]} />
      <directionalLight position={[4, 8, 6]} intensity={1.25} color="#fff9db" castShadow />

      {/* Bright Room Floor & Pastel Rug */}
      <mesh position={[0, -0.35, 0]} receiveShadow>
        <boxGeometry args={[14, 0.7, 14]} />
        <meshStandardMaterial color="#f8f9fa" roughness={0.65} />
      </mesh>
      <mesh position={[0, 0.02, 0.25]} receiveShadow>
        <boxGeometry args={[4.8, 0.05, 3.0]} />
        <meshStandardMaterial color="#ffec99" roughness={0.85} />
      </mesh>

      {/* Cozy Sofa Behind */}
      <group position={[0, 0, -2.0]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <boxGeometry args={[3.4, 0.9, 1.1]} />
          <meshStandardMaterial color="#ffc9c9" roughness={0.75} />
        </mesh>
        <mesh position={[0, 1.05, -0.4]} castShadow>
          <boxGeometry args={[3.4, 0.75, 0.35]} />
          <meshStandardMaterial color="#ffa8a8" roughness={0.75} />
        </mesh>
      </group>

      {/* Floating Pastel Chat Bubbles */}
      {Array.from({ length: 14 }).map((_, i) => {
        const y = 1.4 + Math.sin(frame / 18 + i) * 0.22 + (i % 3) * 0.9;
        return (
          <mesh key={i} position={[((i * 43) % 100) / 16 - 3.1, y, ((i * 23) % 100) / 24 - 1.2]} rotation={[0, frame * 0.02 + i, 0]}>
            <boxGeometry args={[0.24, 0.16, 0.12]} />
            <meshStandardMaterial color={i % 2 ? "#74c0fc" : "#ffe066"} emissive={i % 2 ? "#4dabf7" : "#ffd43b"} emissiveIntensity={0.45} />
          </mesh>
        );
      })}

      <TwoOrOneCharacters frame={frame} mood={mood} palette={palette} partnerPalette={partnerPalette} talk={talk} wave={wave} jump={jump} />
    </>
  );
};

/** 6. RainbowSky3D: 파스텔 블루 하늘 + 흰 구름 + 종이비행기 + 3인 친구 CTA */
export const RainbowSky3D: React.FC<SceneStageProps> = ({
  frame,
  dur,
  mood = "joy",
  palette = "water",
  talk = true,
  wave = true,
  jump = true,
  coverMode = false,
}) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = coverMode ? 10.6 : interpolate(p, [0, 1], [10.4, 9.2]);
  const planeX = interpolate(p, [0, 1], [-3.2, 3.6]);
  const planeY = 3.2 + Math.sin(p * Math.PI) * 0.7;

  return (
    <>
      <color attach="background" args={["#bde0fe"]} />
      <fog attach="fog" args={["#d0ebff", 12, 26]} />
      <CamRig pos={[0, coverMode ? 2.55 : 2.25, camZ]} lookAt={[0, coverMode ? 2.0 : 1.5, 0]} />

      <hemisphereLight args={["#ffffff", "#74c0fc", 1.15]} />
      <directionalLight position={[4, 8, 6]} intensity={1.4} color="#fff9db" castShadow />

      {/* Pastel Terrace Floor */}
      <mesh position={[0, -0.3, 0]} receiveShadow>
        <boxGeometry args={[14, 0.6, 12]} />
        <meshStandardMaterial color="#e7f5ff" roughness={0.65} />
      </mesh>

      {/* Fluffy Clouds */}
      {[[-2.6, 4.6, -4.5], [2.4, 4.9, -5.0], [0.2, 5.2, -6.0]].map(([cx, cy, cz], i) => (
        <group key={i} position={[cx + Math.sin(frame / 50 + i) * 0.3, cy, cz]}>
          <mesh>
            <boxGeometry args={[2.0, 0.65, 1.0]} />
            <meshStandardMaterial color="#ffffff" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.4, 0]}>
            <boxGeometry args={[1.1, 0.45, 0.8]} />
            <meshStandardMaterial color="#ffffff" roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* Gliding Paper Airplane */}
      <group position={[planeX, planeY, 0.6]} rotation={[0.1, 0.3, -0.18]}>
        <mesh>
          <boxGeometry args={[0.75, 0.1, 0.45]} />
          <meshStandardMaterial color="#fff3bf" emissive="#ffd43b" emissiveIntensity={0.85} />
        </mesh>
      </group>

      {/* Hero + 2 Friends */}
      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.wood} mood="happy" position={[-1.5, 0, -0.2]} rotation={[0, 0.25, 0]} scale={0.6} phase={8} gender="♀" style={2} jump={jump} action="sway" />
      <Hero frame={frame} palette={resolvePalette(palette)} mood={mood} position={[0, 0, 0.35]} wave={wave} talk={talk} />
      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.fire} mood="happy" position={[1.5, 0, -0.2]} rotation={[0, -0.25, 0]} scale={0.6} phase={16} gender="♂" style={1} jump={jump} action="cheer" />
    </>
  );
};

/** 7. OceanDock3D: 임수(큰 강/바다)용 — 출렁이는 파스텔 바다 + 나무 부두 + 돛단배 + 구름 */
export const OceanDock3D: React.FC<SceneStageProps> = ({
  frame,
  dur,
  mood = "curious",
  palette = "water",
  partnerPalette = null,
  talk = true,
  wave = false,
  jump = false,
  coverMode = false,
}) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = coverMode ? 10.2 : interpolate(p, [0, 1], [9.8, 8.8]);
  const boatX = interpolate(p, [0, 1], [-4.2, 4.6]);
  const tiles: React.ReactNode[] = [];
  for (let gx = -6; gx <= 6; gx++) {
    for (let gz = -9; gz <= 3; gz++) {
      const w = Math.sin(frame / 14 + gx * 0.75 + gz * 0.55) * 0.13;
      const dark = (gx + gz) % 2 === 0;
      tiles.push(
        <mesh key={`${gx}_${gz}`} position={[gx * 1.3, -0.55 + w, gz * 1.3]}>
          <boxGeometry args={[1.26, 0.5, 1.26]} />
          <meshStandardMaterial color={dark ? "#4dabf7" : "#74c0fc"} roughness={0.35} />
        </mesh>,
      );
    }
  }
  return (
    <>
      <color attach="background" args={["#c5ecff"]} />
      <fog attach="fog" args={["#d8f3ff", 13, 30]} />
      <CamRig pos={[Math.sin(frame / 52) * 0.2, coverMode ? 2.55 : 2.3, camZ]} lookAt={[0, coverMode ? 2.05 : 1.5, 0]} />

      <hemisphereLight args={["#ffffff", "#74c0fc", 1.2]} />
      <directionalLight position={[4, 8, 6]} intensity={1.35} color="#fff9db" castShadow />

      {tiles}

      {/* Wooden dock */}
      <group position={[0, 0, 0.1]}>
        <mesh position={[0, -0.12, 0]} receiveShadow castShadow>
          <boxGeometry args={[5.6, 0.24, 3.4]} />
          <meshStandardMaterial color="#d9a066" roughness={0.75} />
        </mesh>
        {[-2.2, -0.75, 0.75, 2.2].map((px, i) => (
          <mesh key={i} position={[px, -0.12, 0]} receiveShadow>
            <boxGeometry args={[0.06, 0.26, 3.42]} />
            <meshStandardMaterial color="#b9834a" roughness={0.8} />
          </mesh>
        ))}
        {[-2.6, 2.6].map((px, i) => (
          <mesh key={i} position={[px, 0.35, -1.5]} castShadow>
            <boxGeometry args={[0.2, 0.9, 0.2]} />
            <meshStandardMaterial color="#b07d56" roughness={0.8} />
          </mesh>
        ))}
      </group>

      {/* Sailboat drifting behind */}
      <group position={[boatX, 0.05 + Math.sin(frame / 12) * 0.08, -4.2]} rotation={[0, 0, Math.sin(frame / 12) * 0.05]}>
        <mesh position={[0, 0.1, 0]} castShadow>
          <boxGeometry args={[1.8, 0.4, 0.8]} />
          <meshStandardMaterial color="#ffa8a8" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.95, 0]}>
          <boxGeometry args={[0.08, 1.5, 0.08]} />
          <meshStandardMaterial color="#b07d56" />
        </mesh>
        <mesh position={[0.35, 1.0, 0]}>
          <boxGeometry args={[0.9, 1.2, 0.05]} />
          <meshStandardMaterial color="#ffffff" roughness={0.8} />
        </mesh>
      </group>

      {/* Sun + clouds */}
      <mesh position={[3.4, 5.2, -7]} rotation={[0, frame * 0.012, 0]}>
        <boxGeometry args={[1.6, 1.6, 1.6]} />
        <meshStandardMaterial color="#fff9db" emissive="#ffd43b" emissiveIntensity={1.4} />
      </mesh>
      {[[-2.6, 4.6, -5.2], [1.2, 5.2, -6.2]].map(([cx, cy, cz], i) => (
        <group key={i} position={[cx + Math.sin(frame / 55 + i) * 0.3, cy, cz]}>
          <mesh>
            <boxGeometry args={[2.0, 0.6, 1.0]} />
            <meshStandardMaterial color="#ffffff" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.38, 0]}>
            <boxGeometry args={[1.1, 0.42, 0.8]} />
            <meshStandardMaterial color="#ffffff" roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* Rising bubbles */}
      {Array.from({ length: 14 }).map((_, i) => (
        <mesh key={i} position={[((i * 53) % 100) / 14 - 3.5, ((frame * 0.03 + i * 0.5) % 3.6) + 0.2, -1.5 - ((i * 17) % 100) / 30]}>
          <boxGeometry args={[0.1, 0.1, 0.1]} />
          <meshStandardMaterial color="#e7f5ff" emissive="#a5d8ff" emissiveIntensity={0.7} transparent opacity={0.85} />
        </mesh>
      ))}

      {partnerPalette ? (
        <TwoOrOneCharacters frame={frame} mood={mood} palette={palette} partnerPalette={partnerPalette} talk={talk} wave={wave} jump={jump} spacing={1.2} />
      ) : (
        <Hero frame={frame} palette={resolvePalette(palette)} mood={mood} position={[0, 0, 0.3]} rotation={[0, 0.1, 0]} talk={talk} wave={wave} jump={jump} />
      )}
    </>
  );
};

export const BrightVoxelStage: React.FC<SceneStageProps & { backdrop: BackdropKey }> = ({ backdrop, crowd, ...rest }) => {
  const dir: Direction = {
    camera: rest.camera || "front",
    action: rest.action,
    partnerAction: rest.partnerAction,
    effect: rest.effect,
    speaking: rest.speaking,
    variant: rest.variant || 0,
    frame: rest.frame,
    dur: rest.dur,
    cover: Boolean(rest.coverMode),
    frameShift: rest.frameShift,
    heroGender: rest.heroGender,
    partnerGender: rest.partnerGender,
  };
  let scene: React.ReactNode;
  switch (backdrop) {
    case "cafe":
      scene = <SunnyCafe3D {...rest} />;
      break;
    case "office":
      scene = <PastelOffice3D {...rest} />;
      break;
    case "garden":
      scene = <CloudGarden3D {...rest} />;
      break;
    case "sunset":
      scene = <SunsetTerrace3D {...rest} />;
      break;
    case "mint":
      scene = <MintRoom3D {...rest} />;
      break;
    case "ocean":
      scene = <OceanDock3D {...rest} />;
      break;
    case "sky":
    default:
      scene = <RainbowSky3D {...rest} />;
  }
  return (
    <DirectionCtx.Provider value={dir}>
      {scene}
      {crowd && <Crowd palette={crowd} frame={rest.frame} />}
    </DirectionCtx.Provider>
  );
};
