# MBTIJU GTM(`GTM-WZHXX7PK`) + GA4 사용자 패턴 및 전환율 분석 설계서 & 설정 가이드

> 최종 업데이트: 2026-12-07  
> 대상 서비스: MBTIJU (`https://www.mbtiju.com`, 중문 `zh.mbtiju.com` / `/zh`)  
> GTM 컨테이너 ID: `GTM-WZHXX7PK`

---

## 1. 아키텍처 개요 및 기존 스니펫 변경 이유

### 1.1 왜 표준 GTM 방식으로 통합했는가?
프론트엔드에 전달해주신 기존 스니펫은 GTM 로더(`gtm.js?id=GTM-WZHXX7PK`)와 GA4 직접 호출(`gtag('js', new Date())`)이 혼재되어 있었으나, 다음 문제가 있었습니다.
1. `gtm.start` 이벤트가 없어 GTM의 기본 **초기화 / 페이지뷰 트리거**가 정상 동작하지 않음.
2. `gtag('config', 'G-XXXXXXXX')` 측정 ID가 빠져 있어 `gtag()`만으로는 GA4로 히트가 전송되지 않음.
3. GTM 콘솔과 코드 양쪽에서 `gtag('event', ...)`를 동시에 쏘면 **이중 집계(Double Counting)** 위험이 있음.

따라서 아래와 같이 **표준 GTM 단일 데이터 레이어 파이프라인**으로 설계·구현했습니다.

```
[React SPA (App.tsx / Checkout / Pages)]
   │
   ├─(1) window.dataLayer.push(...) ──▶ [GTM 컨테이너 GTM-WZHXX7PK] ──▶ [GA4 측정 ID (G-XXXXXXXX)]
   │      • 모든 SPA 가상 페이지뷰, 전자상거래, 리드, AI 완료/오류, 공유/PDF, 비식별 세그먼트
   │      • /admin 경로는 index.html & analytics.ts 양쪽에서 완전 차단
   │
   └─(2) Supabase funnel_events (기존 핵심 퍼널만 병행 유지)
          • 기존 track() / trackOnce() 호출만 적재 (어드민 대시보드 호환)
```

---

## 2. 환경·트래픽 필터링 및 PII 보호 규칙

### 2.1 환경별 `env` / `debug_mode` / `locale` 자동 판별
모든 `dataLayer.push`에는 공통 컨텍스트가 자동 부여됩니다(`src/utils/analytics.ts`).

| 조건 | `env` | `debug_mode` | `locale` | 비고 |
|---|---|---|---|---|
| `/admin`, `/admin/*` | **전송 안 함** | - | - | `public/index.html`에서 GTM 로드 자체도 차단 |
| `mbtiju.com`, `*.mbtiju.com` | `prod` | `false` | `ko` (또는 `/zh`, `zh.`/`tw.`/`global.`이면 `zh`) | 운영 보고서 수집 |
| `localhost`, `127.0.0.1` | `dev` | `true` | 동일 | GA4 DebugView 전용 |
| 기타 (`*.vercel.app` 프리뷰 등) | `preview` | `true` | 동일 | GA4 DebugView 전용 |

### 2.2 개인정보(PII) 차단 및 비식별 세그먼트
- **절대 금지(Sanitizer 자동 제거)**: `name`, `full_name`, `email`, `customerEmail`, `customerName`, `birthDate`, `birth_date`, `birthInfo`, `birth_info`, `kakaoId`, `kakao_id`, `paymentKey`, `receiptToken`, `specialRequest`, `special_requests`, `phone`
- **비식별 사용자 속성(`user_properties_update`)**:
  - `user_type`: `'guest' | 'member'`
  - `mbti_type`: `'ENFP'` 등 16유형 또는 `'none'`
  - `gender`: `'female' | 'male' | 'unknown'`
  - `birth_decade`: `'1990s'`, `'2000s'` 등 **출생 연대만** 추출 (`toBirthDecade`)
  - `has_birth_time`: `boolean` (태어난 시간 입력 여부)
  - `locale`: `'ko' | 'zh'`

