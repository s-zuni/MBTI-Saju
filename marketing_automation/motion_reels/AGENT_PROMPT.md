# [작업 지시] Google Flow 영상 + 모션그래픽 오버레이 릴스 자동화

## 0. 배경
- 저장소: `MBTI-Saju/marketing_automation/` (Python 릴스 파이프라인 + 텔레그램 봇)
- 2026-11-29에 Remotion으로 만든 2D 픽셀 모션 릴스 1편을 게시했다(variant `motion_pixel_v1`).
  - 인스타: https://www.instagram.com/reel/DgT_qFwgfpS/
  - 유튜브: https://www.youtube.com/shorts/MXRJ8ZulpuQ
- 이 릴스는 한 심리 계정의 MBTI 릴스를 참고했다. 참고 릴스는 블록형 3D 캐릭터 애니메이션 위에 상단 키워드, 하단 자막, 이름표를 얹은 구조다. 이번 2D 버전은 장면 소품 연출은 좋지만 **3D 캐릭터 애니메이션 품질에서 밀린다**.
- **이번 목표**: 장면 영상 본체는 **Google Flow(Veo)** 로 블록형 3D 애니메이션을 생성하고, 글자와 그래픽 요소는 기존 Remotion 레이어가 얹는다. 이 조합을 자동화한다.

### 기존 자산
- `motion_reels/` (Remotion 4.0.290, 1080x1920, 30fps)
  - `scripts/make_voice.py`: Edge TTS 음성(`ko-KR-SunHiNeural`, `+12%`) + 단어 타이밍 → `public/audio/voice.wav`, `data/timeline.json`. edge-tts가 빠뜨리는 문장부호를 원문에서 다시 붙인다(자막 절 분할용).
  - `scripts/make_sfx.py`: 합성 효과음과 BGM. 외부 음원은 쓰지 않는다.
  - `src/Pixel.tsx`: 캐릭터 `Char`, `Nameplate`, `Bubble`, `Chip`, `Battery`, `Keyword` 등
  - `src/Reel.tsx`: 장면 배치, 카메라 펀치/밀기/중간 컷, 상단 제목, 하단 자막(절 단위, 읽힌 단어 강조), 효과음
  - `src/Backgrounds.tsx`: 2D 배경
  - 한계: `Reel.tsx`의 `Stage`가 병화 편 장면 id별로 하드코딩되어 있다.
- `pipeline/flow_automation.py`: Playwright 기반 Flow 자동화(이미 있음). 지원 방식은 `FLOW_CDP_URL`, `FLOW_USER_DATA_DIR`, `FLOW_STORAGE_STATE_*`, `FLOW_HEADLESS`, `FLOW_MODEL`, `FLOW_NEW_PROJECT_PER_REEL`, `FLOW_REUSE_EXISTING`. 함수는 `generate_with_google_flow_browser`, `acquire_scene_video(s)_batch`, `_trigger_flow_download`, `--login`.
- 2026-11-18에 실제로 확인한 Flow UI 사실. 사용자의 Claude 메모리에 기록된 내용이며, **UI가 바뀌었을 수 있으니 작업 전에 다시 확인할 것**.
  - 프로젝트 URL 형식: `https://flow.google.com/project/<id>`. 기존 'mbtiju' 프로젝트는 여우+수달 캐릭터용이므로 **새 프로젝트를 쓴다**.
  - 설정 칩: 버튼 "설정 트리거". 팝업 안 role=radio로 `동영상` 탭, `9:16`, `x1`. `input[type=range]` "길이"는 첫 클립 최대 15초, 1초 단위.
  - 크레딧: Flow Pro 기준 약 3크레딧/초. 첫 클립 생성에 약 1.5분 걸린다.
  - 생성 카드 썸네일 alt: "생성된 동영상 썸네일". 클릭하면 `/edit/<id>`로 이동한다.
  - 다운로드: 버튼 "미디어 다운로드" → "720p 원본 크기". 결과는 mp4, 720x1280, 오디오 포함.
  - 슬라이더에 포커스를 주지 않고 방향키를 누르면 다른 클립으로 이동해 버린다. 반드시 슬라이더를 먼저 포커스한다.
  - 메모리에는 `pipeline/flow_extend.py`가 언급되어 있지만 **현재 저장소에 이 파일이 없다**. 연장(extend) 기능이 필요하면 새로 구현해야 한다.

