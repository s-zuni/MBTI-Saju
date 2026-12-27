import React from "react";
import { Composition, Still } from "remotion";
import activeVoxelReel from "../data/active_voxel_reel.json";
import timeline from "../data/timeline.json";
import timelineDay5 from "../data/timeline_day5.json";
import timelineFireCutoff from "../data/timeline_fire_cutoff.json";
import { Day5TimingFlowReel } from "./Day5TimingFlowReel";
import { Day5ThreeVoxelCover } from "./Day5ThreeVoxelCover";
import { Day5ThreeVoxelReel } from "./Day5ThreeVoxelReel";
import { DynamicThreeVoxelCover } from "./DynamicThreeVoxelCover";
import { DynamicThreeVoxelReel } from "./DynamicThreeVoxelReel";
import { ensureFonts } from "./fonts";
import { FireCutoffFlowReel } from "./FireCutoffFlowReel";
import { FlowVoxelReel } from "./FlowVoxelReel";
import { Reel } from "./Reel";
import { WHATIF_FRAMES, WhatIfReel } from "./WhatIfReel";
import { MATE_FRAMES, MateQuizReel } from "./MateQuizReel";
import { MateAnimReel } from "./MateAnimReel";
import { MateSitcomReel, SITCOM_FRAMES } from "./MateSitcomReel";
import { CAROUSEL_H, CAROUSEL_W, VoxelCarouselSlide } from "./VoxelCarouselSlide";
import { FPS, H, W } from "./theme";

ensureFonts();

export const Root: React.FC = () => (
  <>
    <Composition
      id="byeonghwa-introvert"
      component={Reel}
      durationInFrames={Math.ceil(timeline.duration * FPS)}
      fps={FPS}
      width={W}
      height={H}
    />
    <Composition
      id="FlowVoxelReel"
      component={FlowVoxelReel}
      durationInFrames={Math.ceil(timeline.duration * FPS)}
      fps={FPS}
      width={W}
      height={H}
    />
    <Composition
      id="Day5TimingFlowReel"
      component={Day5TimingFlowReel}
      durationInFrames={Math.ceil(timelineDay5.duration * FPS)}
      fps={FPS}
      width={W}
      height={H}
    />
    <Composition
      id="FireCutoffFlowReel"
      component={FireCutoffFlowReel}
      durationInFrames={Math.ceil(timelineFireCutoff.duration * FPS)}
      fps={FPS}
      width={W}
      height={H}
    />
    <Composition
      id="Day5ThreeVoxelReel"
      component={Day5ThreeVoxelReel}
      durationInFrames={Math.ceil(timelineDay5.duration * FPS)}
      fps={FPS}
      width={W}
      height={H}
    />
    <Still
      id="Day5ThreeVoxelCover"
      component={Day5ThreeVoxelCover}
      width={W}
      height={H}
    />
    <Composition
      id="DynamicThreeVoxelReel"
      component={DynamicThreeVoxelReel}
      durationInFrames={Math.max(90, Math.ceil((activeVoxelReel.duration || 30) * FPS))}
      fps={FPS}
      width={W}
      height={H}
    />
    <Still
      id="DynamicThreeVoxelCover"
      component={DynamicThreeVoxelCover}
      width={W}
      height={H}
    />
    <Composition id="WhatIfReel" component={WhatIfReel} durationInFrames={WHATIF_FRAMES} fps={FPS} width={W} height={H} />
    <Still id="WhatIfCover" component={WhatIfReel} defaultProps={{ cover: true }} width={W} height={H} />
    <Composition id="MateQuizReel" component={MateQuizReel} durationInFrames={MATE_FRAMES} fps={FPS} width={W} height={H} />
    <Composition id="MateAnimReel" component={MateAnimReel} durationInFrames={MATE_FRAMES} fps={FPS} width={W} height={H} />
    <Composition id="MateSitcomReel" component={MateSitcomReel} durationInFrames={SITCOM_FRAMES} fps={FPS} width={W} height={H} />
    <Still id="MateSitcomCover" component={MateSitcomReel} defaultProps={{ cover: true }} width={W} height={H} />
    <Still id="MateAnimCover" component={MateAnimReel} defaultProps={{ cover: true }} width={W} height={H} />
    <Still id="MateQuizCover" component={MateQuizReel} defaultProps={{ cover: true }} width={W} height={H} />
    <Still id="VoxelCarouselSlide" component={VoxelCarouselSlide} defaultProps={{ slideIndex: 0 }} width={CAROUSEL_W} height={CAROUSEL_H} />
  </>
);
