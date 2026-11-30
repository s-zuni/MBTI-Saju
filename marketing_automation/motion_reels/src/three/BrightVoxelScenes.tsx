import React, { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { interpolate } from "remotion";
import { VOXEL_PALETTES, VoxelCharacter, VoxelMood } from "./VoxelCharacter";

export type PaletteKey = keyof typeof VOXEL_PALETTES;
export type BackdropKey = "cafe" | "office" | "garden" | "sunset" | "mint" | "sky";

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
};

const resolvePalette = (k?: string) => {
  if (k === "fire") return VOXEL_PALETTES.fire;
  if (k === "wood") return VOXEL_PALETTES.wood;
  return VOXEL_PALETTES.water;
};

/** Deterministic per-frame camera controller (zero jitter in Remotion) */
const CamRig: React.FC<{
  pos: [number, number, number];
  lookAt: [number, number, number];
  fov?: number;
}> = ({ pos, lookAt, fov = 38 }) => {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(pos[0], pos[1], pos[2]);
    if ("fov" in camera && (camera as any).fov !== fov) {
      (camera as any).fov = fov;
      (camera as any).updateProjectionMatrix();
    }
    camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
  }, [camera, pos[0], pos[1], pos[2], lookAt[0], lookAt[1], lookAt[2], fov]);
  return null;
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
        <VoxelCharacter
          frame={frame}
          palette={p1}
          mood={mood}
          position={[-spacing, 0, 0.25]}
          rotation={[0, 0.34, 0]}
          scale={0.94}
          talk={talk}
          wave={wave}
          jump={jump}
        />
        <VoxelCharacter
          frame={frame}
          palette={p2}
          mood={mood === "tired" ? "curious" : "happy"}
          position={[spacing, 0, 0.25]}
          rotation={[0, -0.34, 0]}
          scale={0.94}
          phase={14}
          talk={false}
          jump={jump}
        />
      </>
    );
  }
  return (
    <VoxelCharacter
      frame={frame}
      palette={p1}
      mood={mood}
      position={[0, 0, 0.25]}
      rotation={[0, 0.08, 0]}
      scale={1.02}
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
        <VoxelCharacter frame={frame} palette={resolvePalette(palette)} mood={mood} position={[-0.75, 0, 0.2]} rotation={[0, 0.28, 0]} talk={talk} wave={wave} jump={jump} />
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
      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.wood} mood="happy" position={[-1.75, 0, -0.2]} rotation={[0, 0.25, 0]} scale={0.9} phase={8} jump={jump} />
      <VoxelCharacter frame={frame} palette={resolvePalette(palette)} mood={mood} position={[0, 0, 0.35]} wave={wave} talk={talk} />
      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.fire} mood="happy" position={[1.75, 0, -0.2]} rotation={[0, -0.25, 0]} scale={0.9} phase={16} jump={jump} />
    </>
  );
};

export const BrightVoxelStage: React.FC<SceneStageProps & { backdrop: BackdropKey }> = ({ backdrop, ...rest }) => {
  switch (backdrop) {
    case "cafe":
      return <SunnyCafe3D {...rest} />;
    case "office":
      return <PastelOffice3D {...rest} />;
    case "garden":
      return <CloudGarden3D {...rest} />;
    case "sunset":
      return <SunsetTerrace3D {...rest} />;
    case "mint":
      return <MintRoom3D {...rest} />;
    case "sky":
    default:
      return <RainbowSky3D {...rest} />;
  }
};
