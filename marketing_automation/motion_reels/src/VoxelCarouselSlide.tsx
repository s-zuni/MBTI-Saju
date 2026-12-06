/**
 * 인스타 캐러셀 슬라이드 (1080x1350, 4:5, 정지 이미지).
 * 입력: data/active_carousel.json (pipeline/carousel_runner.py가 덮어씀. 샘플은 data/sample_carousel.json).
 * 렌더: npx remotion still src/index.ts VoxelCarouselSlide out/carousel_<i>.jpg --props='{"slideIndex":<i>}' --image-format=jpeg --gl=angle
 * 프레임 0에서 결정적으로 그려진다 (포즈는 고정 프레임 POSE_FRAME 기준).
 */
import React from "react";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill } from "remotion";
import active from "../data/active_carousel.json";
import { BackdropKey, BrightVoxelStage, PaletteKey } from "./three/BrightVoxelScenes";
import { VoxelAction, VoxelEffect } from "./three/VoxelCharacter";

export const CAROUSEL_W = 1080;
export const CAROUSEL_H = 1350;

type SlideT = {
  kind: "cover" | "body" | "cta";
  headline: string;
  body?: string;
  chip?: string | null;
  palette: PaletteKey;
  partnerPalette?: PaletteKey | null;
  backdrop: BackdropKey;
  action?: VoxelAction;
  effect?: VoxelEffect;
};
type CarouselT = { id: string; brand?: string; slides: SlideT[] };

const DATA = active as unknown as CarouselT;
const INK = "#281e54";
/** 입장 블렌드(8f)·이펙트 팝(10f+8f)이 끝난 뒤의 보기 좋은 포즈 프레임 */
const POSE_FRAME = 24;
const SAFE_X = 84; // 바깥 60px 안전영역 + 여유

const stroke = (px: number) => ({ WebkitTextStroke: `${px}px ${INK}`, paintOrder: "stroke fill" as const });

/** 줄바꿈: \n 존중, 아니면 단어 단위(keep-all)로 자연스럽게 */
const Headline: React.FC<{ text: string; size: number; color?: string; accent?: string }> = ({ text, size, color = "#fff" }) => (
  <div
    style={{
      fontSize: size,
      lineHeight: 1.18,
      fontWeight: 900,
      color,
      textAlign: "center",
      wordBreak: "keep-all",
      textWrap: "balance",
      whiteSpace: "pre-line",
      letterSpacing: -1.5,
      ...stroke(Math.round(size * 0.2)),
    }}
  >
    {text}
  </div>
);

/** 한 줄 최대 11자 기준으로 폰트를 줄인다 (줄바꿈이 없으면 2줄로 나뉜다고 보고 절반 길이 기준) */
const fitSize = (text: string, base: number, min: number) => {
  const lines = text.split("\n").map((l) => l.replace(/\s/g, "").length);
  const longest = lines.length === 1 ? Math.ceil(lines[0] / 2) : Math.max(...lines);
  const maxChars = 11;
  return Math.max(min, longest <= maxChars ? base : Math.round((base * maxChars) / longest));
};

const Chip: React.FC<{ text: string; size?: number }> = ({ text, size = 40 }) => (
  <div
    style={{
      display: "inline-block",
      background: "#ffe066",
      color: INK,
      border: `5px solid ${INK}`,
      borderRadius: 999,
      padding: "4px 26px 8px",
      fontSize: size,
      fontWeight: 900,
      boxShadow: `0 6px 0 ${INK}`,
    }}
  >
    {text}
  </div>
);

