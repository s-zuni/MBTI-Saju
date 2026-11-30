import React, { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { interpolate } from "remotion";
import { VOXEL_PALETTES, VoxelCharacter } from "./VoxelCharacter";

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

/** Scene 1 & 2: Midnight Neon Seoul Voxel Alley with Frozen Crystal Raindrops */
export const RainAlley3D: React.FC<{ frame: number; dur: number; tighter?: boolean }> = ({ frame, dur, tighter = false }) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = interpolate(p, [0, 1], tighter ? [8.4, 7.3] : [9.5, 8.3]);
  const camX = Math.sin(frame / 45) * 0.25;
  const drops = Array.from({ length: 34 }, (_, i) => ({
    x: ((i * 37) % 100) / 14 - 3.5,
    y: ((i * 53) % 100) / 16 + 0.4,
    z: ((i * 29) % 100) / 22 - 2.0,
    s: 0.09 + (i % 3) * 0.03,
  }));

  return (
    <>
      <color attach="background" args={["#120e24"]} />
      <fog attach="fog" args={["#120e24", 9, 22]} />
      <CamRig pos={[camX, 2.2, camZ]} lookAt={[0, 1.45, 0]} />

      <hemisphereLight args={["#748ffc", "#1e1633", 0.85]} />
      <directionalLight position={[4, 7, 5]} intensity={1.4} color="#ffd8a8" castShadow />
      <pointLight position={[-1.9, 4.1, 1.2]} intensity={4.0} distance={11} color="#ffd43b" />
      <pointLight position={[2.6, 3.0, -1.2]} intensity={3.0} distance={11} color="#4dabf7" />

      {/* Wet Voxel Street Tiles */}
      <mesh position={[0, -0.1, 0]} receiveShadow>
        <boxGeometry args={[14, 0.2, 16]} />
        <meshStandardMaterial color="#1f1b33" roughness={0.22} metalness={0.35} />
      </mesh>
      {Array.from({ length: 12 }).map((_, i) => (
        <mesh key={i} position={[-3.5 + (i % 4) * 2.3, 0.01, -3 + Math.floor(i / 4) * 2.6]} receiveShadow>
          <boxGeometry args={[2.1, 0.03, 2.3]} />
          <meshStandardMaterial color={i % 2 ? "#272240" : "#221d38"} roughness={0.25} metalness={0.3} />
        </mesh>
      ))}

      {/* Streetlamp (clearly visible in left frame) */}
      <group position={[-1.85, 0, -0.3]}>
        <mesh position={[0, 2.1, 0]} castShadow>
          <boxGeometry args={[0.18, 4.2, 0.18]} />
          <meshStandardMaterial color="#343a40" roughness={0.5} />
        </mesh>
        <mesh position={[0.45, 4.1, 0]} castShadow>
          <boxGeometry args={[1.0, 0.16, 0.22]} />
          <meshStandardMaterial color="#343a40" roughness={0.5} />
        </mesh>
        <mesh position={[0.75, 3.96, 0]}>
          <boxGeometry args={[0.46, 0.16, 0.26]} />
          <meshStandardMaterial color="#fff3bf" emissive="#ffd43b" emissiveIntensity={2.5} />
        </mesh>
      </group>

      {/* Background Neon Voxel Buildings */}
      {[
        { x: -3.1, h: 6.5, z: -4.8, col: "#25203d", win: "#ffd43b" },
        { x: 0.0, h: 7.4, z: -5.8, col: "#1e1a36", win: "#74c0fc" },
        { x: 3.0, h: 6.0, z: -4.5, col: "#292244", win: "#ff8787" },
      ].map((b, i) => (
        <group key={i} position={[b.x, b.h / 2, b.z]}>
          <mesh>
            <boxGeometry args={[2.6, b.h, 2.4]} />
            <meshStandardMaterial color={b.col} roughness={0.8} />
          </mesh>
          {[0.8, -0.4, -1.6].map((wy, wi) => (
            <mesh key={wi} position={[0, wy, 1.22]}>
              <boxGeometry args={[1.5, 0.48, 0.05]} />
              <meshStandardMaterial color={b.win} emissive={b.win} emissiveIntensity={1.6} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Frozen Floating Crystal Raindrops */}
      {drops.map((d, i) => {
        const floatY = Math.sin(frame / 22 + i) * 0.08 + (tighter ? p * 0.65 : 0);
        return (
          <mesh key={i} position={[d.x, d.y + floatY, d.z]} rotation={[frame * 0.015 + i, frame * 0.02, 0]}>
            <boxGeometry args={[d.s, d.s * 1.45, d.s]} />
            <meshStandardMaterial color="#a5f3fc" emissive="#38bdf8" emissiveIntensity={1.2} transparent opacity={0.85} roughness={0.1} />
          </mesh>
        );
      })}

      {/* Hero */}
      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.water} mood="puzzled" position={[0.2, 0, 0.3]} talk />
    </>
  );
};

/** Scene 3: Floating Golden Voxel Hourglass & Anti-Gravity Gold Particles */
export const HourglassMirror3D: React.FC<{ frame: number; dur: number }> = ({ frame, dur }) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = interpolate(p, [0, 1], [9.4, 8.2]);
  const hgY = 2.05 + Math.sin(frame / 18) * 0.14;
  const hgRot = frame * 0.025;

  return (
    <>
      <color attach="background" args={["#0b0d1f"]} />
      <fog attach="fog" args={["#0b0d1f", 9, 21]} />
      <CamRig pos={[Math.sin(frame / 50) * 0.25, 2.1, camZ]} lookAt={[0, 1.5, 0]} />

      <hemisphereLight args={["#91a7ff", "#1a152e", 0.8]} />
      <directionalLight position={[3, 7, 4]} intensity={1.2} color="#fff3bf" castShadow />
      <pointLight position={[1.15, hgY, 0.9]} intensity={4.5} distance={10} color="#ffd43b" />

      {/* Dark Mirror Floor */}
      <mesh position={[0, -0.1, 0]} receiveShadow>
        <boxGeometry args={[16, 0.2, 16]} />
        <meshStandardMaterial color="#121629" roughness={0.12} metalness={0.65} />
      </mesh>
      {/* Subtle Golden Ring on Floor */}
      <mesh position={[0, 0.02, 0.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.9, 2.12, 32]} />
        <meshStandardMaterial color="#ffd43b" emissive="#fab005" emissiveIntensity={1.2} />
      </mesh>

      {/* Floating Voxel Hourglass (positioned clearly to the right of hero) */}
      <group position={[1.15, hgY, 0.35]} rotation={[0.12, hgRot, 0.08]} scale={0.92}>
        <mesh position={[0, 0.56, 0]}>
          <boxGeometry args={[0.92, 0.14, 0.92]} />
          <meshStandardMaterial color="#f59f00" metalness={0.65} roughness={0.25} />
        </mesh>
        <mesh position={[0, -0.56, 0]}>
          <boxGeometry args={[0.92, 0.14, 0.92]} />
          <meshStandardMaterial color="#f59f00" metalness={0.65} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.26, 0]}>
          <boxGeometry args={[0.64, 0.44, 0.64]} />
          <meshStandardMaterial color="#ffe066" emissive="#fcc419" emissiveIntensity={0.9} transparent opacity={0.78} />
        </mesh>
        <mesh position={[0, -0.26, 0]}>
          <boxGeometry args={[0.64, 0.44, 0.64]} />
          <meshStandardMaterial color="#ffd43b" emissive="#f59f00" emissiveIntensity={1.1} transparent opacity={0.85} />
        </mesh>
        <mesh>
          <boxGeometry args={[0.24, 0.2, 0.24]} />
          <meshStandardMaterial color="#fff3bf" emissive="#ffd43b" emissiveIntensity={1.8} />
        </mesh>
      </group>

      {/* Rising Anti-Gravity Golden Sand Voxels */}
      {Array.from({ length: 32 }).map((_, i) => {
        const angle = i * 0.65 + frame * 0.03;
        const rad = 0.8 + (i % 5) * 0.42;
        const y = ((frame * 0.035 + i * 0.4) % 4.8) + 0.2;
        return (
          <mesh key={i} position={[Math.cos(angle) * rad, y, Math.sin(angle) * rad]}>
            <boxGeometry args={[0.09, 0.09, 0.09]} />
            <meshStandardMaterial color="#fff3bf" emissive="#ffd43b" emissiveIntensity={2.0} />
          </mesh>
        );
      })}

      {/* Hero on the left looking curiously at the golden hourglass */}
      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.water} mood="curious" position={[-0.95, 0, 0.1]} rotation={[0, 0.32, 0]} talk />
    </>
  );
};

