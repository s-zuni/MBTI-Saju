import React from "react";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill } from "remotion";
import activeReel from "../data/active_voxel_reel.json";
import { C, H, W } from "./theme";
import { BackdropKey, BrightVoxelStage, PaletteKey } from "./three/BrightVoxelScenes";
import { ActiveVoxelReelT } from "./DynamicThreeVoxelReel";

const DATA = activeReel as ActiveVoxelReelT;
const INDIGO = "#281e54";

/** WhatIfCover와 같은 규칙: 글자 수가 많으면 비례 축소 */
const fit = (line: string, base: number, maxChars: number) => {
  const len = line.replace(/\s+/g, "").length;
  return len <= maxChars ? base : Math.round((base * maxChars) / len);
};

/** 인스타 프로필 그리드는 1080x1920을 4:5로 중앙 크롭(위아래 285px 잘림). 제목은 이 안쪽, WhatIfCover와 같은 위치. */
const COVER_TITLE_TOP = 330;

const Outlined: React.FC<{ text: string; size: number; color: string; y: number }> = ({ text, size, color, y }) => (
  <text
    x={540}
    y={y}
    textAnchor="middle"
    fontFamily="Pretendard"
    fontWeight={900}
    fontSize={size}
    fill={color}
    stroke={INDIGO}
    strokeWidth={18}
    strokeLinejoin="round"
    paintOrder="stroke"
  >
    {text}
  </text>
);

export const DynamicThreeVoxelCover: React.FC = () => {
  const backdrop: BackdropKey = DATA.coverBackdrop || DATA.scenes?.[0]?.backdrop || "cafe";
  const palette: PaletteKey = DATA.coverPalette || DATA.scenes?.[0]?.palette || "water";
  const partnerPalette =
    DATA.coverPartnerPalette === undefined ? DATA.scenes?.[0]?.partnerPalette ?? "fire" : DATA.coverPartnerPalette;
  // 2026-12-12: 새 썸네일(WhatIfCover)처럼 간결하게 - 카테고리 배지·3D 돌출 글자 제거, 제목 2줄 + 3D 장면만
  const rawLines = DATA.coverTitleLines?.length ? DATA.coverTitleLines : [DATA.title];
  const line1 = rawLines[0] || DATA.title;
  const line2 = rawLines[1] || "";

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

      <svg width={1080} height={340} style={{ position: "absolute", left: 0, top: line2 ? COVER_TITLE_TOP : COVER_TITLE_TOP + 70 }}>
        <Outlined text={line1} size={fit(line1, 104, 10)} color="#ffffff" y={110} />
        {line2 && <Outlined text={line2} size={fit(line2, 128, 9)} color={C.yellow} y={262} />}
      </svg>

      <div style={{ position: "absolute", right: 40, top: 1560, fontSize: 34, fontWeight: 900, color: "#ffffff", WebkitTextStroke: `8px ${INDIGO}`, paintOrder: "stroke fill" }}>
        MBTIJU
      </div>
    </AbsoluteFill>
  );
};
