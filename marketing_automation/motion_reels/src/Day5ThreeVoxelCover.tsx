import React, { useEffect } from "react";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { AbsoluteFill } from "remotion";
import { VOXEL_PALETTES, VoxelCharacter } from "./three/VoxelCharacter";
import { C, H, W } from "./theme";

const CoverCam: React.FC = () => {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(0, 2.35, 9.6);
    if ("fov" in camera) {
      (camera as any).fov = 38;
      (camera as any).updateProjectionMatrix();
    }
    camera.lookAt(0, 1.85, 0);
  }, [camera]);
  return null;
};

/** 3D Voxel Diorama tailored specifically for the 9:16 + 1:1 IG Grid Cover */
const CoverDiorama3D: React.FC = () => {
  const frame = 24; // expressive eyes open, slight curious tilt
  const sparkles = [
    [-2.4, 3.8, -0.8, "#ffe066", 0.16],
    [2.3, 4.1, -0.5, "#74c0fc", 0.15],
    [-2.1, 1.3, 0.8, "#74c0fc", 0.13],
    [2.4, 1.4, 0.7, "#ffe066", 0.14],
    [-1.4, 4.5, -1.2, "#ffd43b", 0.12],
    [1.6, 3.2, 0.5, "#fff3bf", 0.12],
    [0.2, 3.6, -1.0, "#a5d8ff", 0.14],
    [-2.8, 2.6, -1.4, "#ff8787", 0.13],
    [2.7, 2.7, -1.2, "#ffe066", 0.13],
    [-0.5, 0.6, 1.5, "#fff3bf", 0.11],
    [0.8, 0.9, 1.4, "#74c0fc", 0.11],
    [1.9, 0.5, 1.2, "#ffe066", 0.12],
  ] as const;

  return (
    <>
      <color attach="background" args={["#0e0b22"]} />
      <fog attach="fog" args={["#0e0b22", 10, 24]} />
      <CoverCam />

      <hemisphereLight args={["#91a7ff", "#1a1533", 0.9]} />
      <directionalLight position={[3, 7, 5]} intensity={1.35} color="#fff3bf" castShadow />
      <pointLight position={[1.2, 2.1, 1.2]} intensity={5.0} distance={11} color="#ffd43b" />
      <pointLight position={[-2.2, 2.4, 1.0]} intensity={3.2} distance={10} color="#4dabf7" />

      {/* Glossy Dark Voxel Floor */}
      <mesh position={[0, -0.1, 0]} receiveShadow>
        <boxGeometry args={[18, 0.2, 18]} />
        <meshStandardMaterial color="#13162b" roughness={0.18} metalness={0.55} />
      </mesh>
      {/* Glowing Golden Floor Ring */}
      <mesh position={[0, 0.02, 0.25]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.0, 2.24, 36]} />
        <meshStandardMaterial color="#ffd43b" emissive="#fab005" emissiveIntensity={1.4} />
      </mesh>

      {/* Subtle Neon Voxel Pillars in Back */}
      {[
        { x: -3.2, h: 6.2, z: -5.2, col: "#1d1838", win: "#74c0fc" },
        { x: 0.0, h: 7.0, z: -6.2, col: "#181430", win: "#ffd43b" },
        { x: 3.2, h: 6.0, z: -5.0, col: "#211a3d", win: "#ff8787" },
      ].map((b, i) => (
        <group key={i} position={[b.x, b.h / 2, b.z]}>
          <mesh>
            <boxGeometry args={[2.4, b.h, 2.2]} />
            <meshStandardMaterial color={b.col} roughness={0.8} />
          </mesh>
          {[0.4, -0.8, -1.9].map((wy, wi) => (
            <mesh key={wi} position={[0, wy, 1.12]}>
              <boxGeometry args={[1.3, 0.4, 0.05]} />
              <meshStandardMaterial color={b.win} emissive={b.win} emissiveIntensity={1.2} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Floating Glowing 3D Voxel Hourglass (Right) */}
      <group position={[1.15, 1.75, 0.45]} rotation={[0.14, 0.58, 0.08]} scale={0.96}>
        <mesh position={[0, 0.58, 0]}>
          <boxGeometry args={[0.96, 0.15, 0.96]} />
          <meshStandardMaterial color="#f59f00" metalness={0.65} roughness={0.25} />
        </mesh>
        <mesh position={[0, -0.58, 0]}>
          <boxGeometry args={[0.96, 0.15, 0.96]} />
          <meshStandardMaterial color="#f59f00" metalness={0.65} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.27, 0]}>
          <boxGeometry args={[0.68, 0.46, 0.68]} />
          <meshStandardMaterial color="#ffe066" emissive="#fcc419" emissiveIntensity={1.0} transparent opacity={0.82} />
        </mesh>
        <mesh position={[0, -0.27, 0]}>
          <boxGeometry args={[0.68, 0.46, 0.68]} />
          <meshStandardMaterial color="#ffd43b" emissive="#f59f00" emissiveIntensity={1.2} transparent opacity={0.88} />
        </mesh>
        <mesh>
          <boxGeometry args={[0.26, 0.22, 0.26]} />
          <meshStandardMaterial color="#fff3bf" emissive="#ffd43b" emissiveIntensity={2.1} />
        </mesh>
      </group>

      {/* Floating Voxel Cubes */}
      {sparkles.map(([x, y, z, col, s], i) => (
        <mesh key={i} position={[x, y, z]} rotation={[0.45 + i * 0.3, 0.6 + i * 0.25, 0.2]}>
          <boxGeometry args={[s, s, s]} />
          <meshStandardMaterial color={col} emissive={col} emissiveIntensity={1.4} roughness={0.2} />
        </mesh>
      ))}

      {/* Hero Voxel Character (Left, looking toward hourglass) */}
      <VoxelCharacter
        frame={frame}
        palette={VOXEL_PALETTES.water}
        mood="curious"
        position={[-0.95, 0, 0.2]}
        rotation={[0, 0.3, 0]}
        scale={1.02}
      />
    </>
  );
};

/** 3D Blocky Voxel-Extruded SVG Text Layer */
const Voxel3DText: React.FC<{
  y: number;
  fontSize: number;
  parts: Array<[string, string]>;
  depth?: number;
}> = ({ y, fontSize, parts, depth = 12 }) => {
  const layers = Array.from({ length: depth }, (_, i) => depth - i);
  return (
    <g>
      {/* 3D Extruded Voxel Block Depth Layers */}
      {layers.map((d) => (
        <text
          key={d}
          x={540 + d * 1.1}
          y={y + d * 1.45}
          textAnchor="middle"
          fontFamily="Pretendard"
          fontWeight={900}
          fontSize={fontSize}
          fill={d > depth * 0.5 ? "#120826" : "#2b195e"}
          stroke="#120826"
          strokeWidth={22}
          strokeLinejoin="miter"
          paintOrder="stroke"
        >
          {parts.map(([txt], idx) => (
            <tspan key={idx}>{txt}</tspan>
          ))}
        </text>
      ))}
      {/* Crisp Front Face */}
      <text
        x={540}
        y={y}
        textAnchor="middle"
        fontFamily="Pretendard"
        fontWeight={900}
        fontSize={fontSize}
        stroke="#160c2e"
        strokeWidth={20}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {parts.map(([txt, col], idx) => (
          <tspan key={idx} fill={col}>
            {txt}
          </tspan>
        ))}
      </text>
    </g>
  );
};

export const Day5ThreeVoxelCover: React.FC = () => {
  return (
    <AbsoluteFill style={{ background: "#0e0b22", fontFamily: "Pretendard", overflow: "hidden" }}>
      <ThreeCanvas width={W} height={H} shadows>
        <CoverDiorama3D />
      </ThreeCanvas>

      {/* Subtle top & bottom gradient scrims for crisp readability */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: 820,
          background: "linear-gradient(180deg, rgba(10,6,22,0.72) 0%, rgba(10,6,22,0.42) 55%, rgba(10,6,22,0) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 360,
          background: "linear-gradient(0deg, rgba(10,6,22,0.55) 0%, rgba(10,6,22,0) 100%)",
        }}
      />

      {/* Blocky 3D Voxel Tag Badge (inside IG 4:5 grid safe zone) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 335,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 14,
        }}
      >
        <div style={{ width: 18, height: 18, background: "#74c0fc", border: "3px solid #160c2e", boxShadow: "4px 4px 0 #160c2e" }} />
        <div
          style={{
            background: "#26164f",
            border: "5px solid #ffd43b",
            padding: "10px 30px",
            fontSize: 36,
            fontWeight: 900,
            color: "#fff",
            letterSpacing: "0.06em",
            boxShadow: "7px 7px 0 #120826",
          }}
        >
          MBTI × 사주
        </div>
        <div style={{ width: 18, height: 18, background: "#ffd43b", border: "3px solid #160c2e", boxShadow: "4px 4px 0 #160c2e" }} />
      </div>

      {/* 3D Voxel-Extruded Main Title: 사주와 MBTI의 진실 */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 410 }}>
        <svg width={1080} height={360}>
          <Voxel3DText
            y={130}
            fontSize={104}
            depth={11}
            parts={[
              ["사주와 ", "#ffffff"],
              ["MBTI", "#74c0fc"],
              ["의", "#ffffff"],
            ]}
          />
          <Voxel3DText y={290} fontSize={148} depth={14} parts={[["진실", C.yellow]]} />
        </svg>
      </div>

      {/* Brand badge matching the video */}
      <div
        style={{
          position: "absolute",
          right: 40,
          top: 70,
          fontSize: 34,
          fontWeight: 900,
          color: "rgba(255,255,255,0.78)",
          textShadow: "0 3px 0 rgba(0,0,0,0.45)",
        }}
      >
        MBTIJU
      </div>
    </AbsoluteFill>
  );
};
