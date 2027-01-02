import { handleCors, getCorsHeaders } from './_utils/cors';
import { getSupabaseAdmin } from './_utils/auth';
import { checkRateLimit, createRateLimitEdgeResponse, getClientIp } from './_utils/rate-limit';
import { notifyAdminTelegram, escapeTgHtml } from './_utils/kakao-draft';
import {
    KAKAO_CONSULT_PRODUCTS,
    KAKAO_CONSULT_RESPONSE_TEXT,
    KakaoConsultProductId,
    buildDepositGuide,
} from '../src/config/kakaoConsult';
import { YEAR_END_EVENT, isYearEndEventActive, normalizePromoCode } from '../src/config/eventConfig';

export const config = {
    runtime: 'edge',
};

const VALID_MBTI = new Set([
    'ISTJ', 'ISFJ', 'INFJ', 'INTJ',
    'ISTP', 'ISFP', 'INFP', 'INTP',
    'ESTP', 'ESFP', 'ENFP', 'ENTP',
    'ESTJ', 'ESFJ', 'ENFJ', 'ENTJ',
]);

/** 시진 구간('09:00-11:00', '23:30~01:30' 등)을 보존해 DST 오보정을 막고 단일 시각('HH:MM')은 그대로 허용한다. */
function normalizeBirthTime(raw: unknown): string | null {
    const s = String(raw || '').trim();
    if (!s || s === 'unknown' || s.includes('모름') || s.includes('미상')) return null;
    if (/^\d{1,2}:\d{2}$/.test(s)) return s;
    const range = s.match(/^(\d{1,2}:\d{2})\s*[-~]\s*(\d{1,2}:\d{2})$/);
    if (range) return `${range[1]}-${range[2]}`;
    const sijin = s.match(/^([자축인묘진사오미신유술해])시/);
    if (sijin) return s.slice(0, 40);
    return null;
}