### 2.3 토스페이먼츠 외부 리다이렉트 UTM 유실 방지
비회원 단건 결제 시 `mbtiju.com` → 토스페이먼츠 외부 결제창 → `/payment/success`로 돌아오면서 `document.referrer`가 토스 도메인으로 덮여 유입 출처가 깨지는 문제가 발생합니다.
- `captureSessionAttribution()`이 최초 진입 시 `sessionStorage`(`mbtiju_session_attribution`)에 `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`을 보존합니다.
- 결제 시작(`begin_checkout`) 및 결제 완료(`purchase`) 이벤트에 `attribution_source`, `attribution_medium`, `attribution_campaign`, `attribution_content`를 함께 실어 보냅니다.
- 추가로 GA4 콘솔에서 **원치 않는 추천 제외** 설정을 반드시 등록해야 합니다(§6 참조).

---

## 3. 전체 이벤트 택소노미 (Event Taxonomy)

### 3.1 SPA 가상 페이지뷰
| 이벤트명 | 트리거 시점 | 주요 파라미터 | GTM/GA4 매핑 |
|---|---|---|---|
| `spa_page_view` | React Router 경로/쿼리 변경 시 (`App.tsx`) | `page_path`, `page_location`, `page_title`, `page_group`, `service_code`, `locale`, `env`, `debug_mode` | GA4 `page_view` 태그로 전송 |

**`page_group` / `service_code` 매핑 규칙**:
- `/` → `home` / `home`
- `/myluck?type=today|tarot|trip|jamidusu|kbo|mate` → `myluck` / `myluck_<type>`
- `/gold?type=wealth|business|job|jobchange` → `gold` / `gold_<type>`
- `/relationship?type=couple|married|marriage|reunion|crush` → `relationship` / `love_<type>`
- `/mate` → `saju_mate` / `SAJU_MATE`
- `/premium` → `deep_report_landing` / `DEEPREPORT`
- `/premium/apply` → `deep_report_apply` / `DEEPREPORT`
- `/zh`, `/zh/premium` → `zh_deep_report` / `DEEPREPORT_ZH`
- `/chat`, `/room` → `kakao_consult` / `KAKAO_CONSULT`
- `/saju`, `/tarot` → `ai_chat` / `AI_CHAT_5`
- `/payment/success`, `/payment/fail` → `payment` / `payment_success` | `payment_fail`

### 3.2 GA4 표준 전자상거래 (Ecommerce) & 결제 실패
> 모든 전자상거래 이벤트 직전 `{ ecommerce: null }`을 push해 이전 상품 데이터가 오염되지 않도록 처리했습니다.

| 이벤트명 | 트리거 위치 | `ecommerce` & 핵심 파라미터 | 주요 이벤트(전환) |
|---|---|---|---|
| `view_item` | 무료 프리뷰 산출(`FreePreview`), 말랑 메이트 프리뷰(`SajuMatePage`), 심층 리포트 랜딩/신청(`DeepReportLandingPage`, `DeepReportApplyPage`) | `currency: 'KRW'`, `value`, `items[{ item_id, item_name, item_category, price }]` | 보조 퍼널 |
| `begin_checkout` | 단건 결제 시작(`servicePayCheckout.ts`), 심층 리포트 결제(`DeepReportApplyPage`, `ZhDeepReportModal`) | `order_id`, `currency: 'KRW'`, `value`, `coupon?`, `items[...]`, `attribution_*` | 선택(퍼널) |
| `purchase` | `/api/confirm-payment` 서버 승인 성공 직후(`PaymentSuccess.tsx`, `sessionStorage`로 `orderId` 중복 방지) | `transaction_id`, `value`, `currency: 'KRW'`, `coupon?`, `items[...]`, `order_kind`, `attribution_*` | **필수 주요 이벤트** |
| `payment_fail` | `/payment/fail` 진입(`PaymentFail.tsx`) 또는 승인 실패(`PaymentSuccess.tsx`) | `order_id`, `error_code`, `service_type`, `amount` | 이탈 원인 분석 |

**`item_category` 분류**:
- `saju_990`: `MBTI_SAJU`, `REGENERATE_MBTI_SAJU`, `JAMIDUSU`, `COMPATIBILITY`, `SAJU_MATE`, `GOLD_*`, `LOVE_*`
- `fortune_490`: `FORTUNE_TOMORROW`, `TAROT`, `TRIP`, `COMPATIBILITY_TRIP`, `KBO`, `AI_CHAT_5`, `RELATIONSHIP_ADD`
- `deep_report`: `DEEPREPORT` (29,000원 / 특가 9,800원)
- `deep_report_zh`: `DEEPREPORT_ZH`
- `free`: `FORTUNE_TODAY`

