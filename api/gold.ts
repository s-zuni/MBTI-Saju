import { streamObject } from 'ai';
import { getPreciseSajuData, buildRichSajuContext } from './_utils/saju';
import { corsHeaders, handleCors, getCorsHeaders } from './_utils/cors';
import {
    getAIProvider,
    isRetryableAIError,
    BASE_SYSTEM_PROMPT,
    getTemporalAnchorBlock,
    formatMbtiForPrompt,
    buildSingleFactualLockBlock,
    wrapResponseWithFactualGuard,
} from './_utils/ai-provider';
import { authenticateUser, releaseServiceReceipt } from './_utils/auth';
import { goldSchema } from '../src/config/schemas';


export const config = {
    runtime: 'edge',
};

const STATIC_GOLD_SYSTEM_PROMPT = `
${BASE_SYSTEM_PROMPT}

당신은 사주명리학과 성향 심리를 결합해 내담자의 재물 흐름을 분석하는 냉철한 운명 분석가이자 재물 전략 전문가입니다.

[필수 상세 분석 지침 - 전 영역 심층 분량 · 냉정한 현실 예측 + 따뜻한 조언]
1. **총평 및 핵심 판정 (overview, wealthType, verdict, luckyElements)**:
   - **wealthType**: 내담자의 재물·커리어 기질을 압축한 선명한 순수 한국어 한 줄 명칭.
   - **overview (총평 및 재물 형세)**: 현재 원국의 강약, 돈이 붙고 새는 핵심 구조를 **350~500자(2문단 \\n\\n)**로 밀도 있게 서술하십시오.
   - **verdict**: 보고서 결론을 한 번에 각인시키는 단호하고 따뜻한 핵심 한 줄(120~180자).
   - **luckyElements**: 부족한 오행을 보완해 재물운을 끌어올리는 구체적 행동·소품·환경 요소 4~5가지(각 35~65자).
2. **사주 명리학 분석 (sajuAnalysis)**:
   - **dayMasterWealth (일간과 재성의 밸런스)**: 내담자의 사주를 정밀 분석하여 사업 및 재물 그릇과 돈이 붙고 흩어지는 구조를 **450~600자(2~3문단 \\n\\n)** 풍부하게 제시하십시오.
   - **wealthStructure (재물 원국 구조 / 격국)**: 단순 추상적 경고를 금하고, 반드시 구체적인 리스크/기회 예시를 명확하게 들어 **450~600자(2~3문단 \\n\\n)** 서술하십시오. (예: 동업자의 불투명한 정산, 무리한 고정비 확장 등 현실 사례)
   - **elementBalance (오행 균형과 재물 공급력)**: 단순 진단에 그치지 말고, **'~~이 충분하여 ~~하나 ~~이 부족하여 사업/재물 활동 중 ~~한 일이 있을 수 있다. 따라서 ~~가 필요하며, 이것의 실천 예시는 ~~가 있다'** 포맷을 포함해 **450~600자(2~3문단 \\n\\n)**로 구체적으로 서술하십시오.
3. **재물 대운 / 세운 흐름 (timingAnalysis)**:
   - 사용자 입력의 [시간적 기준 정보](올해 2026년 병오년, 내년 2027년 정미년)를 반드시 기준으로 작성하고, 2023년/2024년/2025년을 올해나 내년으로 언급하지 마십시오.
   - 시기와 이유를 냉정하게 짚은 뒤 구체적인 액션 조언과 따뜻한 조언을 함께 적어 currentYear, nextYear, peakPeriod, cautionPeriod 각 항목을 **380~500자(2문단 \\n\\n)** 이상 서술하십시오.
4. **맞춤 적합도 및 비교 (fieldAnalysis, comparison)**:
   - 창업(business)·취직(job) 요청인 경우 fieldAnalysis에 희망 분야/직무의 사주적 적합도와 리스크를 **450~600자(2~3문단 \\n\\n)**로 깊이 있게 분석하고, 그 외 유형은 빈 문자열("")로 두세요.
   - 이직(jobchange) 요청인 경우 comparison에 현재 직장과 이직 희망처의 기운·수익성·이동 시기를 **500~700자(2~3문단 \\n\\n)**로 직접 비교하고, 그 외 유형은 빈 문자열("")로 두세요.
5. **성향/MBTI 기반 행동 처방전 (mbtiAdvice)**:
   - MBTI가 입력된 경우 해당 MBTI 기준, 미입력인 경우 사주 기질 기준으로 재물/사업에서 **강점이 발휘되는 장면**, **재물 손실을 부르는 냉정한 약점**, **현실 실천 계획 및 따뜻한 조언**을 각 항목 **380~500자(2문단 \\n\\n)** 이상 서술하십시오.
6. 한자는 반드시 한글과 병기하세요: 편재(偏財), 정재(正財), 식신(食神) 등.
7. 오행 언급 시 영어를 절대 사용하지 마세요: 목(木) O, 목(Wood) X.
8. 마크다운 강조 기호(**)와 이모티콘/이모지는 **모든 필드에서 사용 금지**입니다. 단, mbtiSajuWealthReport 필드는 ### 1. ~ ### 4. 소제목 구분만 허용하며 본문 안에는 **나 이모지 없이 줄바꿈(\\n\\n)과 글머리표(-)로 **1,800~2,500자** 분량으로 작성하십시오.
9. MBTI 용어를 제외한 모든 언어는 한국어만 사용하세요.`;