/** Scene 4: Four-Season Pastel Voxel Hill (MBTI Blueprint x Saju Seasons) */
export const SeasonsHill3D: React.FC<{ frame: number; dur: number }> = ({ frame, dur }) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camX = interpolate(p, [0, 1], [-0.85, 0.85]);
  const bgColors = ["#ffd6e7", "#74c0fc", "#ffc078", "#2b3a67"];
  const bgIdx = Math.min(3, Math.floor(p * 4));
  const bg = bgColors[bgIdx];

  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 10, 24]} />
      <CamRig pos={[camX, 2.35, 9.4]} lookAt={[0, 1.45, 0]} />

      <hemisphereLight args={["#ffffff", "#69db7c", 0.95]} />
      <directionalLight position={[5, 8, 6]} intensity={1.45} color="#fff4e6" castShadow />

      {/* Terraced Pastel Voxel Hill */}
      <mesh position={[0, -0.5, 0]} receiveShadow>
        <boxGeometry args={[9, 1.0, 9]} />
        <meshStandardMaterial color={bgIdx === 3 ? "#dbe4ff" : bgIdx === 2 ? "#e8a87c" : "#69db7c"} roughness={0.75} />
      </mesh>
      <mesh position={[0, -1.2, 0]} receiveShadow>
        <boxGeometry args={[14, 1.0, 14]} />
        <meshStandardMaterial color="#8d6e63" roughness={0.85} />
      </mesh>

      {/* Voxel Trees on Left & Right */}
      {[-2.1, 2.1].map((tx, ti) => (
        <group key={ti} position={[tx, 0, -1.3]}>
          <mesh position={[0, 0.7, 0]} castShadow>
            <boxGeometry args={[0.42, 1.4, 0.42]} />
            <meshStandardMaterial color="#8d5524" roughness={0.85} />
          </mesh>
          <mesh position={[0, 1.85, 0]} castShadow>
            <boxGeometry args={[1.5, 1.25, 1.5]} />
            <meshStandardMaterial color={bgIdx === 0 ? "#faa2c1" : bgIdx === 1 ? "#51cf66" : bgIdx === 2 ? "#ff922b" : "#e7f5ff"} roughness={0.65} />
          </mesh>
        </group>
      ))}

      {/* Floating Voxel Sun / Moon Cube */}
      <mesh position={[0, 4.3, -4.5]} rotation={[0, frame * 0.02, 0]}>
        <boxGeometry args={[1.3, 1.3, 1.3]} />
        <meshStandardMaterial color={bgIdx === 3 ? "#e7f5ff" : "#ffe066"} emissive={bgIdx === 3 ? "#74c0fc" : "#ffd43b"} emissiveIntensity={1.6} />
      </mesh>

      {/* Seasonal Floating Voxel Petals / Leaves / Snow */}
      {Array.from({ length: 26 }).map((_, i) => {
        const sx = ((i * 41) % 100) / 14 - 3.5;
        const sy = 4.8 - ((frame * 0.04 + i * 0.35) % 4.6);
        const sz = ((i * 23) % 100) / 22 - 2.0;
        const col = bgIdx === 0 ? "#fcc2d7" : bgIdx === 1 ? "#ffe066" : bgIdx === 2 ? "#ff922b" : "#ffffff";
        return (
          <mesh key={i} position={[sx + Math.sin(frame / 18 + i) * 0.25, sy, sz]} rotation={[frame * 0.04 + i, frame * 0.03, 0]}>
            <boxGeometry args={[0.12, 0.12, 0.12]} />
            <meshStandardMaterial color={col} emissive={col} emissiveIntensity={0.4} />
          </mesh>
        );
      })}

      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.water} mood="happy" position={[0, 0, 0.3]} talk />
    </>
  );
};