### 3.3 리드 · AI 결과 · 바이럴 행동 이벤트 (GTM 전용)
| 이벤트명 | 트리거 위치 | 주요 파라미터 | 주요 이벤트(전환) |
|---|---|---|---|
| `generate_lead` | 카톡 1:1 상담 클릭(`KakaoConsultCard`, `FunnelBottomCta`), 심층리포트 무료 3개년 점수표 성공(`DeepReportApplyPage`) | `from`, `lead_type` (`kakao_consult` \| `deep_report_preview`), `currency`, `value?`, `has_promo?`, `attribution_*` | **필수 주요 이벤트** |
| `ai_analysis_complete` | AI 스트리밍/생성 정상 완료 (`FreePreview`, `SajuMatePage`, `GoldPage`, `RelationshipPage`, `TodayFortunePage`, `TarotPage`, `TripPage`, `JamidusuPage`, `KboPage`) | `service_type`, `service_category` | 유료 결과 도달율 |
| `ai_analysis_error` | AI 생성·스키마 검증 실패 (`onError` 또는 `!object`) | `service_type`, `service_category`, `error_reason` | 장애 모니터링 |
| `share` | 결과 공유하기 / 스토리 카드 저장 (`FreePreview`, `SajuMatePage`, `TarotPage`, `TripPage`) | `method` (`web_share` \| `clipboard` \| `story_download`), `content_type`, `item_id` | 바이럴 계수 |
| `file_download` | PDF 또는 결과 이미지 저장 (`FreePreview`, `GoldPage`, `RelationshipPage`, `JamidusuPage`, `SajuMatePage`, `TarotPage`, `TripPage`) | `file_extension` (`pdf` \| `image`), `content_type`, `item_id` | 만족도 지표 |
| `user_properties_update` | 로그인 상태 또는 비회원 프로필 변경 시 (`App.tsx`) | `user_properties: { user_type, mbti_type, gender, birth_decade, has_birth_time, locale }` | 사용자 속성 동기화 |

### 3.4 기존 5단계 퍼널 이벤트 (GTM + Supabase `funnel_events` 동시 전송)
- `landing_view`, `hero_free_preview_click`, `hero_today_fortune_free_click`, `hero_saju_mate_banner_click`
- `free_preview_calculate`, `free_preview_more_analysis_pay_click`
- `first_result_view`, `funnel_bottom_report_click`, `funnel_bottom_kakao_consult_click`, `kakao_consult_click`
- `checkout_success`, `ny_event_pass_issued`, `ny_event_cta_view`, `ny_event_report_click`, `ny_event_report_paid`, `ny_event_kakao_copy`
- `saju_mate_landing_view`, `saju_mate_free_preview_open`, `saju_mate_payment_click`, `saju_mate_payment_success`, `saju_mate_result_view`, `saju_mate_story_download`, `saju_mate_link_share`, `saju_mate_error`

---

## 4. GTM (`GTM-WZHXX7PK`) 콘솔 복붙 설정 매뉴얼

Google Tag Manager(`https://tagmanager.google.com`)에서 컨테이너 **`GTM-WZHXX7PK`**를 열고 아래 순서대로 설정하세요.

### 4.1 변수 (Variables → 사용자 정의 변수 → 새로 만들기 → 데이터 영역 변수)
아래 표의 **GTM 변수명**과 **데이터 영역 변수 이름**을 정확히 일치시켜 생성합니다.