## 1. 목표 흐름
주제를 넣으면 다음이 이어진다.

대본 JSON(장면별 나레이션 + Flow 프롬프트) → TTS/타이밍 → **장면별 Flow 클립 생성·다운로드** → Remotion 합성(Flow 클립 배경 + 키워드/자막/이름표/CTA 오버레이) → 품질 검사 → 텔레그램 미리보기 → 사람 승인 → 인스타 + 유튜브 게시

## 2. 먼저 읽을 것
1. `marketing_automation/CLAUDE.md`
2. `.claude/skills/reels-composer/SKILL.md` (§2 한자 금지, §4 하이브리드 영상, §7 CTA)
3. `.claude/skills/google-flow-video/SKILL.md`
4. `pipeline/flow_automation.py` 전체
5. `motion_reels/src/*.tsx`, `motion_reels/scripts/*.py`
6. `main.py`의 게시 단계: `media_host.upload_public` → `publish_reel_to_instagram`, `upload_shorts_to_youtube` + `adapt_caption_for_youtube`, `insights.record_post`

## 3. 구현 요구사항

### 3.1 0단계: UI 재검증과 스타일 실험 (구현 전에 먼저, 결과 보고)
- Flow UI를 직접 열어 위 셀렉터가 아직 유효한지 확인하고, 바뀐 점을 기록한다.
- 아래 두 기능의 존재 여부와 셀렉터를 확인한다. **확인되지 않은 셀렉터를 추측으로 쓰지 말 것.**
  - 참조 이미지(재료/ingredients) 업로드 → 캐릭터 일관성 유지에 사용
  - 첫 프레임 이미지로 시작하는 생성(image-to-video)
- 스타일 실험은 **최대 3클립, 클립당 5초 이하**(약 45크레딧 이내)로 한다. 다음 두 방식을 비교해 캐릭터 일관성과 화질을 보고한다.
  - A: 텍스트 프롬프트만 사용
  - B: 주인공 기준 이미지를 참조로 사용
- 주인공 기준 이미지는 `motion_reels`의 `Char` 컴포넌트를 `remotion still`로 투명 배경 PNG로 뽑아 쓰거나, Flow 이미지 모드로 1장 생성해서 고정한다.

### 3.2 대본 스키마 (Flow 프롬프트 포함)
```json
{
  "id": "gyesu_extrovert",
  "series": "flow_voxel",
  "title_lines": [["의외로 ", "#fff"], ["외향적인", "#ffd23f"], ["\n일간?", "#fff"]],
  "hero": {"gan": "계수", "tag": "계수 일간", "label": "이슬비", "ref_image": "assets/flow_refs/gyesu.png"},
  "voice": "ko-KR-SunHiNeural", "rate": "+12%",
  "scenes": [
    {
      "text": "모임에서 제일 조용한 그 친구, 사실 제일 외향적일 수도 있어요.",
      "keyword": "",
      "nameplate": null,
      "flow_prompt": "A blue-haired cubic voxel character in a light blue hoodie sits quietly at a cozy cafe table with string lights while three friends laugh loudly, slow camera push-in",
      "fallback_preset": "group_talk"
    }
  ]
}
```
- 모든 `flow_prompt` 끝에 코드에서 고정 스타일 문구를 붙인다. 예: `blocky voxel 3D animation, cubic characters with square heads, soft warm lighting, toy-like, vertical 9:16 composition, subject centered in the middle third, no text, no letters, no subtitles, no logos`
  - **"no text" 필수**: Veo가 만드는 한글은 깨진다. 글자는 전부 Remotion이 그린다.
  - **특정 게임이나 브랜드 이름(예: Minecraft)을 프롬프트에 쓰지 말 것.** 상표 리스크가 있다. "voxel", "blocky"로 표현한다.
  - 참고 릴스 계정의 캐릭터(초록 프랑켄 호스트 등)나 연출을 복제하지 말 것.
