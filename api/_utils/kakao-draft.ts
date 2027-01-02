import { generateText } from 'ai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAIProvider, getModelCallOptions, isRetryableAIError, BASE_SYSTEM_PROMPT } from './ai-provider';
import { getPreciseSajuData, buildRichSajuContext } from './saju';

export interface ConsultationProfileData {
    name?: string | null;
    mbti?: string | null;
    birth_date?: string | null;
    birth_time?: string | null;
    gender?: string | null;
    is_lunar?: boolean | null;
}

/**
 * 사주 원국(결정적 계산) + MBTI + 질문을 조합해 유료 상담 답변 초안을 생성한다.
 * api/generate-consultation-draft.ts 및 향후 자동화 훅에서 공용으로 사용한다.
 */
export async function generateConsultationDraftText(
    questionText: string,
    profileData: ConsultationProfileData | null
): Promise<string> {
    let sajuContext = '사주 정보 없음 (생년월일 미등록)';
    if (profileData?.birth_date) {
        try {
            const saju = getPreciseSajuData({
                birthDate: profileData.birth_date,
                birthTime: profileData.birth_time || undefined,
                gender: profileData.gender ?? undefined,
                isLunar: !!profileData.is_lunar,
            });
            sajuContext = buildRichSajuContext(saju);
        } catch (e) {
            console.error('[kakao-draft] Saju calculation error:', e);
        }
    }

    // BASE_SYSTEM_PROMPT를 정적 접두사로 사용 (prompt caching 최적화)
    const systemPrompt = `${BASE_SYSTEM_PROMPT}

당신은 지금 관리자로서 유료 상담 고객에게 보낼 답변 초안을 작성하고 있습니다.

[답변 작성 지침]
1. 내담자의 사주 원국과 MBTI를 반드시 결합하여 분석하라.
2. 질문에 직접적으로 답하되, 사주·MBTI 데이터를 근거로 구체적인 조언을 제시하라.
3. 담담하고 실용적인 톤으로 작성하라. 감성적 위로나 막연한 칭찬은 금지한다.
4. 분량: 500~1,000자 내외 (관리자가 추후 수정 가능한 초안이므로 핵심 포인트 중심으로).
5. 마크다운 기호(**bold**, ## 등) 사용 금지. 일반 텍스트로 작성.
6. 마지막에 "이 내용은 AI가 생성한 초안입니다. 관리자가 검토 후 수정하여 전달됩니다."와 같은 AI 생성 안내는 넣지 마라 (관리자 내부용이므로).`;

    const userPrompt = `[내담자 정보]
이름: ${profileData?.name || '이름 미등록'}
MBTI: ${profileData?.mbti || '미등록'}
성별: ${profileData?.gender || '미등록'}
생년월일시: ${profileData?.birth_date || '미등록'} ${profileData?.birth_time || ''}

[System Context: Deterministic Saju Data]
${sajuContext}

[내담자 질문]
${questionText}

위 내담자의 질문에 대한 전문가 상담 답변 초안을 작성해주세요.`;

    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
        try {
            const providerInfo = getAIProvider(attempt);
            const result = await generateText({
                model: providerInfo.model,
                system: systemPrompt,
                prompt: userPrompt,
                ...getModelCallOptions(providerInfo, undefined, 'consultation-draft'),
                maxRetries: 0,
                maxOutputTokens: 3072,
            });
            if (result.text && result.text.trim().length > 0) {
                return result.text;
            }
        } catch (error) {
            lastError = error;
            if (!isRetryableAIError(error)) break;
        }
    }

    throw lastError || new Error('AI 초안 생성에 실패했습니다.');
}

/**
 * kakao_consultations 1건의 AI 답변 초안을 생성하고 DB에 저장한다.
 */
export async function generateAndSaveKakaoDraft(
    supabaseAdmin: SupabaseClient,
    kakaoConsultationId: string
): Promise<{ draft: string; row: any }> {
    const { data: row, error: rowError } = await supabaseAdmin
        .from('kakao_consultations')
        .select('id, receipt_code, product, price_paid, payment_status, question_text, customer_name, kakao_nickname, mbti, birth_date, birth_time, is_lunar, gender')
        .eq('id', kakaoConsultationId)
        .single();

    if (rowError || !row) {
        throw new Error('해당 카톡 접수 건을 찾을 수 없습니다.');
    }

    const draft = await generateConsultationDraftText(row.question_text, {
        name: row.customer_name,
        mbti: row.mbti,
        birth_date: row.birth_date,
        birth_time: row.birth_time,
        gender: row.gender,
        is_lunar: row.is_lunar,
    });

    const { error: updateError } = await supabaseAdmin
        .from('kakao_consultations')
        .update({ ai_draft_answer: draft })
        .eq('id', kakaoConsultationId);

    if (updateError) {
        console.error('[kakao-draft] DB update error:', updateError);
    }

    return { draft, row };
}

/** HTML 특수문자 이스케이프 (Telegram parse_mode=HTML 용) */
export function escapeTgHtml(input: unknown): string {
    return String(input ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * 관리자 텔레그램으로 메시지를 발송한다.
 * TELEGRAM_BOT_TOKEN 또는 TELEGRAM_CHAT_ID가 없으면 오류 없이 false 반환.
 */
export async function notifyAdminTelegram(text: string): Promise<boolean> {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
    if (!token || !chatId) {
        return false;
    }

    const chunks: string[] = [];
    const maxLen = 3800;
    if (text.length <= maxLen) {
        chunks.push(text);
    } else {
        for (let i = 0; i < text.length; i += maxLen) {
            chunks.push(text.slice(i, i + maxLen));
        }
    }

    try {
        let ok = true;
        for (const chunk of chunks) {
            const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chat_id: chatId,
                    text: chunk,
                    parse_mode: chunks.length === 1 ? 'HTML' : undefined,
                    disable_web_page_preview: true,
                }),
            });
            if (!res.ok) ok = false;
        }
        return ok;
    } catch (e) {
        console.error('[kakao-draft] Telegram notify error:', e);
        return false;
    }
}

/** Edge/Node 공용 상수 시간 문자열 비교 (타이밍 공격 방지) */
export function constantTimeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}
