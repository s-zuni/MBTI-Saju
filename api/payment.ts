import crypto from 'crypto';
import { SupabaseClient } from '@supabase/supabase-js';
import { setNodeCorsHeaders } from './_utils/cors';
import { extractBearerToken, getSupabaseAdmin, SERVICE_COSTS } from './_utils/auth';
import { enforceNodeRateLimit, getClientIp } from './_utils/rate-limit';
import {
    DEEP_REPORT_SALE_PRICE,
    DEEP_REPORT_COUPLE_SALE_PRICE,
    DEEP_REPORT_TYPE_LABEL,
} from '../src/config/deepReportConfig';
import { REFUND_PERIOD_DAYS, SERVICE_NAMES } from '../src/config/creditConfig';
import {
    YEAR_END_EVENT,
    isYearEndEventActive,
    computePromoExpiresAt,
    normalizePromoCode,
} from '../src/config/eventConfig';

const PROMO_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generatePromoCode(): string {
    const bytes = crypto.randomBytes(8);
    let chars = '';
    for (let i = 0; i < 8; i++) {
        chars += PROMO_ALPHABET[bytes[i]! % PROMO_ALPHABET.length];
    }
    return `NY27-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export interface IssuedPromoPass {
    code: string;
    expiresAt: string;
    eventId: string;
    deepReportUsed: boolean;
    kakaoConsultUsed: boolean;
}

async function issueOrFetchPromoCoupon(
    supabaseAdmin: SupabaseClient,
    params: {
        orderId: string;
        serviceType: string;
        amount: number;
        userId?: string | null;
        customerName?: string | null;
    }
): Promise<IssuedPromoPass | null> {
    if (!isYearEndEventActive() || Number(params.amount) < YEAR_END_EVENT.eligibleAmount) {
        return null;
    }

    try {
        const { data: existing } = await supabaseAdmin
            .from('promo_coupons')
            .select('code, expires_at, event_id, deep_report_used_at, kakao_consult_used_at')
            .eq('source_order_id', params.orderId)
            .maybeSingle();

        if (existing?.code) {
            return {
                code: existing.code,
                expiresAt: existing.expires_at,
                eventId: existing.event_id,
                deepReportUsed: Boolean(existing.deep_report_used_at),
                kakaoConsultUsed: Boolean(existing.kakao_consult_used_at),
            };
        }

        const expiresAt = computePromoExpiresAt();
        for (let attempt = 0; attempt < 3; attempt++) {
            const code = generatePromoCode();
            const { data: inserted, error: insertError } = await supabaseAdmin
                .from('promo_coupons')
                .insert({
                    code,
                    event_id: YEAR_END_EVENT.id,
                    source_order_id: params.orderId,
                    source_service_type: params.serviceType,
                    user_id: params.userId || null,
                    customer_name: params.customerName || null,
                    expires_at: expiresAt,
                })
                .select('code, expires_at, event_id, deep_report_used_at, kakao_consult_used_at')
                .maybeSingle();

            if (!insertError && inserted?.code) {
                return {
                    code: inserted.code,
                    expiresAt: inserted.expires_at,
                    eventId: inserted.event_id,
                    deepReportUsed: Boolean(inserted.deep_report_used_at),
                    kakaoConsultUsed: Boolean(inserted.kakao_consult_used_at),
                };
            }

            // 동시 요청으로 source_order_id 충돌이 난 경우 재조회
            const { data: raced } = await supabaseAdmin
                .from('promo_coupons')
                .select('code, expires_at, event_id, deep_report_used_at, kakao_consult_used_at')
                .eq('source_order_id', params.orderId)
                .maybeSingle();

            if (raced?.code) {
                return {
                    code: raced.code,
                    expiresAt: raced.expires_at,
                    eventId: raced.event_id,
                    deepReportUsed: Boolean(raced.deep_report_used_at),
                    kakaoConsultUsed: Boolean(raced.kakao_consult_used_at),
                };
            }
        }
    } catch (err) {
        console.warn('[issueOrFetchPromoCoupon] skipped due to error:', err);
    }

    return null;
}

async function validatePromoCoupon(
    supabaseAdmin: SupabaseClient,
    rawCode: string | null | undefined,
    target: 'deep_report' | 'kakao_consult' | 'any'
): Promise<{
    valid: boolean;
    reason?: string;
    coupon?: any;
    sourceOrder?: any;
}> {
    if (!isYearEndEventActive()) {
        return { valid: false, reason: '연말·새해 특별 이벤트 기간이 종료되었습니다.' };
    }

    const code = normalizePromoCode(rawCode);
    if (!code) {
        return { valid: false, reason: '유효한 할인코드를 입력해 주세요.' };
    }

    try {
        const { data: coupon, error: couponError } = await supabaseAdmin
            .from('promo_coupons')
            .select('*')
            .eq('code', code)
            .maybeSingle();

        if (couponError) {
            console.warn('[validatePromoCoupon] query error:', couponError.message);
            return { valid: false, reason: '할인코드 확인 중 오류가 발생했습니다.' };
        }

        if (!coupon) {
            return { valid: false, reason: '존재하지 않는 할인코드입니다. 990원 사주 결제 완료 후 발급된 코드를 확인해 주세요.' };
        }

        if (new Date(coupon.expires_at).getTime() <= Date.now()) {
            return { valid: false, reason: '유효기간(발급 후 72시간)이 만료되었거나 취소된 할인코드입니다.' };
        }

        if (coupon.source_order_id) {
            const { data: sourceOrder, error: orderError } = await supabaseAdmin
                .from('service_orders')
                .select('status, amount, service_type, customer_name')
                .eq('order_id', coupon.source_order_id)
                .maybeSingle();

            if (orderError || !sourceOrder) {
                return { valid: false, reason: '원 결제 주문 정보를 확인할 수 없습니다.' };
            }

            if (sourceOrder.status === 'refunded' || Number(sourceOrder.amount) < YEAR_END_EVENT.eligibleAmount) {
                return { valid: false, reason: '환불되었거나 이벤트 대상(990원 이상 결제)이 아닌 주문입니다.' };
            }

            if (target === 'deep_report' && coupon.deep_report_used_at) {
                return { valid: false, reason: '이 코드는 이미 3년 심층 리포트 특별가 할인에 사용되었습니다.' };
            }

            if (target === 'kakao_consult' && coupon.kakao_consult_used_at) {
                return { valid: false, reason: '이 코드는 이미 카카오톡 1:1 상담 반값 할인에 사용되었습니다.' };
            }

            return { valid: true, coupon, sourceOrder };
        }

        // source_order_id가 없는 쿠폰은 관리자가 직접 발급한 제휴/이벤트 쿠폰만 허용
        if (!String(coupon.event_id || '').startsWith('admin_')) {
            return { valid: false, reason: '유효하지 않은 할인코드입니다.' };
        }

        if (target === 'deep_report' && coupon.deep_report_used_at) {
            return { valid: false, reason: '이 코드는 이미 3년 심층 리포트 특별가 할인에 사용되었습니다.' };
        }

        if (target === 'kakao_consult' && coupon.kakao_consult_used_at) {
            return { valid: false, reason: '이 코드는 이미 카카오톡 1:1 상담 반값 할인에 사용되었습니다.' };
        }

        return { valid: true, coupon, sourceOrder: null };
    } catch (err) {
        console.warn('[validatePromoCoupon] error:', err);
        return { valid: false, reason: '할인코드 검증에 실패했습니다.' };
    }
}

const SORTED_SERVICE_KEYS = (Object.keys(SERVICE_COSTS) as Array<keyof typeof SERVICE_COSTS>).sort(
    (a, b) => b.length - a.length
);

function parseSingleServiceType(
    orderId: string,
    metadataServiceType?: string | null
): keyof typeof SERVICE_COSTS | null {
    if (metadataServiceType && metadataServiceType in SERVICE_COSTS) {
        return metadataServiceType as keyof typeof SERVICE_COSTS;
    }
    const upper = String(orderId || '').toUpperCase();
    for (const key of SORTED_SERVICE_KEYS) {
        if (upper.startsWith(`SVC_${key}_`) || upper.includes(key)) {
            return key;
        }
    }
    return null;
}

async function compensateTossCancel(encryptedSecretKey: string, paymentKey: string, reason: string) {
    try {
        const res = await fetch(new URL(`https://api.tosspayments.com/v1/payments/${encodeURIComponent(paymentKey)}/cancel`), {
            method: 'POST',
            body: JSON.stringify({ cancelReason: reason }),
            headers: {
                Authorization: encryptedSecretKey,
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) {
            const errText = await res.text().catch(() => '');
            console.error('[compensateTossCancel] failed HTTP', res.status, paymentKey, errText);
        }
    } catch (cancelErr) {
        console.error('[compensateTossCancel] failed:', cancelErr);
    }
}