/** KST 오늘 날짜 기준 접수번호(KMMDD-XX). */
async function nextReceiptCode(supabaseAdmin: ReturnType<typeof getSupabaseAdmin>): Promise<string> {
    const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const mm = String(nowKst.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(nowKst.getUTCDate()).padStart(2, '0');
    const prefix = `K${mm}${dd}-`;
    const yyyy = nowKst.getUTCFullYear();
    const dayStartIso = new Date(`${yyyy}-${mm}-${dd}T00:00:00+09:00`).toISOString();

    const { data } = await supabaseAdmin
        .from('kakao_consultations')
        .select('receipt_code')
        .like('receipt_code', `${prefix}%`)
        .gte('created_at', dayStartIso);

    const max = (data || []).reduce((acc, row: any) => {
        const n = Number(String(row.receipt_code || '').split('-')[1]) || 0;
        return Math.max(acc, n);
    }, 0);
    return `${prefix}${String(max + 1).padStart(2, '0')}`;
}

/**
 * POST /api/submit-kakao-consultation
 * 비회원 카카오톡 1:1 상담 온라인 접수 엔드포인트.
 *
 * - 회원가입/로그인 불필요 (IP Rate Limit 적용)
 * - 금액·할인코드·접수번호는 모두 서버에서 검증/계산
 * - 접수 완료 시 입금 안내문을 반환하고, 설정된 경우 관리자 텔레그램으로 즉시 알림 발송
 */
export default async function handler(req: Request) {
    const corsResult = handleCors(req);
    if (corsResult) return corsResult;

    const reqCorsHeaders = getCorsHeaders(req);
    const jsonHeaders = { ...reqCorsHeaders, 'Content-Type': 'application/json' };

    if (req.method !== 'POST') {
        return new Response(JSON.stringify({ success: false, error: 'Method Not Allowed' }), {
            status: 405,
            headers: jsonHeaders,
        });
    }

    let supabaseAdmin: ReturnType<typeof getSupabaseAdmin>;
    try {
        supabaseAdmin = getSupabaseAdmin();
    } catch (e: any) {
        console.error('[submit-kakao-consultation] Supabase init error:', e);
        return new Response(JSON.stringify({ success: false, error: '서버 설정 오류입니다.' }), {
            status: 500,
            headers: jsonHeaders,
        });
    }

    const rl = await checkRateLimit(supabaseAdmin, {
        key: `kakao_intake:ip:${getClientIp(req)}`,
        limit: 5,
        windowSeconds: 600,
    });
    if (!rl.allowed) {
        return createRateLimitEdgeResponse(req, rl.retryAfter);
    }

    try {
        const body = await req.json();
        const productRaw = String(body?.product || 'single').trim();
        if (productRaw !== 'single' && productRaw !== 'triple') {
            return new Response(JSON.stringify({ success: false, error: '올바른 상담 상품을 선택해 주세요.' }), {
                status: 400,
                headers: jsonHeaders,
            });
        }
        const productId: KakaoConsultProductId = productRaw;
        const product = KAKAO_CONSULT_PRODUCTS[productId];

        const customerName = String(body?.customer_name || '').trim();
        if (!customerName || customerName.length > 40) {
            return new Response(JSON.stringify({ success: false, error: '이름을 1~40자로 입력해 주세요.' }), {
                status: 400,
                headers: jsonHeaders,
            });
        }

        const questionText = String(body?.question_text || '').trim();
        if (questionText.length < 10) {
            return new Response(JSON.stringify({ success: false, error: '고민 내용을 최소 10자 이상 입력해 주세요.' }), {
                status: 400,
                headers: jsonHeaders,
            });
        }
        if (questionText.length > 6000) {
            return new Response(JSON.stringify({ success: false, error: '고민 내용은 6,000자 이내로 입력해 주세요.' }), {
                status: 400,
                headers: jsonHeaders,
            });
        }

        const kakaoNickname = String(body?.kakao_nickname || '').trim().slice(0, 60) || null;
        const depositorName = String(body?.depositor_name || customerName).trim().slice(0, 60) || customerName;

        const birthDateRaw = String(body?.birth_date || '').trim();
        const birthDate = /^\d{4}-\d{2}-\d{2}$/.test(birthDateRaw) ? birthDateRaw : null;
        const birthTime = normalizeBirthTime(body?.birth_time);
        const isLunar = Boolean(body?.is_lunar);

        const genderRaw = String(body?.gender || '').trim();
        const gender = genderRaw === 'male' || genderRaw === 'female' ? genderRaw : null;

        const mbtiRaw = String(body?.mbti || '').trim().toUpperCase();
        const mbti = VALID_MBTI.has(mbtiRaw) ? mbtiRaw : null;

        // 할인코드 서버 검증 (클라이언트 금액은 절대 신뢰하지 않음)
        const requestedPromo = normalizePromoCode(body?.promo_code);
        let appliedPromoCode: string | null = null;
        let finalPrice = product.price;

        if (requestedPromo) {
            if (!isYearEndEventActive()) {
                return new Response(JSON.stringify({ success: false, error: '현재 종료된 이벤트 할인코드입니다.' }), {
                    status: 400,
                    headers: jsonHeaders,
                });
            }
            const { data: coupon, error: couponErr } = await supabaseAdmin
                .from('promo_coupons')
                .select('code, event_id, expires_at, kakao_consult_used_at')
                .eq('code', requestedPromo)
                .maybeSingle();

            if (couponErr || !coupon) {
                return new Response(JSON.stringify({ success: false, error: '존재하지 않는 할인코드입니다.' }), {
                    status: 400,
                    headers: jsonHeaders,
                });
            }
            const eventIdStr = String(coupon.event_id || '');
            if (eventIdStr !== YEAR_END_EVENT.id && !eventIdStr.startsWith('admin_')) {
                return new Response(JSON.stringify({ success: false, error: '이 이벤트에서 사용할 수 없는 할인코드입니다.' }), {
                    status: 400,
                    headers: jsonHeaders,
                });
            }
            if (new Date(coupon.expires_at).getTime() <= Date.now()) {
                return new Response(JSON.stringify({ success: false, error: '만료된 할인코드입니다.' }), {
                    status: 400,
                    headers: jsonHeaders,
                });
            }
            if (coupon.kakao_consult_used_at) {
                return new Response(JSON.stringify({ success: false, error: '이미 상담에 사용된 할인코드입니다.' }), {
                    status: 409,
                    headers: jsonHeaders,
                });
            }
            appliedPromoCode = coupon.code;
            finalPrice = YEAR_END_EVENT.kakaoEventPrices[productId];
        }

        // 접수 행 INSERT (접수번호 충돌 시 최대 5회 재시도)
        let inserted: any = null;
        let lastInsertError: any = null;
        for (let attempt = 0; attempt < 5; attempt++) {
            const receiptCode = await nextReceiptCode(supabaseAdmin);
            const payload: Record<string, unknown> = {
                receipt_code: receiptCode,
                product: productId,
                price_paid: finalPrice,
                payment_method: 'bank_transfer',
                payment_status: 'awaiting',
                depositor_name: depositorName,
                customer_name: customerName,
                kakao_nickname: kakaoNickname,
                birth_date: birthDate,
                birth_time: birthTime,
                is_lunar: isLunar,
                gender,
                mbti,
                question_text: questionText,
                status: 'pending',
                memo: '온라인 비회원 폼 접수',
                ...(appliedPromoCode ? { promo_code: appliedPromoCode } : {}),
            };
            const { data, error } = await supabaseAdmin
                .from('kakao_consultations')
                .insert(payload)
                .select('id, receipt_code')
                .single();

            if (!error && data) {
                inserted = data;
                break;
            }
            lastInsertError = error;
            if (error?.code !== '23505') break;
        }

        if (!inserted) {
            console.error('[submit-kakao-consultation] insert error:', lastInsertError);
            return new Response(JSON.stringify({ success: false, error: '접수 저장 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }), {
                status: 500,
                headers: jsonHeaders,
            });
        }

        // 접수 행이 생성된 뒤 쿠폰을 원자적으로 소진(실패 시 접수 행 롤백)
        if (appliedPromoCode) {
            const nowIso = new Date().toISOString();
            const { data: claimed, error: claimErr } = await supabaseAdmin
                .from('promo_coupons')
                .update({
                    kakao_consult_used_at: nowIso,
                    kakao_receipt_code: inserted.receipt_code,
                })
                .eq('code', appliedPromoCode)
                .is('kakao_consult_used_at', null)
                .gt('expires_at', nowIso)
                .select('code')
                .maybeSingle();

            if (claimErr || !claimed) {
                await supabaseAdmin.from('kakao_consultations').delete().eq('id', inserted.id);
                return new Response(JSON.stringify({ success: false, error: '이미 사용되었거나 소진 처리에 실패한 할인코드입니다.' }), {
                    status: 409,
                    headers: jsonHeaders,
                });
            }
        }

        const depositGuide = buildDepositGuide(inserted.receipt_code, productId, {
            promoCode: appliedPromoCode,
            customPrice: finalPrice,
        });

        // 관리자 텔레그램 알림 (설정되어 있을 때만 발송, 실패해도 접수는 정상 유지)
        const tgLines = [
            `📩 <b>[새 카톡 상담 온라인 접수]</b> <code>${escapeTgHtml(inserted.receipt_code)}</code>`,
            `상품: ${escapeTgHtml(product.name)} · <b>${finalPrice.toLocaleString()}원</b>${appliedPromoCode ? ` (할인코드 ${escapeTgHtml(appliedPromoCode)})` : ''}`,
            `입금자명: ${escapeTgHtml(depositorName)} | 이름: ${escapeTgHtml(customerName)}${kakaoNickname ? ` (${escapeTgHtml(kakaoNickname)})` : ''}`,
            `사주: ${escapeTgHtml(birthDate || '미입력')} ${escapeTgHtml(birthTime || '')} ${isLunar ? '(음)' : '(양)'} · ${escapeTgHtml(gender || '-')} · ${escapeTgHtml(mbti || '-')}`,
            '',
            `<b>질문:</b>\n${escapeTgHtml(questionText.slice(0, 700))}${questionText.length > 700 ? '…' : ''}`,
            '',
            `입금 확인 후 <code>/paid ${escapeTgHtml(inserted.receipt_code)}</code> 또는 어드민에서 [입금확인]을 누르면 AI 초안이 자동 생성됩니다.`,
        ];
        await notifyAdminTelegram(tgLines.join('\n'));

        return new Response(
            JSON.stringify({
                success: true,
                receipt_code: inserted.receipt_code,
                product: productId,
                product_name: product.name,
                final_price: finalPrice,
                promo_code: appliedPromoCode,
                deposit_guide: depositGuide,
                response_text: KAKAO_CONSULT_RESPONSE_TEXT,
            }),
            { status: 200, headers: jsonHeaders }
        );
    } catch (e: any) {
        console.error('[submit-kakao-consultation] unexpected error:', e);
        return new Response(JSON.stringify({ success: false, error: '접수 처리 중 오류가 발생했습니다.' }), {
            status: 500,
            headers: jsonHeaders,
        });
    }
}
