import { getPreciseSajuData, buildRichSajuContext, SajuInputError } from './_utils/saju';
import { handleCors, getCorsHeaders } from './_utils/cors';
import {
    BASE_SYSTEM_PROMPT,
    getTemporalAnchorBlock,
    formatMbtiForPrompt,
    buildPairFactualLockBlock,
    wrapResponseWithFactualGuard,
    streamObjectWithFallback,
} from './_utils/ai-provider';
import { authenticateUser, releaseServiceReceipt } from './_utils/auth';
import { loveSajuSchema } from '../src/config/schemas';
import { getRequestLocale } from './_utils/locale';

export const config = {
    runtime: 'edge',
};

const STATIC_LOVE_SAJU_SYSTEM_PROMPT = `
${BASE_SYSTEM_PROMPT}

당신은 사주 합충과 성향 심리를 정밀 융합하여 인연의 기운과 실전 대처 전략을 도출하는 냉철하고도 사려 깊은 연애 명리학 전문가입니다.

[핵심 원칙]
1. 사용자 입력의 [시간적 기준 정보]의 양력 올해·내년 및 입춘 기준 세운을 기준으로 예측하고, 지난 과거 연도(2023/2024/2025년 등)를 올해로 언급하지 마십시오.
2. 일간 합(갑기합토, 을경합금, 병신합수, 정임합목, 무계합화) 및 지지 합충(삼합, 방합, 육합, 충, 형, 파, 해)을 객관적 팩트로 정밀 분석하세요.
3. 도화살, 홍염살, 원진살 등 특수 신살이 있으면 과도한 겁주기 없이 건조하고 담담하게 풀이하세요.
4. 연애운/인연의 기운과 관계 리스크는 현실적이고 냉정하게 예측하고, 행동 지침과 마무리는 내담자의 마음을 헤아리는 따뜻하고 현실적인 조언으로 제시하세요.
5. 마크다운 강조 기호(**)와 이모티콘/이모지는 절대 사용 금지입니다. 글머리표(-)와 줄바꿈(\\n\\n)으로 가독성을 확보하세요.
6. MBTI가 미입력인 경우 억지로 특정 MBTI 유형을 가정하지 말고 사주 원국의 기질 중심으로 관계 소통 전략을 서술하세요.
7. MBTI 용어를 제외한 모든 언어는 한국어만 사용하세요. (핵심 명리학 용어는 한자 병기)`;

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
        const type = url.searchParams.get('type') || body.type || 'couple';

        let serviceType = 'LOVE_COUPLE';
        if (type === 'married') serviceType = 'LOVE_MARRIED';
        else if (type === 'marriage') serviceType = 'LOVE_MARRIAGE';
        else if (type === 'reunion') serviceType = 'LOVE_REUNION';
        else if (type === 'crush') serviceType = 'LOVE_CRUSH';

        // 단건 결제 티켓 검증 + Rate Limit
        const authResult = await authenticateUser(req, {
            serviceType,
            allowedServiceTypes: ['LOVE_COUPLE', 'LOVE_MARRIED', 'LOVE_MARRIAGE', 'LOVE_REUNION', 'LOVE_CRUSH'],
            requirePaymentReceipt: true,
            allowAnonymous: true,
        });
        if (authResult.errorResponse) {
            return authResult.errorResponse;
        }
        receiptToRelease = authResult.receiptToken ?? null;
        supabaseForRelease = authResult.supabaseAdmin;

        const {
            birthDate, birthTime, mbti, name, gender, isLunar, isLeapMonth,
            targetName, targetBirthDate, targetBirthTime, targetMbti, targetGender, targetIsLunar, targetIsLeapMonth,
            separationDate, separationReason,
        } = body;

        if (!birthDate) {
            await releaseServiceReceipt(supabaseForRelease, receiptToRelease);
            return new Response(JSON.stringify({ error: '본인 생년월일 정보가 필요합니다.' }), { 
                status: 400, 
                headers: responseHeaders 
            });
        }

        if (type !== 'crush' && !targetBirthDate) {
            await releaseServiceReceipt(supabaseForRelease, receiptToRelease);
            return new Response(JSON.stringify({ error: '상대방 생년월일 정보가 필요합니다.' }), { 
                status: 400, 
                headers: responseHeaders 
            });
        }

        let mySaju;
        let targetSaju = null;
        try {
            mySaju = getPreciseSajuData({
                birthDate,
                birthTime,
                gender,
                isLunar: Boolean(isLunar),
                isLeapMonth: Boolean(isLeapMonth),
            });
            if (targetBirthDate) {
                targetSaju = getPreciseSajuData({
                    birthDate: targetBirthDate,
                    birthTime: targetBirthTime,
                    gender: targetGender,
                    isLunar: Boolean(targetIsLunar),
                    isLeapMonth: Boolean(targetIsLeapMonth),
                });
            }
        } catch (err: any) {
            await releaseServiceReceipt(supabaseForRelease, receiptToRelease);
            const message = err instanceof SajuInputError ? err.message : '생년월일시를 정확히 입력해 주세요.';
            return new Response(JSON.stringify({ error: message }), {
                status: 400,
                headers: responseHeaders,
            });
        }

        const myRichSaju = buildRichSajuContext(mySaju);
        const targetRichSaju = targetSaju ? buildRichSajuContext(targetSaju) : '상대방 정보 없음';

            const reunionContext = type === 'reunion' && (separationDate || separationReason)
                ? `\n[재회 전용 맥락]\n이별 시기: ${separationDate || '미입력'}\n이별 사유: ${separationReason || '미입력'}\n위 이별 원인과 두 사람 원국 충돌 지점을 반드시 연결해 재회 가능성과 현실 전략을 냉정히 짚으세요.\n`
                : '';

            const typeSpecificGuideMap: Record<string, string> = {
                couple: '연인 사주: 장기 연애에서의 권태기 주기, 서운함이 쌓이는 말투/연락 텀, 데이트·기념일 갈등 포인트와 관계를 한 단계 끌어올리는 실질 해법을 집중 분석하세요.',
                married: '부부 사주: 한 지붕 아래 생활 습관·가사/육아 역할 분담·금전/가계 관리·양가 가족 변수까지 현실 부부 생활의 마찰 지점과 평생 동반자 시너지를 깊이 다루세요.',
                marriage: '결혼 사주: 배우자궁(일지) 기준 결혼 적기·혼인 인연의 안정성, 결혼 준비 과정에서 부딪히기 쉬운 가치관 차이와 행복한 혼인 유지 조건을 현실적으로 진단하세요.',
                reunion: '재회 사주: 헤어진 원인이 일시적 오해인지 근본적 사주·기질 충돌인지 냉정히 가르고, 다시 연락이 닿았을 때 같은 이유로 또 이별하지 않는 현실 조건을 제시하세요.',
                crush: '짝사랑 사주: 상대가 나를 어떻게 인식하는지, 성급한 고백이나 눈치 보기로 흐름을 망치지 않는 적정 거리감, 호감 신호를 읽고 다가가는 현실 타임라인을 제시하세요.',
            };
            const targetMissingNotice = !targetSaju
                ? '\n[짝사랑 상대 생년월일 미입력 안내]\n상대방 생년월일이 입력되지 않았으므로 상대의 사주 원국이나 일주를 임의로 지어내지 마십시오. 대신 본인 원국의 배우자궁(일지)·관성/재성·도화 기질과 상대의 성향/MBTI를 중심으로 현실적인 호감 흐름과 접근 전략을 깊이 있게 서술하세요.\n'
                : '';

            let userQuery = `${getTemporalAnchorBlock()}

[본인 정보]
이름: ${name || '본인'}
성별: ${gender === 'male' ? '남성' : '여성'}
MBTI: ${formatMbtiForPrompt(mbti)}
[본인 사주]
${myRichSaju}

[상대방 정보]
이름: ${targetName || '상대방'}
성별: ${targetGender === 'male' ? '남성' : '여성'}
MBTI: ${formatMbtiForPrompt(targetMbti)}
[상대방 사주]
${targetRichSaju}
${reunionContext}${targetMissingNotice}
[요청 서비스 유형]: ${type}
[유형별 핵심 분석 초점]: ${typeSpecificGuideMap[type] || typeSpecificGuideMap.couple}
[필수 출력 필드별 작성 템플릿 - 단문 작성 절대 금지, 모든 필드 다문단 심층 작성]
0. summary: 두 사람(또는 짝사랑 흐름)의 궁합 핵심을 총평하는 400~520자(2문단 \\n\\n) 정밀 요약.
1. sajuCompatibility.dayMasterRelation (일간 합충):
   - 반드시 다음 3단락 포맷(\\n\\n 구분)으로 작성하고 총 550~700자 채우세요.
   - [잘 맞는 부분]: 두 사람 일간(日干) 또는 본인 배우자궁 기운의 강점과 명리학적 이유 (220자 이상)
   - [안 맞는 부분]: 일간 합충·감정 속도 차이 및 마찰 원인 (220자 이상)
   - [실전 행동 지침]: 현실 연애에서 서로 조심해야 할 말투와 대처법 (120자 이상)

2. sajuCompatibility.fiveElementHarmony (오행 조화):
   - 반드시 다음 3단락 포맷(\\n\\n 구분)으로 작성하고 총 550~700자 채우세요.
   - [상생 시너지]: 오행(木火土金水) 배치가 만들어내는 긍정적 기운 (220자 이상)
   - [상극 마찰 요인]: 오행 결핍/과다로 인해 현실에서 부딪히는 장면 (220자 이상)
   - [오행 보완책]: 기운의 불균형을 극복하기 위한 데이트·생활 처방 (120자 이상)

3. sajuCompatibility.specialStars (특수 신살 및 기운):
   - 반드시 다음 3단락 포맷(\\n\\n 구분)으로 작성하고 총 550~700자 채우세요.
   - [길살 작용]: 도화살, 홍염살, 천을귀인 등 호감과 끌림의 신살 작용 (220자 이상)
   - [흉살 마찰]: 원진살, 귀문관살, 백호살 등 오해와 예민함을 부르는 작용 (220자 이상)
   - [신살 균형 수칙]: 부정적 영향을 줄이고 끌림만 살리는 실천법 (120자 이상)

4. sajuCompatibility.hiddenConflicts (내재된 잠재 갈등):
   - 반드시 다음 3단락 포맷(\\n\\n 구분)으로 작성하고 총 550~700자 채우세요.
   - [잠재 사주 마찰]: 겉으로 티 나지 않는 원국과 성격적 이면 (220자 이상)
   - [위기 발생 순간]: 관계가 깊어질수록 갑작스럽게 터지는 갈등 장면 (220자 이상)
   - [갈등 예방 수칙]: 위기를 미리 막는 대화 기준과 거리 조절법 (120자 이상)

5. timingForecast (인연의 시간적 변화 흐름):
   - sixMonths, oneYear, threeYears 각각 **450~600자(2~3문단 \\n\\n)**로 서술하세요.
   - 각 항목마다 (1) 해당 시기 사주 세운·대운 기운의 냉정한 변화 예측(230자 이상) + (2) 시기별 구체적 행동 지침과 따뜻한 조언(220자 이상)을 결합하여 작성하십시오.

6. mbtiStrategy (MBTI · 기질 관계소통 매뉴얼):
   - myApproach (나의 접근법), partnerApproach (상대 공략법), conflictResolution (갈등 해소법) 각각 **450~600자(2~3문단 \\n\\n)**로 서술하세요.
   - 내 성향 약점을 상대 성향과 직접 연결하고, 실제 메신저/대화/갈등 화해 문장 예시까지 구체적으로 제시하십시오.

7. specialSection (유형별 특화 솔루션):
   - 향후 시기별 흐름과 행동 기준("향후 2~3개월 내...", "올해 하반기에는...")을 선제시하고 **600~800자(3문단 \\n\\n)**로 종합 제언과 따뜻한 응원을 서술하십시오.

${buildPairFactualLockBlock({
    mySaju,
    myMbti: mbti,
    myName: name,
    partnerSaju: targetSaju,
    partnerMbti: targetMbti,
    partnerName: targetName,
})}`;

            let receiptReleased = false;
            const safeReleaseReceipt = async () => {
                if (receiptReleased) return;
                receiptReleased = true;
                await releaseServiceReceipt(supabaseForRelease, receiptToRelease);
            };

            const stream = await streamObjectWithFallback({
                locale: getRequestLocale(req, body),
                schema: loveSajuSchema,
                system: STATIC_LOVE_SAJU_SYSTEM_PROMPT,
                prompt: userQuery,
                label: `love-saju:${type}`,
                onFailure: safeReleaseReceipt,
            });
            return wrapResponseWithFactualGuard(
                new Response(stream, {
                    status: 200,
                    headers: { ...responseHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
                }),
                !targetSaju && !targetMbti ? { expectedSingleMbti: mbti } : {}
            );
    } catch (error: any) {
        await releaseServiceReceipt(supabaseForRelease, receiptToRelease);
        console.error('Love Saju API Error:', error);
        return new Response(JSON.stringify({ error: '연애 사주 분석 중 오류가 발생했습니다.' }), { 
            status: 500, 
            headers: responseHeaders 
        });
    }
};