| GTM 변수명 | 유형 | 데이터 영역 변수 이름 |
|---|---|---|
| `dlv - page_path` | 데이터 영역 변수 | `page_path` |
| `dlv - page_location` | 데이터 영역 변수 | `page_location` |
| `dlv - page_title` | 데이터 영역 변수 | `page_title` |
| `dlv - page_group` | 데이터 영역 변수 | `page_group` |
| `dlv - service_code` | 데이터 영역 변수 | `service_code` |
| `dlv - env` | 데이터 영역 변수 | `env` |
| `dlv - debug_mode` | 데이터 영역 변수 | `debug_mode` |
| `dlv - locale` | 데이터 영역 변수 | `locale` |
| `dlv - user_type` | 데이터 영역 변수 | `user_type` |
| `dlv - service_type` | 데이터 영역 변수 | `service_type` |
| `dlv - service_category` | 데이터 영역 변수 | `service_category` |
| `dlv - order_id` | 데이터 영역 변수 | `order_id` |
| `dlv - error_code` | 데이터 영역 변수 | `error_code` |
| `dlv - error_reason` | 데이터 영역 변수 | `error_reason` |
| `dlv - from` | 데이터 영역 변수 | `from` |
| `dlv - lead_type` | 데이터 영역 변수 | `lead_type` |
| `dlv - value` | 데이터 영역 변수 | `value` |
| `dlv - currency` | 데이터 영역 변수 | `currency` |
| `dlv - method` | 데이터 영역 변수 | `method` |
| `dlv - content_type` | 데이터 영역 변수 | `content_type` |
| `dlv - item_id` | 데이터 영역 변수 | `item_id` |
| `dlv - file_extension` | 데이터 영역 변수 | `file_extension` |
| `dlv - attribution_source` | 데이터 영역 변수 | `attribution_source` |
| `dlv - attribution_medium` | 데이터 영역 변수 | `attribution_medium` |
| `dlv - attribution_campaign` | 데이터 영역 변수 | `attribution_campaign` |
| `dlv - attribution_content` | 데이터 영역 변수 | `attribution_content` |
| `dlv - up.user_type` | 데이터 영역 변수 | `user_properties.user_type` |
| `dlv - up.mbti_type` | 데이터 영역 변수 | `user_properties.mbti_type` |
| `dlv - up.gender` | 데이터 영역 변수 | `user_properties.gender` |
| `dlv - up.birth_decade` | 데이터 영역 변수 | `user_properties.birth_decade` |
| `dlv - up.has_birth_time` | 데이터 영역 변수 | `user_properties.has_birth_time` |
| `dlv - up.locale` | 데이터 영역 변수 | `user_properties.locale` |

> **상수 변수 추가(권장)**: `const - GA4_ID` (유형: 상수, 값: 본인 GA4 측정 ID `G-XXXXXXXXXX`)

### 4.2 트리거 (Triggers → 새로 만들기 → 맞춤 이벤트)

1. **`CE - spa_page_view`**
   - 트리거 유형: 맞춤 이벤트
   - 이벤트 이름: `spa_page_view`
   - 사용: 모든 맞춤 이벤트
2. **`CE - Ecommerce`**
   - 트리거 유형: 맞춤 이벤트
   - 이벤트 이름: `^(view_item|begin_checkout|purchase)$`
   - **정규 표현식 일치 사용** 체크!
3. **`CE - User Properties Update`**
   - 트리거 유형: 맞춤 이벤트
   - 이벤트 이름: `user_properties_update`
4. **`CE - Funnel & Behavior Events`**
   - 트리거 유형: 맞춤 이벤트
   - 이벤트 이름:
     `^(landing_view|hero_free_preview_click|hero_today_fortune_free_click|hero_saju_mate_banner_click|free_preview_calculate|free_preview_more_analysis_pay_click|first_result_view|funnel_bottom_report_click|funnel_bottom_kakao_consult_click|kakao_consult_click|generate_lead|payment_fail|ai_analysis_complete|ai_analysis_error|share|file_download|saju_mate_landing_view|saju_mate_free_preview_open|saju_mate_payment_click|saju_mate_payment_success|saju_mate_result_view|saju_mate_story_download|saju_mate_link_share|saju_mate_error|ny_event_pass_issued|ny_event_cta_view|ny_event_report_click|ny_event_report_paid|ny_event_kakao_copy)$`
   - **정규 표현식 일치 사용** 체크!

### 4.3 태그 (Tags → 새로 만들기)

#### 태그 ①: `GA4 - Config (Google 태그)`
- 태그 유형: **Google 태그**
- 태그 ID: `{{const - GA4_ID}}`
- 구성 설정 매개변수:
  - `send_page_view`: `false` *(SPA이므로 자동 page_view를 끄고 `spa_page_view` 태그로만 수집해야 중복이 안 됨!)*
  - `debug_mode`: `{{dlv - debug_mode}}`
- 공유 이벤트 설정 매개변수:
  - `env`: `{{dlv - env}}`
  - `locale`: `{{dlv - locale}}`
  - `user_type`: `{{dlv - user_type}}`
- 트리거: **Initialization - All Pages**