export const VoxelCarouselSlide: React.FC<{ slideIndex?: number }> = ({ slideIndex = 0 }) => {
  const slides = DATA.slides;
  const i = Math.max(0, Math.min(slides.length - 1, slideIndex));
  const s = slides[i];
  const brand = DATA.brand || "MBTIJU";
  const isCover = s.kind === "cover";
  const isCta = s.kind === "cta";
  const solo = !s.partnerPalette;
  const joy = isCover || isCta || s.action === "cheer";

  // 캐릭터를 아래쪽으로 내려 텍스트 영역을 비운다 (표지는 중간 아래, 본문은 하단)
  const frameShift = isCover ? { dy: 0.95, zoom: 1.12 } : isCta ? { dy: 1.2, zoom: 1.32 } : { dy: 1.25, zoom: 1.3 };

  const bodyText = (s.body || "").trim();

  return (
    <AbsoluteFill style={{ background: "#dbe4ff", fontFamily: "Pretendard", overflow: "hidden" }}>
      <AbsoluteFill>
        <ThreeCanvas width={CAROUSEL_W} height={CAROUSEL_H} shadows>
          <BrightVoxelStage
            backdrop={s.backdrop}
            frame={POSE_FRAME}
            dur={90}
            mood={joy ? "joy" : "happy"}
            palette={s.palette}
            partnerPalette={solo ? null : s.partnerPalette}
            talk={false}
            speaking={false}
            action={s.action}
            effect={s.effect}
            coverMode
            variant={i}
            wave={isCta}
            frameShift={frameShift}
          />
        </ThreeCanvas>
      </AbsoluteFill>

      {/* 글자 가독성용 소프트 그라디언트 (박스 아님) */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: isCover ? 760 : 700, background: "linear-gradient(180deg, rgba(40,30,84,0.62) 0%, rgba(40,30,84,0.36) 55%, rgba(40,30,84,0) 100%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 300, background: "linear-gradient(0deg, rgba(40,30,84,0.5), rgba(40,30,84,0))" }} />

      {/* 상단: 브랜드 + 페이지 */}
      <div style={{ position: "absolute", left: SAFE_X, right: SAFE_X, top: 74, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontSize: 36, fontWeight: 900, color: "#fff", letterSpacing: 1, ...stroke(8) }}>{brand}</div>
        {!isCover && (
          <div style={{ fontSize: 34, fontWeight: 900, color: "#fff", ...stroke(8) }}>
            {i + 1}/{slides.length}
          </div>
        )}
      </div>

      {/* 헤드라인 영역 */}
      {isCover ? (
        <div style={{ position: "absolute", left: SAFE_X, right: SAFE_X, top: 190, display: "flex", flexDirection: "column", alignItems: "center", gap: 28 }}>
          <Headline text={s.headline} size={fitSize(s.headline, 124, 84)} color="#fff" />
          {s.chip && <Chip text={s.chip} size={46} />}
        </div>
      ) : (
        <div style={{ position: "absolute", left: SAFE_X, right: SAFE_X, top: 170, display: "flex", flexDirection: "column", alignItems: "center", gap: 26 }}>
          {s.chip && <Chip text={s.chip} size={34} />}
          <Headline text={s.headline} size={fitSize(s.headline, 92, 68)} color="#ffe066" />
          {bodyText && (
            <div
              style={{
                fontSize: 44,
                lineHeight: 1.42,
                fontWeight: 800,
                color: "#fff",
                textAlign: "center",
                wordBreak: "keep-all",
                textWrap: "balance",
                maxWidth: 880,
                ...stroke(10),
              }}
            >
              {bodyText}
            </div>
          )}
        </div>
      )}

      {/* 하단 안내 (하단 120px 안전영역 위) */}
      {isCover && (
        <div style={{ position: "absolute", right: SAFE_X, bottom: 150, fontSize: 40, fontWeight: 900, color: "#fff", ...stroke(9) }}>넘겨보기 →</div>
      )}
      {isCta && (
        <div style={{ position: "absolute", left: SAFE_X, right: SAFE_X, bottom: 150, textAlign: "center", fontSize: 50, fontWeight: 900, color: "#ffe066", ...stroke(11) }}>
          저장하고 친구한테 보내기
        </div>
      )}
      {s.kind === "body" && (
        <div style={{ position: "absolute", right: SAFE_X, bottom: 150, fontSize: 34, fontWeight: 900, color: "#fff", opacity: 0.9, ...stroke(8) }}>→</div>
      )}
    </AbsoluteFill>
  );
};