type VercelRequest = any;
type VercelResponse = any;

function getTossAuthHeader(): string {
    const secretKey = process.env.TOSS_SECRET_KEY;
    if (!secretKey) {
        throw new Error('TOSS_SECRET_KEY is missing in server environment. Payment operation aborted.');
    }
    return 'Basic ' + Buffer.from(secretKey + ':').toString('base64');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
    setNodeCorsHeaders(res, req);
    
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST' && req.method !== 'GET') {
        return res.status(405).json({ message: 'Method Not Allowed' });
    }

    let supabaseAdmin: SupabaseClient | null = null;
    try {
        supabaseAdmin = getSupabaseAdmin();
    } catch {
        // 개별 핸들러에서 환경변수 누락을 처리함
    }
    const allowed = await enforceNodeRateLimit(supabaseAdmin, req, res, {
        scope: 'payment',
        limit: 20,
        windowSeconds: 60,
    });
    if (!allowed) return;

    const { action } = req.query;

    if (action === 'confirm') {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed. Use POST for confirmation.' });
        }
        return confirmPayment(req, res);
    } else if (action === 'cancel') {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed. Use POST for cancellation.' });
        }
        return cancelPayment(req, res);
    } else if (action === 'request_refund') {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed. Use POST for refund request.' });
        }
        return requestRefund(req, res);
    } else if (action === 'info') {
        return getPaymentInfo(req, res);
    } else if (action === 'validate_promo') {
        return handleValidatePromo(req, res);
    } else if (action === 'use_promo_kakao') {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed. Use POST.' });
        }
        return handleUsePromoKakao(req, res);
    } else if (action === 'admin_create_coupon') {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed. Use POST.' });
        }
        return handleAdminCreateCoupon(req, res);
    } else {
        return res.status(400).json({ success: false, message: 'Invalid action' });
    }
}

async function handleValidatePromo(req: VercelRequest, res: VercelResponse) {
    let supabaseAdmin: SupabaseClient;
    try {
        supabaseAdmin = getSupabaseAdmin();
    } catch (envError: any) {
        return res.status(500).json({ success: false, valid: false, message: envError.message });
    }

    const rawCode = (req.body?.code ?? req.query?.code) as string | undefined;
    const rawTarget = String((req.body?.target ?? req.query?.target ?? 'any')).trim();
    const target: 'deep_report' | 'kakao_consult' | 'any' =
        rawTarget === 'deep_report' || rawTarget === 'kakao_consult' ? rawTarget : 'any';

    const check = await validatePromoCoupon(supabaseAdmin, rawCode, target);
    if (!check.valid || !check.coupon) {
        return res.status(200).json({
            success: true,
            valid: false,
            message: check.reason || '유효하지 않은 할인코드입니다.',
        });
    }

    return res.status(200).json({
        success: true,
        valid: true,
        data: {
            code: check.coupon.code,
            expiresAt: check.coupon.expires_at,
            eventId: check.coupon.event_id,
            deepReportUsed: Boolean(check.coupon.deep_report_used_at),
            kakaoConsultUsed: Boolean(check.coupon.kakao_consult_used_at),
            deepReportPrice:
                typeof check.coupon.custom_deep_price === 'number' && check.coupon.custom_deep_price >= 9900
                    ? check.coupon.custom_deep_price
                    : YEAR_END_EVENT.deepReportEventPrice,
            coupleDeepReportPrice:
                typeof check.coupon.custom_deep_price === 'number' && check.coupon.custom_deep_price >= 9900
                    ? Math.min(DEEP_REPORT_COUPLE_SALE_PRICE, check.coupon.custom_deep_price + 10000)
                    : YEAR_END_EVENT.coupleDeepReportEventPrice,
            kakaoPrices: YEAR_END_EVENT.kakaoEventPrices,
            sourceServiceType: check.coupon.source_service_type,
            customerName: check.coupon.customer_name || check.sourceOrder?.customer_name || null,
        },
    });
}

async function handleUsePromoKakao(req: VercelRequest, res: VercelResponse) {
    let supabaseAdmin: SupabaseClient;
    try {
        supabaseAdmin = getSupabaseAdmin();
    } catch (envError: any) {
        return res.status(500).json({ success: false, message: envError.message });
    }

    const token = extractBearerToken(req);
    if (!token) {
        return res.status(401).json({ success: false, message: '관리자 인증이 필요합니다.' });
    }
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) {
        return res.status(401).json({ success: false, message: '유효하지 않은 인증 토큰입니다.' });
    }

    const { data: profileRow } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

    if (profileRow?.role !== 'admin') {
        return res.status(403).json({ success: false, message: '관리자만 상담 할인코드를 소진 처리할 수 있습니다.' });
    }

    const { code, receiptCode } = req.body || {};
    const check = await validatePromoCoupon(supabaseAdmin, code, 'kakao_consult');
    if (!check.valid || !check.coupon) {
        return res.status(400).json({ success: false, message: check.reason || '유효하지 않은 할인코드입니다.' });
    }

    const { data: updated, error: updateError } = await supabaseAdmin
        .from('promo_coupons')
        .update({
            kakao_consult_used_at: new Date().toISOString(),
            kakao_receipt_code: receiptCode ? String(receiptCode).trim() : null,
        })
        .eq('code', check.coupon.code)
        .is('kakao_consult_used_at', null)
        .select('id, code, kakao_consult_used_at')
        .maybeSingle();

    if (updateError) {
        return res.status(500).json({ success: false, message: updateError.message || '쿠폰 사용 처리 실패' });
    }
    if (!updated) {
        return res.status(409).json({ success: false, message: '이미 카톡 상담에 사용된 할인코드입니다.' });
    }

    return res.status(200).json({ success: true, data: updated });
}