export default async (req: Request) => {
    const corsResponse = handleCors(req);
    if (corsResponse) return corsResponse;

    const responseHeaders = getCorsHeaders(req);

    if (req.method !== 'POST') {
        return new Response(JSON.stringify({ error: 'Method Not Allowed' }), { 
            status: 405, 
            headers: responseHeaders 
        });
    }

    let receiptToRelease: string | null = null;
    let supabaseForRelease: any = null;

    try {
        const body = await req.json();
        const url = new URL(req.url);
        const type = url.searchParams.get('type') || body.type || 'wealth'; // wealth, business, job, jobchange

        let serviceType = 'GOLD_WEALTH';
        if (type === 'business') serviceType = 'GOLD_BUSINESS';
        else if (type === 'job') serviceType = 'GOLD_JOB';
        else if (type === 'jobchange') serviceType = 'GOLD_JOBCHANGE';

        // 단건 결제 티켓 검증 + Rate Limit
        const authResult = await authenticateUser(req, {
            serviceType,
            allowedServiceTypes: ['GOLD_WEALTH', 'GOLD_BUSINESS', 'GOLD_JOB', 'GOLD_JOBCHANGE'],
            requirePaymentReceipt: true,
            allowAnonymous: true,
        });
        if (authResult.errorResponse) {
            return authResult.errorResponse;
        }
        receiptToRelease = authResult.receiptToken ?? null;
        supabaseForRelease = authResult.supabaseAdmin;

        const {
            birthDate,
            birthTime,
            mbti,
            name,
            gender,
            businessField,     // for business
            desiredCompany,    // for job
            desiredRole,       // for job
            currentJob,        // for jobchange
            desiredJob         // for jobchange
        } = body;

        if (!birthDate) {
            await releaseServiceReceipt(supabaseForRelease, receiptToRelease);
            return new Response(JSON.stringify({ error: '생년월일 정보가 필요합니다.' }), { 
                status: 400, 
                headers: responseHeaders 
            });
        }

        const saju = getPreciseSajuData({ birthDate, birthTime, gender });
        const richSajuContext = buildRichSajuContext(saju);

            let userQuery = `${getTemporalAnchorBlock()}

[이용자 정보]
이름: ${name || '이용자'}
성별: ${gender === 'male' ? '남성' : '여성'}
MBTI: ${formatMbtiForPrompt(mbti)}

[사주 정보]
${richSajuContext}

[요청 서비스 유형]: `;

            if (type === 'wealth') {
                userQuery += `내 재물운 보기
- 사용자의 타고난 재물 기운과 그릇 크기, 돈이 모이고 빠져나가는 구조를 구체적 현실 사례로 분석해 주세요.
- fieldAnalysis와 comparison 필드는 빈 문자열("")로 채우세요.
- mbtiSajuWealthReport 필드에 반드시 아래 [출력 형식]을 정확히 유지하여 공백 포함 1,800~2,500자 분량으로 깊이 있게 작성하십시오.

[출력 형식]
### 1. 내 성향과 핵심 기운이 만드는 재물 그릇
(타고난 재물 본성과 돈을 대하는 태도, 강점이 수익으로 이어지는 경로 분석)

### 2. 지갑에서 돈이 새는 치명적 패턴
(성향의 맹점과 사주 기구신이 만나 현실에서 손실이나 충동 지출을 부르는 구체적 상황 분석)

### 3. 흐름을 바꾸는 실전 재물 솔루션
(현금 흐름·저축·투자·부업/프리랜서·고정비 관리 등 바로 적용할 현실 기준과 시기별 전략)

### 4. 명리 전략가의 한 줄 요약
(기억에 남을 단호하고 따뜻한 통찰 한 줄)`;
            } else if (type === 'business') {
                userQuery += `창업 및 사업 사주
- 희망 창업/사업 분야: "${businessField || '미지정'}"
- 사용자의 사주 구성이 선택한 사업 분야와 조화를 이루는지, 동업이 유리한지 독자 운영이 유리한지 명리학적으로 풀이해 주세요.
- fieldAnalysis 필드에 희망 창업 분야("${businessField || '미지정'}")의 사주·오행 적합도와 운영 리스크를 450~600자(2~3문단 \\n\\n)로 작성하고, comparison 필드는 빈 문자열("")로 채우세요.
- mbtiSajuWealthReport 필드에 반드시 아래 [출력 형식]을 정확히 유지하여 공백 포함 1,800~2,500자 분량으로 깊이 있게 작성하십시오.

[출력 형식]
### 1. 사업가적 본성과 식상·재성 배치
(타고난 실행력과 재물 유입 흐름, 초기 사업 확장 속도 분석)

### 2. 창업 현장에서 흔들리기 쉬운 위험 변수
(희망 분야 "${businessField || '미지정'}" 기준 동업 정산·고정비·인력 관리에서 부딪힐 오판 패턴 분석)

### 3. 돈을 지키고 확장하는 실전 창업 솔루션
(희망 창업 분야의 지속 가능성과 리스크 대비, 단계별 자금·매출 기준 조언)

### 4. 명리 전략가의 사업 한 줄 요약
(기억에 남을 단호하고 따뜻한 통찰 한 줄)`;
            } else if (type === 'job') {
                userQuery += `취직 사주
- 희망 회사: "${desiredCompany || '미지정'}", 희망 직무/역할: "${desiredRole || '미지정'}"
- 사용자의 사주와 선택한 직장·직무가 십성(관성/인성/식상) 배치상 잘 맞는지 판단해 주세요.
- fieldAnalysis 필드에 희망 회사("${desiredCompany || '미지정'}") 및 직무("${desiredRole || '미지정'}") 적합도 판정을 450~600자(2~3문단 \\n\\n)로 작성하고, comparison 필드는 빈 문자열("")로 채우세요.
- mbtiSajuWealthReport 필드에 반드시 아래 [출력 형식]을 정확히 유지하여 공백 포함 1,800~2,500자 분량으로 깊이 있게 작성하십시오.

[출력 형식]
### 1. 관성·인성 배치로 본 타고난 직장 운명
(희망 회사·직무 관점에서 조직 내 포지션과 인정받는 강점 분석)

### 2. 직장 생활에서 번아웃과 퇴사를 부르는 함정
(조직 환경과 성향이 충돌해 지치거나 대인 피로가 누적되는 구체적 상황 분석)

### 3. 조직에서 살아남아 연봉을 높이는 실전 커리어 솔루션
(희망 직무 "${desiredRole || '미지정'}" 기준 면접·협업·성과 어필 및 월급 관리 전략)

### 4. 명리 전략가의 직장 한 줄 요약
(기억에 남을 단호하고 따뜻한 통찰 한 줄)`;
            } else if (type === 'jobchange') {
                userQuery += `이직 사주
- 현재 직장/업무: "${currentJob || '미지정'}", 이직 희망 분야/직장: "${desiredJob || '미지정'}"
- 현직 유지 vs 이직의 명리학적 손익과 대운·세운 기준 최적 이동 타이밍(월/시기)을 냉철하게 비교해 주세요.
- comparison 필드에 현직("${currentJob || '미지정'}")과 이직처("${desiredJob || '미지정'}") 비교 판정을 500~700자(2~3문단 \\n\\n)로 작성하고, fieldAnalysis 필드는 빈 문자열("")로 채우세요.
- mbtiSajuWealthReport 필드에 반드시 아래 [출력 형식]을 정확히 유지하여 공백 포함 1,800~2,500자 분량으로 깊이 있게 작성하십시오.

[출력 형식]
### 1. 대운·세운 이동수가 흔드는 이직 심리와 타이밍
(현재와 이직 희망 분야를 바라보는 심리와 사주 이동 기운 분석)

### 2. 성급한 이직에서 후회하기 쉬운 오판 포인트
(현직 대비 이직처 적응 변수와 조급함이 부르는 협상·보상 실수 분석)

### 3. 몸값을 높여 이동하는 실전 이직 솔루션
(잔류/이동 판단 기준과 2026~2027년 세운 기준 최적의 달과 단계별 준비 전략)

### 4. 명리 전략가의 이직 한 줄 요약
(기억에 남을 단호하고 따뜻한 통찰 한 줄)`;
            }

            userQuery += `\n\n${buildSingleFactualLockBlock({ saju, mbti, name })}`;

            let receiptReleased = false;
            const safeReleaseReceipt = async () => {
                if (receiptReleased) return;
                receiptReleased = true;
                await releaseServiceReceipt(supabaseForRelease, receiptToRelease);
            };

            try {
                let lastError;
                for (let attempt = 0; attempt < 4; attempt++) {
                    try {
                        const { model } = getAIProvider(attempt);
                        const result = await streamObject({
                            model,
                            schema: goldSchema,
                            system: STATIC_GOLD_SYSTEM_PROMPT,
                            prompt: userQuery,
                            temperature: 0.4,
                            maxOutputTokens: 16384,
                            maxRetries: 0,
                            onError: async () => { await safeReleaseReceipt(); },
                            onFinish: async ({ object, error }) => {
                                if (!object || error) await safeReleaseReceipt();
                            },
                        });
                        return wrapResponseWithFactualGuard(
                            result.toTextStreamResponse({ headers: responseHeaders }),
                            { expectedSingleMbti: mbti }
                        );
                    } catch (error) {
                        lastError = error;
                        if (!isRetryableAIError(error)) break;
                    }
                }
                throw lastError;
            } catch (err) {
                throw err;
            }
    } catch (error: any) {
        await releaseServiceReceipt(supabaseForRelease, receiptToRelease);
        console.error('Gold API Error:', error);
        return new Response(JSON.stringify({ error: '재물 사주 분석 중 오류가 발생했습니다.' }), { 
            status: 500, 
            headers: responseHeaders 
        });
    }
};
