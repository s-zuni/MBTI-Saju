import { z } from 'zod';
import { getPreciseSajuData, SajuInputError } from './_utils/saju';
import { handleCors, getCorsHeaders } from './_utils/cors';
import {
    BASE_SYSTEM_PROMPT,
    getTemporalAnchorBlock,
    formatMbtiForPrompt,
    buildSingleFactualLockBlock,
    wrapResponseWithFactualGuard,
    streamObjectWithFallback,
} from './_utils/ai-provider';
import { authenticateUser, releaseServiceReceipt } from './_utils/auth';
import { getRequestLocale } from './_utils/locale';

export const config = {
    runtime: 'edge',
};

const STATIC_DAILY_RELATIONSHIP_SYSTEM_PROMPT = `
${BASE_SYSTEM_PROMPT}

사용자(A)와 여러 명의 파트너(B, C, D...) 사이의 '오늘의 기운'을 냉철하고 객관적으로 분석합니다.
        
[분석 지침]
1. 각 파트너별로 오늘 하루의 궁합 점수(0~100)와 실용적인 한 줄 행동 솔루션을 제공하세요.
2. 뻔한 감성적 위로나 추상적 칭찬은 배제하고, 사주의 오늘 기운 팩트와 파트너/사용자의 MBTI 성향이 맞물린 매우 구체적인 대처법/행동 가이드를 제시하세요.
3. 절대적 금지 사항 (CRITICAL): 답변 어디에도 마크다운 강조 기호인 별표 두 개(**), __, # 및 이모지/이모티콘을 절대 사용하지 말고 글머리표(-)와 담백한 문장만 사용하세요.`;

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

    // 데일리 인연 궁합 단건 결제 티켓 검증 및 Rate Limit
    const authResult = await authenticateUser(req, {
        serviceType: 'COMPATIBILITY',
        allowedServiceTypes: ['COMPATIBILITY', 'RELATIONSHIP_ADD'],
        requirePaymentReceipt: true,
        allowAnonymous: true,
    });
    if (authResult.errorResponse) {
        return authResult.errorResponse;
    }

    try {
        const body = await req.json();
        const { myProfile, partners } = body;

        if (!myProfile || !partners || !Array.isArray(partners)) {
            await releaseServiceReceipt(authResult.supabaseAdmin, authResult.receiptToken);
            return new Response(JSON.stringify({ error: 'Invalid input. myProfile and partners array are required.' }), { 
                status: 400, 
                headers: responseHeaders 
            });
        }

        // AI Key checking is now handled centrally in ai-provider.ts

        let mySaju;
        let partnersData: any[];
        try {
            mySaju = getPreciseSajuData({ birthDate: myProfile.birthDate, birthTime: myProfile.birthTime, gender: myProfile.gender });
            partnersData = partners.map((p: any) => {
                const pSaju = getPreciseSajuData({ birthDate: p.birthDate, birthTime: p.birthTime, gender: p.gender });
                return {
                    id: p.id,
                    name: p.name,
                    relation: p.relation,
                    mbti: formatMbtiForPrompt(p.mbti),
                    saju: {
                        dayMaster: `${pSaju.dayMaster.korean}(${pSaju.dayMaster.chinese})`,
                        dayPillar: `${pSaju.ganZhi.day}(${pSaju.ganZhiHanja.day})`,
                        elements: pSaju.elementRatio,
                        elementCounts: pSaju.elements,
                    }
                };
            });
        } catch (err: any) {
            await releaseServiceReceipt(authResult.supabaseAdmin, authResult.receiptToken);
            const message = err instanceof SajuInputError ? err.message : '생년월일시를 정확히 입력해 주세요.';
            return new Response(JSON.stringify({ error: message }), {
                status: 400,
                headers: responseHeaders,
            });
        }

        const kstToday = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const todaySaju = getPreciseSajuData({ birthDate: kstToday, birthTime: '12:00', gender: 'male' });
        const myLockBlock = buildSingleFactualLockBlock({
            saju: mySaju,
            mbti: myProfile.mbti,
            name: myProfile.name || '사용자(A)',
        });

        const userQuery = `${getTemporalAnchorBlock()}

${myLockBlock}

오늘 KST 일자: ${kstToday} / 오늘 일진(日柱): ${todaySaju.ganZhi.day}(${todaySaju.ganZhiHanja.day})
파트너 리스트: ${JSON.stringify(partnersData)}

[사실 데이터 고정 주의]
- 사용자(A)와 각 파트너(B, C...)의 MBTI와 일간/일주/오행 데이터를 절대 뒤바꾸지 말고 제공된 값 그대로 해석하십시오.`;

        let receiptReleased = false;
        const safeReleaseReceipt = async () => {
            if (receiptReleased) return;
            receiptReleased = true;
            await releaseServiceReceipt(authResult.supabaseAdmin, authResult.receiptToken);
        };

        const stream = await streamObjectWithFallback({
            locale: getRequestLocale(req, body),
            schema: z.object({
                results: z.array(z.object({
                    id: z.string(),
                    score: z.number(),
                    msg: z.string()
                }))
            }),
            system: STATIC_DAILY_RELATIONSHIP_SYSTEM_PROMPT,
            prompt: userQuery,
            label: 'daily_relationship',
            onFailure: safeReleaseReceipt,
        });
        return wrapResponseWithFactualGuard(
            new Response(stream, {
                status: 200,
                headers: { ...responseHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
            }),
            {}
        );
    } catch (error: any) {
        await releaseServiceReceipt(authResult.supabaseAdmin, authResult.receiptToken);
        console.error('Daily Relationship API Error:', error);
        return new Response(JSON.stringify({ error: '궁합 분석 중 오류가 발생했습니다.' }), { 
            status: 500, 
            headers: responseHeaders 
        });
    }
};