#### 태그 ②: `GA4 - Virtual Page View`
- 태그 유형: **Google 애널리틱스: GA4 이벤트**
- 측정 ID: `{{const - GA4_ID}}`
- 이벤트 이름: `page_view`
- 이벤트 매개변수:
  - `page_location`: `{{dlv - page_location}}`
  - `page_path`: `{{dlv - page_path}}`
  - `page_title`: `{{dlv - page_title}}`
  - `page_group`: `{{dlv - page_group}}`
  - `service_code`: `{{dlv - service_code}}`
  - `env`: `{{dlv - env}}`
  - `locale`: `{{dlv - locale}}`
  - `debug_mode`: `{{dlv - debug_mode}}`
- 트리거: **`CE - spa_page_view`**

#### 태그 ③: `GA4 - Ecommerce (view_item / begin_checkout / purchase)`
- 태그 유형: **Google 애널리틱스: GA4 이벤트**
- 측정 ID: `{{const - GA4_ID}}`
- 이벤트 이름: `{{Event}}` *(기본 제공 변수 `Event` 선택)*
- **추가 설정 → 전자상거래**:
  - **전자상거래 데이터 전송** 체크 → 데이터 소스: **데이터 영역(Data Layer)**
- 이벤트 매개변수:
  - `order_id`: `{{dlv - order_id}}`
  - `attribution_source`: `{{dlv - attribution_source}}`
  - `attribution_medium`: `{{dlv - attribution_medium}}`
  - `attribution_campaign`: `{{dlv - attribution_campaign}}`
  - `attribution_content`: `{{dlv - attribution_content}}`
  - `debug_mode`: `{{dlv - debug_mode}}`
- 트리거: **`CE - Ecommerce`**

#### 태그 ④: `GA4 - Funnel & Behavior Events`
- 태그 유형: **Google 애널리틱스: GA4 이벤트**
- 측정 ID: `{{const - GA4_ID}}`
- 이벤트 이름: `{{Event}}`
- 이벤트 매개변수 (필요한 키 일괄 매핑):
  - `page_group`: `{{dlv - page_group}}`
  - `service_type`: `{{dlv - service_type}}`
  - `service_category`: `{{dlv - service_category}}`
  - `from`: `{{dlv - from}}`
  - `lead_type`: `{{dlv - lead_type}}`
  - `value`: `{{dlv - value}}`
  - `currency`: `{{dlv - currency}}`
  - `error_code`: `{{dlv - error_code}}`
  - `error_reason`: `{{dlv - error_reason}}`
  - `method`: `{{dlv - method}}`
  - `content_type`: `{{dlv - content_type}}`
  - `item_id`: `{{dlv - item_id}}`
  - `file_extension`: `{{dlv - file_extension}}`
  - `attribution_source`: `{{dlv - attribution_source}}`
  - `attribution_medium`: `{{dlv - attribution_medium}}`
  - `attribution_campaign`: `{{dlv - attribution_campaign}}`
  - `attribution_content`: `{{dlv - attribution_content}}`
  - `debug_mode`: `{{dlv - debug_mode}}`
- 트리거: **`CE - Funnel & Behavior Events`**

#### 태그 ⑤: `GA4 - User Properties Sync`
- 태그 유형: **Google 애널리틱스: GA4 이벤트**
- 측정 ID: `{{const - GA4_ID}}`
- 이벤트 이름: `user_profile_sync`
- **사용자 속성 (User Properties)**:
  - `user_type`: `{{dlv - up.user_type}}`
  - `mbti_type`: `{{dlv - up.mbti_type}}`
  - `gender`: `{{dlv - up.gender}}`
  - `birth_decade`: `{{dlv - up.birth_decade}}`
  - `has_birth_time`: `{{dlv - up.has_birth_time}}`
  - `user_locale`: `{{dlv - up.locale}}`
- 트리거: **`CE - User Properties Update`**

---

## 5. GA4 콘솔 필수 설정 매뉴얼

### 5.1 원치 않는 추천 제외 (토스페이먼츠 유입 유실 방지 — **최우선 필수**)
GA4 관리(`⚙️`) → **데이터 스트림** → 웹 스트림 선택 → **태그 설정 구성** → **모두 보기** → **원치 않는 추천 나열**에 다음 도메인 추가:
- `tosspayments.com`
- `pay.toss.im`
- `payment-gateway-sandbox.tosspayments.com`
- `kakaopay.com`
- `pg.nicepay.co.kr`
- `pay.naver.com`

