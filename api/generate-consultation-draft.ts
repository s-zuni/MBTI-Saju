import { handleCors, getCorsHeaders } from './_utils/cors';
import { authenticateUser, getSupabaseAdmin } from './_utils/auth';
import {
    constantTimeEqual,
    escapeTgHtml,
    generateAndSaveKakaoDraft,
    generateConsultationDraftText,
    notifyAdminTelegram,
} from './_utils/kakao-draft';

export const config = {
    runtime: 'edge',
};

/**
 * POST /api/generate-consultation-draft
 * 관리자 전용 AI 답변 초안 생성 엔드포인트.
 *
 * - generate-deep-report.ts 와 동일한 admin 인증 패턴 사용
 * - 선택적으로 CONSULT_WEBHOOK_SECRET 환경변수가 설정된 경우 x-consult-secret 헤더로 서버/텔레그램 봇 호출 허용 (미설정 시 비활성)
 * - send_telegram: true 지정 시 생성된 초안을 관리자 텔레그램으로도 전송
 * - 생성된 초안을 consultation_questions / kakao_consultations 의 ai_draft_answer에 저장 후 반환
 * - AI → 사용자 직접 발송 경로 없음 (초안만 반환, 관리자가 수정 후 별도 전송)
 */
export default async function handler(req: Request) {
    const corsResult = handleCors(req);
    if (corsResult) return corsResult;

    const reqCorsHeaders = getCorsHeaders(req);

    if (req.method !== 'POST') {
        return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
            status: 405,
            headers: reqCorsHeaders,
        });
    }

    // 인증: (1) 선택적 서버 시크릿(x-consult-secret) 또는 (2) 관리자 JWT
    let supabaseAdmin: ReturnType<typeof getSupabaseAdmin>;
    const configuredSecret = process.env.CONSULT_WEBHOOK_SECRET?.trim() || '';
    const providedSecret = req.headers.get('x-consult-secret')?.trim() || '';
    const authorizedBySecret = Boolean(configuredSecret && providedSecret && constantTimeEqual(configuredSecret, providedSecret));

    if (authorizedBySecret) {
        supabaseAdmin = getSupabaseAdmin();
    } else {
        const authResult = await authenticateUser(req, { allowAnonymous: false });
        if (authResult.errorResponse) return authResult.errorResponse;
        supabaseAdmin = authResult.supabaseAdmin;

        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('role')
            .eq('id', authResult.user!.id)
            .maybeSingle();

        if (profile?.role !== 'admin') {
            return new Response(JSON.stringify({ error: '관리자 권한이 필요합니다.' }), {
                status: 403,
                headers: reqCorsHeaders,
            });
        }
    }

    try {
        const body = await req.json();
        const { question_id, kakao_consultation_id, send_telegram } = body;

        if (!question_id && !kakao_consultation_id) {
            return new Response(JSON.stringify({ error: 'question_id 또는 kakao_consultation_id가 필요합니다.' }), {
                status: 400,
                headers: reqCorsHeaders,
            });
        }

        let draftText = '';

        if (kakao_consultation_id) {
            const { draft, row } = await generateAndSaveKakaoDraft(supabaseAdmin, kakao_consultation_id);
            draftText = draft;

            if (send_telegram) {
                const tgMsg = [
                    `✨ <b>[카톡 상담 AI 초안 완료]</b> <code>${escapeTgHtml(row.receipt_code)}</code>`,
                    `내담자: ${escapeTgHtml(row.customer_name)} (${escapeTgHtml(row.mbti || '-')} / ${escapeTgHtml(row.birth_date || '-')})`,
                    '',
                    `<b>[질문]</b>\n${escapeTgHtml(String(row.question_text || '').slice(0, 600))}`,
                    '',
                    `<b>[AI 답변 초안 — 검토 후 카톡에 붙여넣기]</b>\n${escapeTgHtml(draftText)}`,
                ].join('\n');
                await notifyAdminTelegram(tgMsg);
            }
        } else {
            const { data: webQuestion, error: questionError } = await supabaseAdmin
                .from('consultation_questions')
                .select(`
                    id,
                    question_text,
                    user_id,
                    profiles:user_id (
                        name,
                        mbti,
                        birth_date,
                        birth_time,
                        gender
                    )
                `)
                .eq('id', question_id)
                .single();

            if (questionError || !webQuestion) {
                return new Response(JSON.stringify({ error: '해당 질문을 찾을 수 없습니다.' }), {
                    status: 404,
                    headers: reqCorsHeaders,
                });
            }

            const profile_data = (Array.isArray(webQuestion.profiles)
                ? webQuestion.profiles[0]
                : webQuestion.profiles) ?? null;

            draftText = await generateConsultationDraftText(webQuestion.question_text, profile_data);

            const { error: updateError } = await supabaseAdmin
                .from('consultation_questions')
                .update({ ai_draft_answer: draftText })
                .eq('id', question_id);

            if (updateError) {
                console.error('[generate-consultation-draft] DB update error:', updateError);
            }
        }

        return new Response(
            JSON.stringify({
                success: true,
                draft: draftText,
                question_id: question_id || null,
                kakao_consultation_id: kakao_consultation_id || null,
            }),
            {
                status: 200,
                headers: { ...reqCorsHeaders, 'Content-Type': 'application/json' },
            }
        );
    } catch (error: any) {
        console.error('[generate-consultation-draft] Error:', error);
        return new Response(
            JSON.stringify({ error: error.message || 'AI 초안 생성 중 오류가 발생했습니다.' }),
            { status: 500, headers: reqCorsHeaders }
        );
    }
}