/** Scene 5: Snowy Winter Voxel Sprout */
export const WinterSprout3D: React.FC<{ frame: number; dur: number }> = ({ frame, dur }) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = interpolate(p, [0, 1], [9.2, 8.0]);

  return (
    <>
      <color attach="background" args={["#18223c"]} />
      <fog attach="fog" args={["#18223c", 9, 21]} />
      <CamRig pos={[0, 2.05, camZ]} lookAt={[0, 1.35, 0]} />

      <hemisphereLight args={["#a5d8ff", "#1c2541", 0.9]} />
      <directionalLight position={[-3, 7, 5]} intensity={1.15} color="#d0ebff" castShadow />
      <pointLight position={[1.05, 0.75, 1.1]} intensity={3.2} distance={6} color="#69db7c" />

      {/* Snow Ground */}
      <mesh position={[0, -0.35, 0]} receiveShadow>
        <boxGeometry args={[14, 0.7, 14]} />
        <meshStandardMaterial color="#e7f5ff" roughness={0.8} />
      </mesh>

      {/* Snowy Pine Trees in Back */}
      {[-2.2, 2.3].map((tx, i) => (
        <group key={i} position={[tx, 0, -2.2]}>
          <mesh position={[0, 0.6, 0]}>
            <boxGeometry args={[0.4, 1.2, 0.4]} />
            <meshStandardMaterial color="#5c4033" />
          </mesh>
          <mesh position={[0, 1.6, 0]}>
            <boxGeometry args={[1.5, 1.1, 1.5]} />
            <meshStandardMaterial color="#d0ebff" />
          </mesh>
          <mesh position={[0, 2.4, 0]}>
            <boxGeometry args={[1.0, 0.9, 1.0]} />
            <meshStandardMaterial color="#e7f5ff" />
          </mesh>
        </group>
      ))}

      {/* Tiny Glowing Green Voxel Sprout */}
      <group position={[1.05, 0.05, 1.0]}>
        <mesh position={[0, 0.25, 0]} castShadow>
          <boxGeometry args={[0.12, 0.5, 0.12]} />
          <meshStandardMaterial color="#40c057" emissive="#2f9e44" emissiveIntensity={0.6} />
        </mesh>
        <mesh position={[-0.16, 0.5, 0]} rotation={[0, 0, 0.45]}>
          <boxGeometry args={[0.28, 0.12, 0.16]} />
          <meshStandardMaterial color="#8ce99a" emissive="#40c057" emissiveIntensity={0.7} />
        </mesh>
        <mesh position={[0.16, 0.5, 0]} rotation={[0, 0, -0.45]}>
          <boxGeometry args={[0.28, 0.12, 0.16]} />
          <meshStandardMaterial color="#8ce99a" emissive="#40c057" emissiveIntensity={0.7} />
        </mesh>
      </group>

      {/* Falling Snow Voxels */}
      {Array.from({ length: 30 }).map((_, i) => (
        <mesh
          key={i}
          position={[
            ((i * 37) % 100) / 14 - 3.5 + Math.sin(frame / 20 + i) * 0.2,
            5.0 - ((frame * 0.03 + i * 0.4) % 5.0),
            ((i * 19) % 100) / 20 - 2.2,
          ]}
        >
          <boxGeometry args={[0.09, 0.09, 0.09]} />
          <meshStandardMaterial color="#ffffff" emissive="#dbe4ff" emissiveIntensity={0.5} />
        </mesh>
      ))}

      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.water} mood="tired" scarfColor="#ff6b6b" position={[-0.45, 0, 0.2]} rotation={[0, 0.28, 0]} talk />
    </>
  );
};