- 주인공 외형은 일간 오행으로 고정한다(목=초록, 화=주황/노랑, 토=갈색, 금=흰색/회색, 수=파랑). 같은 릴스 안의 모든 장면에 같은 외형 묘사 문구를 넣는다.
- 대본 생성기 `pipeline/flow_voxel_script_gen.py`를 만든다.
  - 기존 `script_gen.generate_json`(Gemini 우선, gpt-4o-mini 폴백)을 재사용한다.
  - 장면 8~12개, 전체 38~48초, 구조는 "반전 훅 → 오해 장면 → 사주 해석 → 행동 팁 → 공유 → CTA"
  - 생성 후 `text_utils.sanitize_narration()`과 `sanitize_title()`을 적용한다. 나레이션에 한자는 금지다.
  - 근거 없는 수치나 단정은 쓰지 않는다.

### 3.3 Flow 클립 생성기
- `pipeline/flow_automation.py`를 확장하거나 `pipeline/flow_scene_batch.py`를 만든다. 기존 로그인과 세션 로직은 재사용한다.
- 장면마다 TTS로 측정한 장면 길이에 0.5초를 더하고 올림해서 클립 길이로 쓴다(최소값은 0단계에서 확인).
- 설정: 동영상, 9:16, x1. 생성 후 "720p 원본 크기"로 다운로드해 `motion_reels/public/flow/<reel_id>/scene_NN.mp4`에 저장한다.
- 프롬프트 해시 태그 파일로 재사용 여부를 판단한다. 기존 `_write_source_tag` / `_source_matches` 방식을 그대로 쓴다.
- **크레딧 가드**:
  - 환경변수 `FLOW_MAX_CREDITS_PER_REEL`(기본 180, 약 60초 분량)를 넘기면 생성을 중단한다.
  - 장면마다 예상 크레딧과 누적 사용량을 로그로 남긴다.
  - 재시도는 장면당 1회까지만 한다.
- **폴백**: 생성 실패, 시간 초과(장면당 4분), 크레딧 초과 시 그 장면은 기존 Remotion 2D 장면(`fallback_preset`)으로 렌더한다. 릴스 전체를 실패시키지 않는다.
- 실행 위치: Flow는 로그인된 Chrome 세션이 필요하므로 **로컬 PC 전용**이다. Railway에서는 `is_flow_enabled()`가 false가 되어 전부 폴백되어야 한다.

### 3.4 Remotion 합성 레이어
- 하드코딩된 `Stage`를 걷어내고, 대본 JSON을 `--props`로 받아 아래 레이어를 그리는 컴포지션 `FlowVoxelReel`을 만든다.
  1. 배경: 장면별 Flow 클립. `OffthreadVideo`로 넣고 `objectFit: cover`로 720x1280을 1080x1920으로 키운다. Flow 클립 소리는 끄거나 0.08 이하로 줄인다(TTS 우선). 클립이 없는 장면은 2D 폴백 장면.
  2. 카메라: 기존 펀치 줌, 서서히 밀기, 쉼표 경계 중간 컷(1.28배 확대). 업스케일 화질 저하를 고려해 확대 상한은 1.3배.
  3. 오버레이: 상단 제목(훅 장면), 키워드 팝(y 300~560), 이름표, 하단 자막(y≥1500, 외곽선 텍스트), 워터마크 `MBTIJU`, 하단 "사주는 재미로 봐주세요"
  4. 마지막 CTA 카드: 기존 `gan_roulette`(10개 일간 룰렛 → 주인공 일간에 멈춤 → "프로필 링크에서 무료 확인")를 그대로 쓴다. Flow 클립 위에 반투명 보라 그라디언트를 깔아 가독성을 확보한다.
  5. 효과음과 BGM은 기존 합성 음원을 쓴다.