async function handleAdminCreateCoupon(req: VercelRequest, res: VercelResponse) {
    let supabaseAdmin: SupabaseClient;
    try {
        supabaseAdmin = getSupabaseAdmin();
    } catch (envError: any) {
        return res.status(500).json({ success: false, message: envError.message });
    }

    const token = extractBearerToken(req);
    if (!token) {
        return res.status(401).json({ success: false, message: '관리자 인증이 필요합니다.' });
    }
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) {
        return res.status(401).json({ success: false, message: '유효하지 않은 인증 토큰입니다.' });
    }

    const { data: profileRow } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

    if (profileRow?.role !== 'admin') {
        return res.status(403).json({ success: false, message: '관리자만 제휴/이벤트 쿠폰을 발급할 수 있습니다.' });
    }

    const body = req.body || {};
    const rawPrefix = String(body.prefix || 'CREATOR').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'CREATOR';
    const rawValidDays = Number(body.validDays ?? 30);
    const validDays = Number.isFinite(rawValidDays) ? Math.min(365, Math.max(1, Math.floor(rawValidDays))) : 30;
    const rawPrice = body.customDeepPrice === '' || body.customDeepPrice === null || body.customDeepPrice === undefined
        ? null
        : Number(body.customDeepPrice);
    if (rawPrice !== null && (!Number.isFinite(rawPrice) || rawPrice < 9900 || rawPrice > 49000)) {
        return res.status(400).json({ success: false, message: '심층 리포트 특가 금액은 9,900원 ~ 49,000원 사이로 입력해 주세요.' });
    }
    const memo = body.memo ? String(body.memo).trim().slice(0, 200) : null;
    const expiresAt = new Date(Date.now() + validDays * 24 * 60 * 60 * 1000).toISOString();

    for (let attempt = 0; attempt < 3; attempt++) {
        const bytes = crypto.randomBytes(8);
        let chars = '';
        for (let i = 0; i < 8; i++) {
            chars += PROMO_ALPHABET[bytes[i]! % PROMO_ALPHABET.length];
        }
        const code = `${rawPrefix}-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;

        const { data: inserted, error: insertError } = await supabaseAdmin
            .from('promo_coupons')
            .insert({
                code,
                event_id: 'admin_affiliate',
                source_order_id: null,
                source_service_type: 'ADMIN_ISSUED',
                user_id: user.id,
                customer_name: memo || '제휴/이벤트 쿠폰',
                expires_at: expiresAt,
                custom_deep_price: rawPrice,
                memo,
            })
            .select('*')
            .maybeSingle();

        if (!insertError && inserted) {
            return res.status(200).json({ success: true, data: inserted });
        }
    }

    return res.status(500).json({ success: false, message: '쿠폰 생성 중 충돌이 발생했습니다. 다시 시도해 주세요.' });
}

async function confirmPayment(req: VercelRequest, res: VercelResponse) {
    let supabaseAdmin: SupabaseClient;
    let encryptedSecretKey: string;

    try {
        supabaseAdmin = getSupabaseAdmin();
        encryptedSecretKey = getTossAuthHeader();
    } catch (envError: any) {
        console.error('[confirmPayment] Configuration Error:', envError.message);
        return res.status(500).json({ success: false, message: envError.message });
    }

    const token = extractBearerToken(req);
    let authedUser: { id: string } | null = null;
    if (token) {
        const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !user) {
            return res.status(401).json({ success: false, message: '유효하지 않은 인증 토큰입니다.' });
        }
        authedUser = user;
    }

    const { paymentKey, orderId, amount, userId: bodyUserId, promoCode: bodyPromoCode } = req.body || {};

    if (!paymentKey || !orderId || !amount) {
        return res.status(400).json({ success: false, message: '필수 파라미터가 누락되었습니다.' });
    }

    const isSingleServiceOrder = String(orderId).startsWith('SVC_');
    const isDeepReportOrder = String(orderId).startsWith('DEEPREPORT');
    let expectedDeepReportAmount = DEEP_REPORT_SALE_PRICE;
    let appliedDeepPromoCode: string | null = null;

    try {
        // 0. 승인 전 선검증 및 멱등 조회 (불일치 금액을 Toss에 승인 요청하지 않도록 차단)
        if (isSingleServiceOrder) {
            const { data: existingServiceOrder } = await supabaseAdmin
                .from('service_orders')
                .select('order_id, payment_key, service_type, amount, receipt_token, remaining_uses, status, user_id, customer_name')
                .eq('order_id', String(orderId))
                .maybeSingle();

            if (existingServiceOrder) {
                if (existingServiceOrder.payment_key === String(paymentKey) && existingServiceOrder.status !== 'refunded') {
                    const promoPass = await issueOrFetchPromoCoupon(supabaseAdmin, {
                        orderId: existingServiceOrder.order_id,
                        serviceType: existingServiceOrder.service_type,
                        amount: existingServiceOrder.amount,
                        userId: existingServiceOrder.user_id,
                        customerName: existingServiceOrder.customer_name,
                    });
                    return res.status(200).json({
                        success: true,
                        message: '서비스 단품 결제 승인 완료',
                        data: {
                            orderId: existingServiceOrder.order_id,
                            serviceType: existingServiceOrder.service_type,
                            approvedAmount: existingServiceOrder.amount,
                            receiptToken: existingServiceOrder.receipt_token,
                            remainingUses: existingServiceOrder.remaining_uses,
                            ...(promoPass ? { promoPass } : {}),
                        },
                    });
                }
                return res.status(409).json({ success: false, message: '이미 처리되었거나 취소된 주문입니다.' });
            }

            const preServiceType = parseSingleServiceType(String(orderId), null);
            if (!preServiceType) {
                return res.status(400).json({ success: false, message: '유효하지 않은 서비스 주문번호입니다.' });
            }
            const preExpectedAmount = SERVICE_COSTS[preServiceType];
            if (Number(amount) !== preExpectedAmount) {
                return res.status(400).json({
                    success: false,
                    message: `결제 요청 금액이 서비스 이용 요금과 일치하지 않습니다. (기대: ${preExpectedAmount.toLocaleString()}원)`,
                });
            }
        } else if (isDeepReportOrder) {
            const { data: reqRow, error: reqRowError } = await supabaseAdmin
                .from('deep_report_requests')
                .select('id, report_type, promo_code, partner_info, status')
                .eq('order_id', String(orderId))
                .maybeSingle();

            if (reqRowError || !reqRow) {
                return res.status(404).json({
                    success: false,
                    message: '유효하지 않거나 존재하지 않는 심층 리포트 주문입니다.',
                });
            }

            if (reqRow.status === 'paid' || reqRow.status === 'generating' || reqRow.status === 'completed') {
                return res.status(409).json({
                    success: false,
                    message: '이미 결제가 완료된 심층 리포트 주문입니다.',
                });
            }

            const isDualCoupleOrder =
                String(orderId).startsWith('DEEPREPORT_DUAL_') ||
                reqRow.report_type === DEEP_REPORT_TYPE_LABEL.couple_dual;

            if (isDualCoupleOrder && !reqRow.partner_info) {
                return res.status(400).json({
                    success: false,
                    message: '2인 커플 합본 리포트에는 상대방 정보 입력이 필수입니다.',
                });
            }

            expectedDeepReportAmount = isDualCoupleOrder ? DEEP_REPORT_COUPLE_SALE_PRICE : DEEP_REPORT_SALE_PRICE;

            let candidatePromoCode = normalizePromoCode(bodyPromoCode || reqRow.promo_code);

            if (candidatePromoCode) {
                const check = await validatePromoCoupon(supabaseAdmin, candidatePromoCode, 'deep_report');
                if (!check.valid || !check.coupon) {
                    return res.status(400).json({
                        success: false,
                        message: check.reason || '유효하지 않은 할인코드입니다.',
                    });
                }
                const customPrice =
                    typeof check.coupon.custom_deep_price === 'number' && check.coupon.custom_deep_price >= 9900
                        ? check.coupon.custom_deep_price
                        : null;
                expectedDeepReportAmount = isDualCoupleOrder
                    ? (customPrice !== null
                        ? Math.min(DEEP_REPORT_COUPLE_SALE_PRICE, customPrice + 10000)
                        : YEAR_END_EVENT.coupleDeepReportEventPrice)
                    : (customPrice !== null ? customPrice : YEAR_END_EVENT.deepReportEventPrice);
                appliedDeepPromoCode = check.coupon.code;
            }

            if (Number(amount) !== expectedDeepReportAmount) {
                return res.status(400).json({
                    success: false,
                    message: `결제 요청 금액이 심층 리포트 판매가와 일치하지 않습니다. (기대: ${expectedDeepReportAmount.toLocaleString()}원)`,
                });
            }
        }

        // 1. TossPayments 승인 API 호출
        const tossResponse = await fetch(new URL('https://api.tosspayments.com/v1/payments/confirm'), {
            method: 'POST',
            body: JSON.stringify({ orderId, amount, paymentKey }),
            headers: {
                Authorization: encryptedSecretKey,
                'Content-Type': 'application/json',
            },
        });

        const tossData = await tossResponse.json();

        if (!tossResponse.ok) {
            return res.status(tossResponse.status).json({
                success: false,
                message: tossData.message || '토스 결제 승인이 거절되었습니다.',
                code: tossData.code,
                tossError: tossData
            });
        }

        const approvedAmount = Number(tossData.totalAmount || amount);
        // 테스트 키 결제는 매출 집계에서 제외하기 위해 표시한다(라이브 결제에는 컬럼을 쓰지 않는다).
        const isTestPayment = String(process.env.TOSS_SECRET_KEY || '').startsWith('test_') || tossData.mId === 'tosstest';
        const productId = tossData.metadata?.productId || (isSingleServiceOrder ? 'single_service' : 'credit_custom');
        const metadataUserId = tossData.metadata?.userId || tossData.customerKey || tossData.metadata?.customerKey;
        const isNamedUser = (val?: string | null) => Boolean(val && val !== 'ANONYMOUS' && !val.startsWith('GUEST_'));

        if (productId === 'single_service' || isSingleServiceOrder) {
            const serviceType = parseSingleServiceType(String(orderId), tossData.metadata?.serviceType);
            if (!serviceType) {
                await compensateTossCancel(encryptedSecretKey, String(paymentKey), '유효하지 않은 서비스 상품 자동 취소');
                return res.status(400).json({
                    success: false,
                    message: '유효하지 않은 서비스 유형으로 결제가 취소되었습니다.'
                });
            }

            const expectedAmount = SERVICE_COSTS[serviceType];
            if (approvedAmount !== expectedAmount) {
                console.error(`[Security] Suspicious single_service amount: ${approvedAmount}, expected: ${expectedAmount}, orderId: ${orderId}`);
                await compensateTossCancel(encryptedSecretKey, String(paymentKey), '결제 금액 불일치 자동 취소');
                return res.status(400).json({
                    success: false,
                    message: `결제 승인 금액이 서비스 이용 요금과 일치하지 않아 자동 취소되었습니다. (기대: ${expectedAmount.toLocaleString()}원)`
                });
            }

            const totalUses =
                serviceType === 'AI_CHAT_5' || serviceType === 'BUNDLE_NEWYEAR_2027'
                    ? 5
                    : serviceType === 'BUNDLE_LOVE_3'
                    ? 3
                    : 1;
            const receiptToken = crypto.randomBytes(24).toString('hex');
            const serviceName = SERVICE_NAMES[serviceType] || tossData.orderName || '운세 분석 서비스';

            const { error: insertOrderError } = await supabaseAdmin
                .from('service_orders')
                .insert({
                    order_id: String(orderId),
                    payment_key: String(paymentKey),
                    service_type: serviceType,
                    service_name: serviceName,
                    amount: approvedAmount,
                    status: 'paid',
                    receipt_token: receiptToken,
                    total_uses: totalUses,
                    remaining_uses: totalUses,
                    user_id: authedUser?.id || null,
                    customer_name: tossData.customerName || null,
                    client_ip: getClientIp(req),
                    ...(isTestPayment ? { is_test: true } : {}),
                });

            if (insertOrderError) {
                const { data: racedOrder } = await supabaseAdmin
                    .from('service_orders')
                    .select('order_id, payment_key, service_type, amount, receipt_token, remaining_uses, status, user_id, customer_name')
                    .eq('order_id', String(orderId))
                    .maybeSingle();

                if (racedOrder && racedOrder.payment_key === String(paymentKey)) {
                    const promoPass = await issueOrFetchPromoCoupon(supabaseAdmin, {
                        orderId: racedOrder.order_id,
                        serviceType: racedOrder.service_type,
                        amount: racedOrder.amount,
                        userId: racedOrder.user_id,
                        customerName: racedOrder.customer_name,
                    });
                    return res.status(200).json({
                        success: true,
                        message: '서비스 단품 결제 승인 완료',
                        data: {
                            orderId: racedOrder.order_id,
                            serviceType: racedOrder.service_type,
                            approvedAmount: racedOrder.amount,
                            receiptToken: racedOrder.receipt_token,
                            remainingUses: racedOrder.remaining_uses,
                            ...(promoPass ? { promoPass } : {}),
                            toss: tossData,
                        },
                    });
                }

                await compensateTossCancel(encryptedSecretKey, String(paymentKey), '주문 저장 실패로 인한 자동 취소');
                throw insertOrderError;
            }

            const promoPass = await issueOrFetchPromoCoupon(supabaseAdmin, {
                orderId: String(orderId),
                serviceType,
                amount: approvedAmount,
                userId: authedUser?.id || null,
                customerName: tossData.customerName || null,
            });

            return res.status(200).json({
                success: true,
                message: '서비스 단품 결제 승인 완료',
                data: {
                    orderId: String(orderId),
                    serviceType,
                    approvedAmount,
                    receiptToken,
                    remainingUses: totalUses,
                    ...(promoPass ? { promoPass } : {}),
                    toss: tossData,
                },
            });
        }

        let userId: string | undefined;
        if (productId === 'deep_report') {
            if (authedUser) {
                if ((isNamedUser(metadataUserId) && metadataUserId !== authedUser.id) ||
                    (isNamedUser(bodyUserId) && bodyUserId !== authedUser.id)) {
                    return res.status(403).json({ success: false, message: '결제 사용자 정보가 로그인 계정과 일치하지 않습니다.' });
                }
                userId = authedUser.id;
            } else {
                const { data: reportRow } = await supabaseAdmin
                    .from('deep_report_requests')
                    .select('user_id')
                    .eq('order_id', orderId)
                    .maybeSingle();

                if (reportRow?.user_id) {
                    if ((isNamedUser(metadataUserId) && metadataUserId !== reportRow.user_id) ||
                        (isNamedUser(bodyUserId) && bodyUserId !== reportRow.user_id)) {
                        return res.status(403).json({ success: false, message: '결제 사용자 정보가 주문 소유자와 일치하지 않습니다.' });
                    }
                    userId = reportRow.user_id;
                } else {
                    userId = metadataUserId || bodyUserId;
                }
            }
        } else {
            if (!authedUser) {
                return res.status(401).json({ success: false, message: '로그인이 필요한 결제입니다.' });
            }
            if ((isNamedUser(metadataUserId) && metadataUserId !== authedUser.id) ||
                (isNamedUser(bodyUserId) && bodyUserId !== authedUser.id)) {
                return res.status(403).json({ success: false, message: '결제 사용자 정보가 로그인 계정과 일치하지 않습니다.' });
            }
            userId = authedUser.id;
        }

        // deep_report는 비회원(GUEST_*)도 허용. 그 외 상품은 유효한 사용자 필요.
        const isGuestUser = !userId || userId === 'ANONYMOUS' || userId.startsWith('GUEST_');

        // 2. 상품별 카탈로그 및 금액 위변조 검증 (Security Hardening)
        if (productId === 'deep_report') {
            // 심층 리포트 판매가 검증: 정가/할인가 서버 검증 (클라이언트가 보낸 금액/DB 행의 amount 는 신뢰하지 않음)
            if (approvedAmount !== expectedDeepReportAmount) {
                console.error(`[Security] Suspicious deep_report amount: ${approvedAmount}, expected: ${expectedDeepReportAmount}, orderId: ${orderId}`);
                await compensateTossCancel(encryptedSecretKey, String(paymentKey), '심층 리포트 금액 불일치 자동 취소');
                return res.status(400).json({
                    success: false,
                    message: `결제 승인 금액이 심층 리포트 판매가와 일치하지 않습니다. (기대: ${expectedDeepReportAmount.toLocaleString()}원)`
                });
            }

            if (appliedDeepPromoCode) {
                const { data: consumedCoupon, error: couponUseError } = await supabaseAdmin
                    .from('promo_coupons')
                    .update({
                        deep_report_used_at: new Date().toISOString(),
                        deep_report_order_id: String(orderId),
                    })
                    .eq('code', appliedDeepPromoCode)
                    .is('deep_report_used_at', null)
                    .select('id')
                    .maybeSingle();

                if (couponUseError || !consumedCoupon) {
                    console.error(`[Security] Promo coupon race/consume failed: ${appliedDeepPromoCode}`, couponUseError);
                    await compensateTossCancel(encryptedSecretKey, String(paymentKey), '할인코드 중복 사용 자동 취소');
                    return res.status(409).json({
                        success: false,
                        message: '이미 사용되었거나 만료된 할인코드로 결제가 취소되었습니다.'
                    });
                }
            }

            const deepUpdatePayload: Record<string, any> = {
                status: 'paid',
                payment_id: paymentKey,
                amount: approvedAmount,
                ...(isTestPayment ? { is_test: true } : {}),
            };
            if (appliedDeepPromoCode) {
                deepUpdatePayload.promo_code = appliedDeepPromoCode;
            }

            const { error: updateError } = await supabaseAdmin
                .from('deep_report_requests')
                .update(deepUpdatePayload)
                .eq('order_id', orderId);

            if (updateError) {
                console.error('Failed to update deep report status:', updateError);
                if (appliedDeepPromoCode) {
                    // 쿠폰만 소진되고 주문이 미반영되면 재시도 시 반값이 거부되므로 소진 상태를 되돌린다.
                    await supabaseAdmin
                        .from('promo_coupons')
                        .update({ deep_report_used_at: null, deep_report_order_id: null })
                        .eq('code', appliedDeepPromoCode)
                        .eq('deep_report_order_id', String(orderId));
                }
                throw updateError;
            }

            if (!isGuestUser) {
                await supabaseAdmin.from('credit_purchases').insert({
                    user_id: userId,
                    purchased_credits: 0,
                    remaining_credits: 0,
                    price_paid: approvedAmount,
                    payment_id: paymentKey,
                    plan_id: 'deep_report',
                    status: 'active'
                });
            }

            return res.status(200).json({
                success: true,
                message: '심층 결합 분석 리포트 결제 성공',
                data: {
                    toss: tossData,
                    promoUsed: Boolean(appliedDeepPromoCode),
                    promoCode: appliedDeepPromoCode,
                }
            });
        }

        // ------------------------------------------------------------------
        // 운명 심층 상담 패키지 (3회권 19,900원)
        // ------------------------------------------------------------------
        if (productId === 'consultation_package_3') {
            if (isGuestUser) {
                return res.status(400).json({ success: false, message: '로그인이 필요합니다.' });
            }

            // 금액 위변조 검증: 반드시 19,900원이어야 함
            if (approvedAmount !== 19900) {
                console.error(`[Security] Suspicious consultation_package_3 amount: ${approvedAmount} for orderId: ${orderId}`);
                return res.status(400).json({
                    success: false,
                    message: '결제 승인 금액이 상담 패키지 정가와 일치하지 않습니다. (기대: 19,900원)'
                });
            }

            // 중복 orderId 방지
            const { data: existingPurchase } = await supabaseAdmin
                .from('consultation_purchases')
                .select('id')
                .eq('order_id', orderId)
                .maybeSingle();

            if (existingPurchase) {
                return res.status(400).json({ success: false, message: '이미 처리된 주문입니다.' });
            }

            const { error: insertError } = await supabaseAdmin
                .from('consultation_purchases')
                .insert({
                    user_id: userId,
                    order_id: orderId,
                    payment_id: paymentKey,
                    price_paid: approvedAmount,
                    questions_granted: 3,
                    questions_used: 0,
                    status: 'active',
                });

            if (insertError) {
                console.error('[consultation_package_3] Insert error:', insertError);
                throw insertError;
            }

            return res.status(200).json({
                success: true,
                message: '운명 심층 상담 3회권 지급 완료',
                data: { questions_granted: 3, toss: tossData }
            });
        }

        // ------------------------------------------------------------------
        // 운명 심층 상담 추가 1회권 (9,900원)
        // ------------------------------------------------------------------
        if (productId === 'consultation_extra_question') {
            if (isGuestUser) {
                return res.status(400).json({ success: false, message: '로그인이 필요합니다.' });
            }

            // 금액 위변조 검증: 반드시 9,900원이어야 함
            if (approvedAmount !== 9900) {
                console.error(`[Security] Suspicious consultation_extra_question amount: ${approvedAmount} for orderId: ${orderId}`);
                return res.status(400).json({
                    success: false,
                    message: '결제 승인 금액이 추가 상담권 정가와 일치하지 않습니다. (기대: 9,900원)'
                });
            }

            // 중복 orderId 방지
            const { data: existingPurchaseExtra } = await supabaseAdmin
                .from('consultation_purchases')
                .select('id')
                .eq('order_id', orderId)
                .maybeSingle();

            if (existingPurchaseExtra) {
                return res.status(400).json({ success: false, message: '이미 처리된 주문입니다.' });
            }

            const { error: insertExtraError } = await supabaseAdmin
                .from('consultation_purchases')
                .insert({
                    user_id: userId,
                    order_id: orderId,
                    payment_id: paymentKey,
                    price_paid: approvedAmount,
                    questions_granted: 1,
                    questions_used: 0,
                    status: 'active',
                });

            if (insertExtraError) {
                console.error('[consultation_extra_question] Insert error:', insertExtraError);
                throw insertExtraError;
            }

            return res.status(200).json({
                success: true,
                message: '운명 심층 상담 추가 1회권 지급 완료',
                data: { questions_granted: 1, toss: tossData }
            });
        }

        // 쇼핑몰 주문 결제 처리
        if (productId === 'shop_order') {
            if (isGuestUser) {
                return res.status(400).json({ success: false, message: '로그인이 필요합니다.' });
            }

            try {
                const itemsRaw = tossData.metadata?.items;
                const items = typeof itemsRaw === 'string' ? JSON.parse(itemsRaw) : itemsRaw;

                if (!items || !Array.isArray(items) || items.length === 0) {
                    return res.status(400).json({ success: false, message: '주문 상품 정보가 없습니다.' });
                }

                const { data: orderResult, error: orderError } = await supabaseAdmin.rpc('process_shop_order', {
                    p_user_id: userId,
                    p_order_number: orderId,
                    p_total_amount: approvedAmount,
                    p_payment_key: paymentKey,
                    p_shipping_name: tossData.metadata?.shippingName || '',
                    p_shipping_phone: tossData.metadata?.shippingPhone || '',
                    p_shipping_address: tossData.metadata?.shippingAddress || '',
                    p_shipping_memo: tossData.metadata?.shippingMemo || '',
                    p_items: items,
                    p_shipping_fee: Number(tossData.metadata?.shippingFee || 0)
                });

                if (orderError) {
                    console.error('Shop order processing failed:', orderError);
                    throw orderError;
                }

                return res.status(200).json({
                    success: true,
                    message: '쇼핑몰 주문 결제가 완료되었습니다.',
                    data: { orderId: orderResult, toss: tossData }
                });
            } catch (shopError: any) {
                console.error('Shop order error:', shopError);
                return res.status(500).json({
                    success: false,
                    message: '주문 처리 중 오류가 발생했습니다.'
                });
            }
        }

        if (isGuestUser) {
            return res.status(400).json({ success: false, message: '사용자 장치 식별에 실패했습니다.' });
        }

        // 이벤트 크레딧 패키지 (심층 리포트 구매 후 500크레딧 9,900원)
        if (productId === 'event_credit_500') {
            // 이벤트 패키지 금액 정확 검증 (9,900원)
            if (approvedAmount !== 9900) {
                console.error(`[Security] Suspicious event_credit_500 amount: ${approvedAmount}`);
                return res.status(400).json({
                    success: false,
                    message: '이벤트 패키지 결제 금액이 올바르지 않습니다.'
                });
            }

            const eventType = tossData.metadata?.eventType || 'deep_report_credit_500';

            // 중복 참여 방지
            const { data: existingClaim } = await supabaseAdmin
                .from('event_claims')
                .select('id')
                .eq('user_id', userId)
                .eq('event_type', eventType)
                .maybeSingle();

            if (existingClaim) {
                return res.status(400).json({
                    success: false,
                    message: '이미 참여한 이벤트입니다.'
                });
            }

            // 500 크레딧 부여 (서버 RPC)
            const { error: rpcError } = await supabaseAdmin.rpc('add_credits_after_payment', {
                p_user_id: userId,
                p_credits: 500,
                p_amount: approvedAmount,
                p_payment_id: paymentKey,
                p_plan_id: productId
            });

            if (rpcError) throw rpcError;

            // 이벤트 참여 기록
            await supabaseAdmin.from('event_claims').insert({
                user_id: userId,
                event_type: eventType,
                order_id: orderId,
            });

            return res.status(200).json({
                success: true,
                message: '이벤트 크레딧 500개 지급 완료',
                data: { credits: 500, toss: tossData }
            });
        }

        // 일반 크레딧 패키지 금액 및 카탈로그 대조 검증
        let addCredits = 0;
        const { data: planData } = await supabaseAdmin
            .from('pricing_plans')
            .select('credits, price')
            .eq('id', productId)
            .maybeSingle();

        if (planData) {
            // 카탈로그 요금제와 결제 승인 금액 대조
            if (approvedAmount !== planData.price) {
                console.error(`[Security] Plan price mismatch: expected ${planData.price}, got ${approvedAmount}`);
                return res.status(400).json({
                    success: false,
                    message: '결제 승인 금액이 선택한 요금제 가격과 일치하지 않습니다.'
                });
            }
            addCredits = planData.credits;
        } else {
            // DB 미등록 패키지인 경우 표준 패키지 단가 엄격 대조
            if (approvedAmount === 12000 || approvedAmount === 4900) {
                addCredits = 100;
            } else if (approvedAmount === 6900 || approvedAmount === 2900) {
                addCredits = 50;
            } else if (approvedAmount === 1500 || approvedAmount === 900) {
                addCredits = 10;
            } else {
                console.error(`[Security] Unrecognized credit package amount: ${approvedAmount}`);
                return res.status(400).json({
                    success: false,
                    message: '승인된 결제 금액에 해당하는 유효한 크레딧 패키지를 찾을 수 없습니다.'
                });
            }
        }

        // 3. 서버 사이드 원자적 크레딧 부여 (add_credits_after_payment RPC)
        const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc('add_credits_after_payment', {
            p_user_id: userId,
            p_credits: addCredits,
            p_amount: approvedAmount,
            p_payment_id: paymentKey,
            p_plan_id: productId
        });

        if (rpcError) throw rpcError;

        return res.status(200).json({
            success: true,
            message: '결제 성공',
            data: { credits: addCredits, new_balance: rpcResult?.new_balance, toss: tossData }
        });
    } catch (error: any) {
        console.error('[confirmPayment] Error:', error);
        return res.status(500).json({ 
            success: false, 
            message: '결제 승인 처리 중 내부 오류가 발생했습니다.' 
        });
    }
}

async function cancelPayment(req: VercelRequest, res: VercelResponse) {
    let supabaseAdmin: SupabaseClient;
    let encryptedSecretKey: string;

    try {
        supabaseAdmin = getSupabaseAdmin();
        encryptedSecretKey = getTossAuthHeader();
    } catch (envError: any) {
        console.error('[cancelPayment] Configuration Error:', envError.message);
        return res.status(500).json({ success: false, message: envError.message });
    }

    // 1. 요청자 인증 및 인가 검증 (Security Hardening: 소유자 또는 admin만 환불 가능)
    const token = extractBearerToken(req);
    if (!token) {
        return res.status(401).json({ success: false, message: '인증 토큰이 누락되었습니다.' });
    }

    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) {
        return res.status(401).json({ success: false, message: '유효하지 않은 인증 토큰입니다.' });
    }

    // 관리자 여부 확인
    const { data: userProfile } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

    const isAdmin = userProfile?.role === 'admin';

    const { purchaseId, cancelReason, type } = req.body || {};

    if (!purchaseId) {
        return res.status(400).json({ success: false, message: 'Missing purchaseId' });
    }

    try {
        if (type === 'deep_report') {
            const { data: request, error: fetchError } = await supabaseAdmin
                .from('deep_report_requests')
                .select('*')
                .eq('id', purchaseId)
                .single();

            if (fetchError || !request) {
                return res.status(404).json({ success: false, message: 'Deep report request not found' });
            }

            // 소유권 검증 (관리자가 아니면 본인의 요청만 취소 가능)
            if (!isAdmin && request.user_id !== user.id) {
                return res.status(403).json({ success: false, message: '해당 결제 건을 취소할 권한이 없습니다.' });
            }

            if (!request.payment_id) {
                return res.status(400).json({ success: false, message: '결제 정보(payment_id)가 없는 요청입니다.' });
            }

            const tossResponse = await fetch(new URL(`https://api.tosspayments.com/v1/payments/${request.payment_id}/cancel`), {
                method: 'POST',
                body: JSON.stringify({ cancelReason: cancelReason || (isAdmin ? '관리자에 의한 환불' : '사용자 요청 환불') }),
                headers: {
                    Authorization: encryptedSecretKey,
                    'Content-Type': 'application/json',
                },
            });

            const tossData = await tossResponse.json();

            if (!tossResponse.ok) {
                return res.status(tossResponse.status).json({
                    success: false,
                    message: tossData.message || 'Toss cancel failed',
                    code: tossData.code
                });
            }

            await supabaseAdmin.from('deep_report_requests').update({ status: 'refunded' }).eq('id', purchaseId);
            await supabaseAdmin.from('credit_purchases').update({ status: 'refunded', refunded_at: new Date().toISOString() }).eq('payment_id', request.payment_id);

            return res.status(200).json({ success: true, message: 'Refund successful', data: { toss: tossData } });
        } else if (type === 'single_service') {
            if (!isAdmin) {
                return res.status(403).json({ success: false, message: '관리자만 단건 결제를 취소할 수 있습니다.' });
            }

            const { data: serviceOrder, error: fetchError } = await supabaseAdmin
                .from('service_orders')
                .select('*')
                .eq('id', purchaseId)
                .maybeSingle();

            if (fetchError || !serviceOrder) {
                return res.status(404).json({ success: false, message: '단건 결제 주문을 찾을 수 없습니다.' });
            }

            if (serviceOrder.status === 'refunded') {
                return res.status(400).json({ success: false, message: '이미 환불 처리된 주문입니다.' });
            }

            if (!serviceOrder.payment_key) {
                return res.status(400).json({ success: false, message: '결제 키(payment_key)가 없는 주문입니다.' });
            }

            const tossResponse = await fetch(new URL(`https://api.tosspayments.com/v1/payments/${encodeURIComponent(serviceOrder.payment_key)}/cancel`), {
                method: 'POST',
                body: JSON.stringify({ cancelReason: cancelReason || '관리자에 의한 단건 결제 환불' }),
                headers: {
                    Authorization: encryptedSecretKey,
                    'Content-Type': 'application/json',
                },
            });

            const tossData = await tossResponse.json();

            if (!tossResponse.ok) {
                return res.status(tossResponse.status).json({
                    success: false,
                    message: tossData.message || 'Toss cancel failed',
                    code: tossData.code
                });
            }

            await supabaseAdmin
                .from('service_orders')
                .update({
                    status: 'refunded',
                    remaining_uses: 0,
                    refunded_at: new Date().toISOString(),
                })
                .eq('id', serviceOrder.id);

            try {
                await supabaseAdmin
                    .from('promo_coupons')
                    .update({ expires_at: new Date().toISOString() })
                    .eq('source_order_id', serviceOrder.order_id);
            } catch (promoErr) {
                console.warn('[cancelPayment] promo expire skipped:', promoErr);
            }

            return res.status(200).json({ success: true, message: 'Refund successful', data: { toss: tossData } });
        } else {
            const { data: purchase, error: fetchError } = await supabaseAdmin
                .from('credit_purchases')
                .select('*, profiles(id, credits)')
                .eq('id', purchaseId)
                .single();

            if (fetchError || !purchase) {
                return res.status(404).json({ success: false, message: 'Purchase not found' });
            }

            // 소유권 검증 (관리자가 아니면 본인의 구매 건만 취소 가능)
            if (!isAdmin && purchase.user_id !== user.id) {
                return res.status(403).json({ success: false, message: '해당 결제 건을 취소할 권한이 없습니다.' });
            }

            if (!purchase.payment_id) {
                return res.status(400).json({ success: false, message: '결제 정보(payment_id)가 없는 구매 건입니다.' });
            }

            const tossResponse = await fetch(new URL(`https://api.tosspayments.com/v1/payments/${purchase.payment_id}/cancel`), {
                method: 'POST',
                body: JSON.stringify({ cancelReason: cancelReason || (isAdmin ? '관리자에 의한 환불' : '사용자 요청 환불') }),
                headers: {
                    Authorization: encryptedSecretKey,
                    'Content-Type': 'application/json',
                },
            });

            const tossData = await tossResponse.json();

            if (!tossResponse.ok) {
                return res.status(tossResponse.status).json({
                    success: false,
                    message: tossData.message || 'Toss cancel failed',
                    code: tossData.code
                });
            }

            await supabaseAdmin.from('credit_purchases').update({ 
                status: 'refunded', 
                refunded_at: new Date().toISOString() 
            }).eq('id', purchaseId);

            const currentCredits = purchase.profiles?.credits || 0;
            const newCredits = Math.max(0, currentCredits - purchase.purchased_credits);
            await supabaseAdmin.from('profiles').update({ credits: newCredits }).eq('id', purchase.user_id);

            return res.status(200).json({ success: true, message: 'Refund successful', data: { new_balance: newCredits, toss: tossData } });
        }
    } catch (error: any) {
        console.error('[cancelPayment] Error:', error);
        return res.status(500).json({ success: false, message: '환불 처리 중 내부 오류가 발생했습니다.' });
    }
}