### 5.2 주요 이벤트(Key Events / 전환) 지정
GA4 관리 → **이벤트** (또는 **주요 이벤트**)에서 아래 4개 이상을 주요 이벤트로 토글 ON:
1. `purchase` (최종 유료 결제 매출)
2. `generate_lead` (카카오톡 1:1 상담 클릭 + 심층 리포트 무료 3개년 점수표 조회)
3. `free_preview_calculate` (홈 무료 만세력/사주 계산 완료)
4. `begin_checkout` (토스 결제창 진입)

### 5.3 맞춤 측정기준 등록 (GA4 관리 → 데이터 표시 → 맞춤 정의)
**이벤트 범위(Event-scoped) 맞춤 측정기준**:
- `service_code`, `page_group`, `service_type`, `service_category`, `from`, `lead_type`, `error_code`, `locale`, `env`, `attribution_campaign`, `attribution_content`

**사용자 범위(User-scoped) 맞춤 측정기준**:
- `user_type`, `mbti_type`, `gender`, `birth_decade`, `has_birth_time`, `user_locale`

### 5.4 운영 데이터 필터 (로컬/프리뷰 제외)
코드에서 `env = 'dev' | 'preview'`일 때 `debug_mode = true`를 보내므로, GA4 DebugView에서는 바로 보이지만 일반 보고서 오염을 완전히 막으려면:
- GA4 관리 → 데이터 설정 → **데이터 필터** → 내부/개발자 트래픽 필터 활성화 또는 보고서 필터에서 `env 정확히 일치 prod` 적용.

---

## 6. 추천 GA4 탐색(Explore) 대시보드 4종

1. **홈 5단계 핵심 퍼널 (유입 → 무료분석 → 결제창 → 결제완료 → 업셀)**:
   - 기법: **유입경로 탐색 분석(Funnel Exploration)**, 개방형/폐쇄형
   - 단계: `page_view (page_group=home)` → `free_preview_calculate` → `free_preview_more_analysis_pay_click` → `begin_checkout` → `purchase` → `generate_lead` 또는 `funnel_bottom_report_click`
   - 분류 기준: `기기 카테고리` (모바일 인앱 vs 데스크톱 전환율 비교)
2. **서비스별 매출·결제전환율 비교표**:
   - 기법: **자유 형식(Free Form)**
   - 행: `항목 이름(item_name)` 또는 `service_type`
   - 열: `항목 카테고리(item_category)` (`saju_990`, `fortune_490`, `deep_report`)
   - 값: `항목 조회수(view_item)`, `결제 시작(begin_checkout)`, `구매(purchase)`, `항목 수익`
3. **릴스/스레드 UTM 캠페인별 ROAS & 이탈 추적**:
   - 기법: **자유 형식**
   - 행: `세션 소스/매체`, `attribution_campaign`, `attribution_content`
   - 값: `활성 사용자`, `free_preview_calculate`, `purchase`, `총 수익`, `generate_lead`
4. **MBTI · 출생 연대 · 성별 세그먼트 패턴**:
   - 기법: **자유 형식**
   - 행: `mbti_type` 또는 `birth_decade`, 열: `gender`
   - 값: `세션수`, `구매 전환율`, `사용자당 평균 수익(ARPU)`

---

## 7. 검증 체크리스트

1. **로컬 실행 + GTM 미리보기(Tag Assistant)**:
   - `/` 진입 → `spa_page_view` (`page_group: 'home'`), `user_properties_update` 발생 확인.
   - `/admin` 진입 → GTM 스크립트 및 `dataLayer` 이벤트가 **0건**인지 확인.
2. **무료 프리뷰 → 결제창 왕복**:
   - `free_preview_calculate` → `view_item` (`MBTI_SAJU`) → `begin_checkout` (`ecommerce.items` 1건) → `/payment/success`에서 `purchase` 1회만 발생하는지(새로고침 시 중복 미발생) 확인.
   - `purchase` 직전 `{ ecommerce: null }` 이 push되었는지 Tag Assistant `Data Layer` 탭에서 확인.
3. **GA4 DebugView**:
   - `localhost` 및 Vercel 프리뷰 URL에서는 `debug_mode: true`로 전송되므로 GA4 관리 → **DebugView**에서 실시간 이벤트 및 `user_properties`가 표시되는지 확인.
4. **PII 감사**:
   - Tag Assistant의 모든 `dataLayer` 메시지에서 `name`, `email`, `birthDate`, `kakaoId`, `paymentKey`, `receiptToken`이 **전혀 포함되지 않았는지** 확인.