/** Scene 6 & 7: Golden Sunrise Blooming Hill */
export const SunriseBloom3D: React.FC<{ frame: number; dur: number; tighter?: boolean }> = ({ frame, dur, tighter = false }) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const sunY = interpolate(p, [0, 1], tighter ? [3.7, 4.3] : [2.2, 4.0]);
  const camZ = interpolate(p, [0, 1], tighter ? [8.8, 7.8] : [9.5, 8.4]);
  const bloomScale = interpolate(p, [0, 0.55], [0.55, 1.15], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <>
      <color attach="background" args={["#ffdeeb"]} />
      <fog attach="fog" args={["#ffe8cc", 10, 24]} />
      <CamRig pos={[0, 2.2, camZ]} lookAt={[0, 1.5, 0]} />

      <hemisphereLight args={["#fff3bf", "#69db7c", 1.05]} />
      <directionalLight position={[0, 7, -4]} intensity={1.8} color="#ffd43b" castShadow />
      <directionalLight position={[3, 5, 5]} intensity={1.0} color="#ffffff" />

      {/* Warm Voxel Grass Hill */}
      <mesh position={[0, -0.4, 0]} receiveShadow>
        <boxGeometry args={[12, 0.8, 12]} />
        <meshStandardMaterial color="#51cf66" roughness={0.7} />
      </mesh>

      {/* Background Blossom Trees */}
      {[-2.3, 2.3].map((tx, i) => (
        <group key={i} position={[tx, 0, -2.0]}>
          <mesh position={[0, 0.7, 0]}>
            <boxGeometry args={[0.38, 1.4, 0.38]} />
            <meshStandardMaterial color="#8d5524" />
          </mesh>
          <mesh position={[0, 1.75, 0]}>
            <boxGeometry args={[1.4, 1.2, 1.4]} />
            <meshStandardMaterial color={i === 0 ? "#ffa8a8" : "#ffe066"} roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* Rising Golden Voxel Sun */}
      <mesh position={[0, sunY, -5.0]} rotation={[0, frame * 0.015, 0]}>
        <boxGeometry args={[1.9, 1.9, 1.9]} />
        <meshStandardMaterial color="#fff3bf" emissive="#ffd43b" emissiveIntensity={2.0} />
      </mesh>

      {/* Blooming Golden Voxel Flowers */}
      {[-1.55, -0.95, 1.0, 1.65].map((fx, i) => (
        <group key={i} position={[fx, 0, 0.85 - (i % 2) * 0.55]} scale={bloomScale}>
          <mesh position={[0, 0.35, 0]}>
            <boxGeometry args={[0.1, 0.7, 0.1]} />
            <meshStandardMaterial color="#37b24d" />
          </mesh>
          <mesh position={[0, 0.76, 0]} rotation={[0, frame * 0.03 + i, 0]}>
            <boxGeometry args={[0.38, 0.28, 0.38]} />
            <meshStandardMaterial color={i % 2 ? "#ffd43b" : "#ff8787"} emissive={i % 2 ? "#fab005" : "#fa5252"} emissiveIntensity={0.6} />
          </mesh>
        </group>
      ))}

      {/* Rising Golden Sparkles */}
      {Array.from({ length: 24 }).map((_, i) => (
        <mesh
          key={i}
          position={[
            ((i * 47) % 100) / 15 - 3.3,
            ((frame * 0.045 + i * 0.35) % 4.5) + 0.2,
            ((i * 29) % 100) / 22 - 2.0,
          ]}
        >
          <boxGeometry args={[0.1, 0.1, 0.1]} />
          <meshStandardMaterial color="#fff9db" emissive="#ffd43b" emissiveIntensity={2.2} />
        </mesh>
      ))}

      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.water} mood="joy" position={[0, 0, 0.2]} jump={!tighter} wave={tighter} talk />
    </>
  );
};