async function getPaymentInfo(req: VercelRequest, res: VercelResponse) {
    let supabaseAdmin: SupabaseClient;
    let encryptedSecretKey: string;

    try {
        supabaseAdmin = getSupabaseAdmin();
        encryptedSecretKey = getTossAuthHeader();
    } catch (envError: any) {
        console.error('[getPaymentInfo] Configuration Error:', envError.message);
        return res.status(500).json({ success: false, message: envError.message });
    }

    const token = extractBearerToken(req);
    if (!token) {
        return res.status(401).json({ success: false, message: '인증 토큰이 필요합니다.' });
    }

    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) {
        return res.status(401).json({ success: false, message: '유효하지 않은 인증 토큰입니다.' });
    }

    const { data: profileRow } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

    if (profileRow?.role !== 'admin') {
        return res.status(403).json({ success: false, message: '관리자만 결제 상세를 조회할 수 있습니다.' });
    }

    const paymentKey = req.query.paymentKey || req.body?.paymentKey;
    const orderId = req.query.orderId || req.body?.orderId;
    
    if ((!paymentKey || paymentKey === '-') && (!orderId || orderId === '-')) {
        return res.status(400).json({ success: false, message: '유효한 paymentKey나 orderId가 없습니다.' });
    }

    try {
        const url = (paymentKey && paymentKey !== '-') 
            ? `https://api.tosspayments.com/v1/payments/${paymentKey}`
            : `https://api.tosspayments.com/v1/payments/orders/${orderId}`;

        const tossResponse = await fetch(url, {
            method: 'GET',
            headers: {
                Authorization: encryptedSecretKey,
                'Content-Type': 'application/json',
            },
        });

        const tossData = await tossResponse.json();

        if (!tossResponse.ok) {
            return res.status(tossResponse.status).json({
                success: false,
                message: tossData.message || 'Toss info failed',
                code: tossData.code,
                tossError: tossData
            });
        }

        return res.status(200).json({ success: true, data: tossData });
    } catch (error: any) {
        console.error('[getPaymentInfo] Error:', error);
        return res.status(500).json({ success: false, message: '결제 정보 조회 중 내부 오류가 발생했습니다.' });
    }
}

