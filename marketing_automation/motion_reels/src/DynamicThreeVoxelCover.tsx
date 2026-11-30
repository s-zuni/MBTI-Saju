import React from "react";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill } from "remotion";
import activeReel from "../data/active_voxel_reel.json";
import { C, H, W } from "./theme";
import { BackdropKey, BrightVoxelStage, PaletteKey } from "./three/BrightVoxelScenes";
import { ActiveVoxelReelT } from "./DynamicThreeVoxelReel";

const DATA = activeReel as ActiveVoxelReelT;
const INDIGO = "#281e54";
const EXTRUDE_DARK = "#362773";
const EXTRUDE_MID = "#4a3899";

const fitCoverFontSize = (line: string, maxPx: number, minPx: number) => {
  const cleanLen = Math.max(line.replace(/\s+/g, "").length, 4);
  const spaceCount = (line.match(/\s/g) || []).length;
  const effectiveUnits = cleanLen + spaceCount * 0.4;
  // Target max text width ~920px inside 1080px canvas
  const fitted = Math.floor(920 / effectiveUnits);
  return Math.max(minPx, Math.min(maxPx, fitted));
};

/** 3D Blocky Voxel-Extruded SVG Text Layer (bright indigo extrusion, zero black) */
const Voxel3DText: React.FC<{
  y: number;
  fontSize: number;
  text: string;
  faceColor: string;
  depth?: number;
}> = ({ y, fontSize, text, faceColor, depth = 11 }) => {
  const layers = Array.from({ length: depth }, (_, i) => depth - i);
  return (
    <g>
      {layers.map((d) => (
        <text
          key={d}
          x={540 + d * 1.15}
          y={y + d * 1.4}
          textAnchor="middle"
          fontFamily="Pretendard"
          fontWeight={900}
          fontSize={fontSize}
          fill={d > depth * 0.5 ? EXTRUDE_DARK : EXTRUDE_MID}
          stroke={EXTRUDE_DARK}
          strokeWidth={20}
          strokeLinejoin="miter"
          paintOrder="stroke"
        >
          {text}
        </text>
      ))}
      <text
        x={540}
        y={y}
        textAnchor="middle"
        fontFamily="Pretendard"
        fontWeight={900}
        fontSize={fontSize}
        fill={faceColor}
        stroke={INDIGO}
        strokeWidth={18}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {text}
      </text>
    </g>
  );
};

export const DynamicThreeVoxelCover: React.FC = () => {
  const backdrop: BackdropKey = DATA.coverBackdrop || DATA.scenes?.[0]?.backdrop || "cafe";
  const palette: PaletteKey = DATA.coverPalette || DATA.scenes?.[0]?.palette || "water";
  const partnerPalette =
    DATA.coverPartnerPalette === undefined ? DATA.scenes?.[0]?.partnerPalette ?? "fire" : DATA.coverPartnerPalette;
  const badge = DATA.coverBadge || `MBTI × 사주 · ${DATA.category || "오늘의 주제"}`;
  const rawLines = DATA.coverTitleLines?.length ? DATA.coverTitleLines : [DATA.title];
  const line1 = rawLines[0] || DATA.title;
  const line2 = rawLines[1] || "";

  const size1 = fitCoverFontSize(line1, 96, 54);
  const size2 = line2 ? fitCoverFontSize(line2, 108, 56) : 96;

  return (
    <AbsoluteFill style={{ background: "#e7f5ff", fontFamily: "Pretendard", overflow: "hidden" }}>
      <ThreeCanvas width={W} height={H} shadows>
        <BrightVoxelStage
          backdrop={backdrop}
          frame={24}
          dur={90}
          mood="curious"
          palette={palette}
          partnerPalette={partnerPalette}
          talk={false}
          wave={false}
          jump={false}
          coverMode
        />
      </ThreeCanvas>

      {/* Soft lavender-indigo upper scrim to pop the 3D voxel title cleanly (zero black) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: 820,
          background:
            "linear-gradient(180deg, rgba(40,30,84,0.44) 0%, rgba(40,30,84,0.24) 56%, rgba(40,30,84,0) 100%)",
        }}
      />

      {/* Blocky 3D Voxel Tag Badge inside IG 4:5 / 1:1 grid safe zone (Y=315) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 325,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 14,
        }}
      >
        <div
          style={{
            width: 18,
            height: 18,
            background: "#74c0fc",
            border: `3px solid ${INDIGO}`,
            boxShadow: `4px 4px 0 ${INDIGO}`,
          }}
        />
        <div
          style={{
            background: INDIGO,
            border: `5px solid ${C.yellow}`,
            padding: "10px 28px",
            fontSize: 34,
            fontWeight: 900,
            color: "#ffffff",
            letterSpacing: "0.04em",
            boxShadow: `7px 7px 0 ${EXTRUDE_DARK}`,
          }}
        >
          {badge}
        </div>
        <div
          style={{
            width: 18,
            height: 18,
            background: C.yellow,
            border: `3px solid ${INDIGO}`,
            boxShadow: `4px 4px 0 ${INDIGO}`,
          }}
        />
      </div>

      {/* 3D Voxel-Extruded Main Title inside IG 4:5 / 1:1 grid safe zone (Y=400..750) */}
      <div style={{ position: "absolute", left: 0, right: 0, top: line2 ? 405 : 465 }}>
        <svg width={1080} height={360} style={{ overflow: "visible" }}>
          <Voxel3DText y={118} fontSize={size1} text={line1} faceColor="#ffffff" depth={10} />
          {line2 && <Voxel3DText y={262} fontSize={size2} text={line2} faceColor={C.yellow} depth={13} />}
        </svg>
      </div>

      {/* Brand watermark */}
      <div
        style={{
          position: "absolute",
          right: 40,
          top: 70,
          fontSize: 34,
          fontWeight: 900,
          color: "#ffffff",
          textShadow: `0 3px 0 ${INDIGO}`,
        }}
      >
        MBTIJU
      </div>
    </AbsoluteFill>
  );
};
