# Remotion 자막·전환 참고 (remotion-dev/skills 에서 선별, 2026-12-02 기준)

출처: https://github.com/remotion-dev/skills (`remotion-captions`, `remotion-markup/multi-scene-video`, `effects`).
원본은 Remotion **4.0.548** 기준이고 이 저장소 `motion_reels`는 **4.0.290** 입니다. 아래 API는 4.0.290에 없을 수 있으므로
**버전 업그레이드 + 렌더 회귀 확인 전에는 코드에 넣지 마세요.** (업그레이드는 아직 하지 않음)

## 1. 자막 데이터 표준
- 모든 자막은 JSON `Caption` (`@remotion/captions`)으로 다룬다.
  `{ text, startMs, endMs, timestampMs, confidence, pageBreakAfter? }`
- 현재 파이프라인은 TTS `word_timings` → ASS 하드번인(Python)이라, 같은 구조로 변환하면 Remotion 쪽과 공유 가능.
  Remotion 씬(`DynamicThreeVoxelReel.tsx`의 `Subtitles`)이 별도 구현이면 `word_timings`를 `Caption[]`로 매핑하는 어댑터를 추천.
- 전사: `@remotion/whisper-webgpu` (GPU 필요). 이미 TTS 타이밍이 있으므로 **전사는 불필요**, 외부 영상 자막이 필요할 때만 사용.
- 표시: `remotion elements use .../captions/basic-captions` (원본 문서는 이 방식 권장). 한국어/한자 폰트는 직접 확인해야 함.

## 2. 씬 구조
- 씬이 길이 변화에 따라 붙어 있어야 하면 `TransitionSeries`, 독립 시작 시점이면 `Track` + 명시적 `from`/`durationInFrames`.
- `TransitionSeries` 전체 길이 = 씬 합계 - 전환 겹침 합계. 현재 Python 파이프라인의 `TRANSITION_DUR=0.24`와 같은 규칙이므로
  Remotion 쪽 전환도 0.24초(약 7프레임@30fps)로 맞추면 일관됨.

## 3. 이펙트 (선택, 4.0.548+)
- `@remotion/effects`: `glow`, `vignette`, `lightLeak`, `zoomBlur`, `chromaticAberration` 등. WebGL2 필요 →
  렌더 시 `Config.setChromiumOpenGlRenderer('angle')`.
- three.js 복셀 씬과 같이 쓰면 렌더 시간이 늘 수 있으니 훅 씬(1~2씬)에만 쓰는 것을 권장.

## 4. 적용 순서 제안
1. 별도 브랜치에서 `remotion`/`@remotion/*`를 4.0.548로 올리고 기존 `Day5ThreeVoxelReel` 등 렌더 결과 비교.
2. 문제 없으면 `word_timings → Caption[]` 어댑터 추가.
3. 훅 씬에만 이펙트 1~2개 시범 적용 후 시청 지속률 비교.