/** Scene 8 & 9: Sunny Sky with 2 Voxel Friends & Gliding Paper Airplane */
export const FriendsSky3D: React.FC<{ frame: number; dur: number }> = ({ frame, dur }) => {
  const p = Math.min(1, frame / Math.max(dur, 1));
  const camZ = interpolate(p, [0, 1], [10.4, 9.2]);
  const planeX = interpolate(p, [0, 1], [-3.2, 3.6]);
  const planeY = 3.2 + Math.sin(p * Math.PI) * 0.7;

  return (
    <>
      <color attach="background" args={["#a5d8ff"]} />
      <fog attach="fog" args={["#d0ebff", 12, 26]} />
      <CamRig pos={[0, 2.25, camZ]} lookAt={[0, 1.5, 0]} />

      <hemisphereLight args={["#ffffff", "#74c0fc", 1.05]} />
      <directionalLight position={[4, 8, 6]} intensity={1.4} color="#fff9db" castShadow />

      {/* Pastel Terrace Floor */}
      <mesh position={[0, -0.3, 0]} receiveShadow>
        <boxGeometry args={[12, 0.6, 10]} />
        <meshStandardMaterial color="#e7f5ff" roughness={0.65} />
      </mesh>

      {/* Fluffy Voxel Clouds */}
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

      {/* Gliding Golden Voxel Paper Airplane */}
      <group position={[planeX, planeY, 0.6]} rotation={[0.1, 0.3, -0.18]}>
        <mesh>
          <boxGeometry args={[0.75, 0.1, 0.45]} />
          <meshStandardMaterial color="#fff3bf" emissive="#ffd43b" emissiveIntensity={0.8} />
        </mesh>
      </group>

      {/* Hero + 2 Friends */}
      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.wood} mood="happy" position={[-1.75, 0, -0.2]} rotation={[0, 0.25, 0]} scale={0.9} phase={8} jump />
      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.water} mood="joy" position={[0, 0, 0.35]} wave talk />
      <VoxelCharacter frame={frame} palette={VOXEL_PALETTES.fire} mood="happy" position={[1.75, 0, -0.2]} rotation={[0, -0.25, 0]} scale={0.9} phase={16} jump />
    </>
  );
};