- Flow 영상 위에서도 글자가 읽히도록 자막과 키워드 뒤에 위아래 그라디언트 스크림(검정 0→45%)을 깐다. **둥근 카드형 박스는 금지**다. 이미 거부된 디자인이다.

### 3.5 품질 검사 (하나라도 실패하면 게시 단계 진입 금지)
- 영상 길이와 음성 길이 차이 0.5초 이하, `blackdetect` 0.1초 이상 구간 없음
- 최대 볼륨 -1dB 이하, 평균 볼륨 -22~-14dB
- 장면별 대표 프레임 콘택트 시트(5x2)를 만들어 텔레그램 미리보기에 첨부한다.
- Flow 클립에 글자가 생겼는지 검사한다. 각 클립 중간 프레임을 OCR(이미 쓰는 라이브러리가 있으면 그것)로 확인하고, 글자가 검출되면 경고를 띄우고 해당 장면만 재생성 후보로 표시한다.
- 품질 리포트를 JSON으로 저장한다. 사용 크레딧, 폴백된 장면 수, 장면별 생성 시간을 포함한다.

### 3.6 텔레그램 봇 연결
- 기획안 버튼에 "Flow 3D 릴스" 형식을 추가한다. 기존 실사 릴스와 2D 모션 형식의 기본값은 바꾸지 않는다. `visual_gen.REALISM_SUFFIX`도 건드리지 않는다.
- 렌더가 끝나면 영상, 콘택트 시트, 캡션 초안, 사용 크레딧을 미리보기로 보낸다. 버튼은 [인스타+유튜브 게시] / [인스타만] / [장면 N 재생성] / [취소].
- **승인 버튼을 누르기 전에는 절대 게시하지 않는다.**
- 게시는 `main.py`와 같은 함수를 쓴다. `record_post(..., series="flow_voxel", variant="flow_voxel_v1")`로 기록해 2D 모션(`motion_pixel_v1`)과 실사 릴스와 성과를 비교한다.
- 캡션은 reels-composer §7 규칙을 지킨다.
  - 인스타 캡션과 나레이션에 URL과 가격은 쓰지 않고 "프로필 링크"로만 안내한다.
  - 댓글 약속 문구는 쓰지 않는다.
  - 해시태그는 3개로 한다.

## 4. 하지 말 것
- 개발과 테스트 중에 실제 인스타나 유튜브에 게시하지 말 것. `--dry-run`을 만들어 게시 직전에 멈춘다.
- 0단계 실험 예산(약 45크레딧)과 이후 1편당 `FLOW_MAX_CREDITS_PER_REEL`을 넘겨서 생성하지 말 것.
- 사용자 구글 계정의 비밀번호 입력이나 결제, 요금제 변경을 시도하지 말 것. 로그인이 풀리면 `python -m pipeline.flow_automation --login`을 사용자에게 요청한다.
- Flow의 기존 'mbtiju' 프로젝트(여우+수달) 클립을 지우거나 수정하지 말 것.
- 기존 실사 파이프라인(`visual_gen.py`, `composer.py`)의 기본 동작을 바꾸지 말 것. 크롤링을 다시 넣지 말 것.
- 외부 음원이나 스톡 이미지를 쓰지 말 것.

## 5. 완료 조건 (보고에 증거 포함)
1. 0단계 리포트: 재검증한 셀렉터 목록, 참조 이미지 기능의 지원 여부, A/B 스타일 실험 클립 3개와 일관성 평가, 사용 크레딧
2. 병화 편("의외로 내향적인 일간?", 기존 `motion_reels/data/script.json` 대사 재사용)을 Flow 버전으로 만든 mp4, 품질 리포트 JSON, 기존 2D 버전과 같은 시점 프레임 비교 시트
3. 새 주제 1편(예: 계수 "의외로 외향적인")을 대본 생성부터 렌더까지 수동 개입 없이 만든 결과. 크레딧 가드와 폴백 동작 로그 포함.
4. `npx tsc --noEmit`(motion_reels)와 관련 파이썬 테스트 통과
5. 텔레그램 dry-run 로그: 미리보기와 버튼까지 동작, 실제 게시 없음