async function requestRefund(req: VercelRequest, res: VercelResponse) {
    let supabaseAdmin: SupabaseClient;

    try {
        supabaseAdmin = getSupabaseAdmin();
    } catch (envError: any) {
        console.error('[requestRefund] Configuration Error:', envError.message);
        return res.status(500).json({ success: false, message: envError.message });
    }

    const token = extractBearerToken(req);
    if (!token) {
        return res.status(401).json({ success: false, error: '로그인이 필요합니다.' });
    }

    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) {
        return res.status(401).json({ success: false, error: '인증 토큰이 유효하지 않습니다.' });
    }

    const { purchaseId } = req.body || {};
    if (!purchaseId || typeof purchaseId !== 'string') {
        return res.status(400).json({ success: false, error: '구매 건 ID가 누락되었습니다.' });
    }

    try {
        const { data: purchase, error: fetchError } = await supabaseAdmin
            .from('credit_purchases')
            .select('*')
            .eq('id', purchaseId)
            .single();

        if (fetchError || !purchase) {
            return res.status(404).json({ success: false, error: '구매건을 찾을 수 없습니다.' });
        }

        if (purchase.user_id !== user.id) {
            return res.status(403).json({ success: false, error: '본인의 구매건만 환불 요청할 수 있습니다.' });
        }

        if (purchase.status !== 'active') {
            return res.status(400).json({ success: false, error: '이미 처리된 구매건입니다.' });
        }

        if (purchase.remaining_credits !== purchase.purchased_credits) {
            return res.status(400).json({ success: false, error: '이미 사용된 크레딧이 있어 환불이 불가능합니다.' });
        }

        const purchasedAtMs = new Date(purchase.purchased_at).getTime();
        const daysSincePurchase = Math.floor((Date.now() - purchasedAtMs) / (1000 * 60 * 60 * 24));
        if (Number.isNaN(purchasedAtMs) || daysSincePurchase > REFUND_PERIOD_DAYS) {
            return res.status(400).json({ success: false, error: `구매 후 ${REFUND_PERIOD_DAYS}일이 지나 환불이 불가능합니다.` });
        }

        // 조건부 원자 업데이트 (동시 차감/중복 요청 경합 방지)
        const { data: updated, error: updateError } = await supabaseAdmin
            .from('credit_purchases')
            .update({
                status: 'pending_refund',
                refund_requested_at: new Date().toISOString(),
            })
            .eq('id', purchaseId)
            .eq('user_id', user.id)
            .eq('status', 'active')
            .eq('remaining_credits', purchase.purchased_credits)
            .select('id')
            .maybeSingle();

        if (updateError) throw updateError;
        if (!updated) {
            return res.status(409).json({ success: false, error: '환불 조건을 다시 확인해주세요.' });
        }

        return res.status(200).json({ success: true });
    } catch (error: any) {
        console.error('[requestRefund] Error:', error);
        return res.status(500).json({ success: false, error: '환불 요청 중 오류가 발생했습니다.' });
    }
}
