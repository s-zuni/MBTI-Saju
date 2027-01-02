import { supabase } from '../supabaseClient';
import { detectInAppBrowser, InAppBrowserType } from './inAppBrowser';

export { detectInAppBrowser };
export type { InAppBrowserType };

// 가입 → 구매 퍼널 측정용 이벤트. 실패해도 사용자 흐름에 영향을 주지 않는다(fire-and-forget).
export type FunnelEvent =
    | 'landing_view'
    | 'preview_submit'
    | 'preview_result_view'
    | 'signup_cta_click'
    | 'signup_modal_open'
    | 'profile_modal_open'
    | 'profile_completed'
    | 'first_result_view'
    | 'credit_modal_open'
    | 'checkout_start'
    | 'checkout_success'
    | 'checkout_resume_click'
    | 'kakao_consult_click'
    | 'kakao_consult_form_click'
    | 'kakao_consult_form_view'
    | 'kakao_consult_online_submit'
    | 'hero_free_preview_click'
    | 'hero_today_fortune_free_click'
    | 'free_preview_calculate'
    | 'free_preview_more_analysis_pay_click'
    | 'funnel_bottom_report_click'
    | 'funnel_bottom_kakao_consult_click'
    | 'hero_saju_mate_banner_click'
    | 'saju_mate_free_preview_open'
    | 'saju_mate_payment_click'
    | 'saju_mate_story_download'
    | 'saju_mate_link_share'
    | 'saju_mate_landing_view'
    | 'saju_mate_payment_success'
    | 'saju_mate_result_view'
    | 'saju_mate_error'
    | 'ny_event_pass_issued'
    | 'ny_event_cta_view'
    | 'ny_event_report_click'
    | 'ny_event_report_paid'
    | 'ny_event_kakao_copy'
    | 'bundle_pass_use'
    | 'bundle_checkout_click'
    | 'inline_followup_chat_click'
    | 'fortune_2027_card_download'
    | 'fortune_alert_subscribe'
    | 'saju_mate_couple_card_download'
    | 'wiki_page_view'
    | 'wiki_cta_click'
    | 'mid_report_upsell_click';

export interface EcommerceItem {
    item_id: string;
    item_name: string;
    item_category: string;
    price: number;
    quantity?: number;
    item_variant?: string;
}

export interface SessionAttribution {
    utm_source: string;
    utm_medium: string;
    utm_campaign: string;
    utm_content: string;
    utm_term: string;
    initial_referrer: string;
    landing_path: string;
}

export interface UserPropertiesSnapshot {
    user_type: 'guest' | 'member';
    mbti_type: string;
    gender: 'female' | 'male' | 'unknown';
    birth_decade: string;
    has_birth_time: boolean;
    locale: 'ko' | 'zh';
}

const ANON_KEY = 'mbtiju_anon_id';
const ATTRIBUTION_KEY = 'mbtiju_session_attribution';
const PURCHASED_KEY_PREFIX = 'mbtiju_ga_purchased_';
const PAYFAIL_KEY_PREFIX = 'mbtiju_ga_payfail_';

const BLOCKED_PII_KEYS = new Set([
    'name',
    'full_name',
    'email',
    'customerEmail',
    'customerName',
    'birthDate',
    'birth_date',
    'birthInfo',
    'birth_info',
    'kakaoId',
    'kakao_id',
    'paymentKey',
    'receiptToken',
    'specialRequest',
    'special_requests',
    'phone',
]);

let lastTrackedPageKey = '';
let lastUserPropsKey = '';
let currentUserProperties: UserPropertiesSnapshot = {
    user_type: 'guest',
    mbti_type: 'none',
    gender: 'unknown',
    birth_decade: 'unknown',
    has_birth_time: false,
    locale: 'ko',
};

const getAnonId = (): string => {
    try {
        let id = localStorage.getItem(ANON_KEY);
        if (!id) {
            id = `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
            localStorage.setItem(ANON_KEY, id);
        }
        return id;
    } catch {
        return 'a_unknown';
    }
};

export const isAdminPath = (pathname?: string): boolean => {
    try {
        const path = pathname ?? window.location.pathname;
        return path.startsWith('/admin');
    } catch {
        return false;
    }
};

export const getLocale = (pathname?: string): 'ko' | 'zh' => {
    try {
        const host = window.location.hostname || '';
        const path = pathname ?? window.location.pathname;
        if (
            host.startsWith('zh.') ||
            host.startsWith('tw.') ||
            host.startsWith('global.') ||
            path.startsWith('/zh')
        ) {
            return 'zh';
        }
    } catch {
        // ignore
    }
    return 'ko';
};

export const getEnvMeta = (): { env: 'prod' | 'dev' | 'preview'; debug_mode: boolean } => {
    try {
        const host = window.location.hostname || '';
        if (host === 'mbtiju.com' || host.endsWith('.mbtiju.com')) {
            return { env: 'prod', debug_mode: false };
        }
        if (host === 'localhost' || host === '127.0.0.1') {
            return { env: 'dev', debug_mode: true };
        }
    } catch {
        // ignore
    }
    return { env: 'preview', debug_mode: true };
};

export const toBirthDecade = (birthDate?: string | null): string => {
    if (!birthDate || typeof birthDate !== 'string') return 'unknown';
    const match = birthDate.trim().match(/^(\d{4})/);
    if (!match) return 'unknown';
    const year = Number(match[1]);
    if (!Number.isFinite(year) || year < 1900 || year > 2050) return 'unknown';
    const decade = Math.floor(year / 10) * 10;
    return `${decade}s`;
};

export const getServiceItemCategory = (serviceType?: string | null): string => {
    const upper = String(serviceType || '').toUpperCase();
    if (upper === 'DEEPREPORT_ZH') return 'deep_report_zh';
    if (upper.startsWith('DEEPREPORT')) return 'deep_report';
    if (upper.startsWith('BUNDLE_')) return 'bundle_pass';
    if (
        upper === 'MBTI_SAJU' ||
        upper === 'REGENERATE_MBTI_SAJU' ||
        upper === 'JAMIDUSU' ||
        upper === 'COMPATIBILITY' ||
        upper === 'SAJU_MATE' ||
        upper.startsWith('GOLD_') ||
        upper.startsWith('LOVE_')
    ) {
        return 'saju_990';
    }
    if (upper === 'FORTUNE_TODAY') return 'free';
    return 'fortune_490';
};

const sanitizeParams = (props: Record<string, any> = {}): Record<string, any> => {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(props)) {
        if (BLOCKED_PII_KEYS.has(key)) continue;
        if (value === undefined) continue;
        cleaned[key] = value;
    }
    return cleaned;
};

const ensureDataLayer = (): any[] | null => {
    try {
        const w = window as any;
        w.dataLayer = w.dataLayer || [];
        return w.dataLayer;
    } catch {
        return null;
    }
};

export const captureSessionAttribution = (pathname: string, search: string): void => {
    if (isAdminPath(pathname)) return;
    try {
        const params = new URLSearchParams(search || '');
        const hasUtm = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].some((k) =>
            params.has(k)
        );
        const existingRaw = sessionStorage.getItem(ATTRIBUTION_KEY);
        if (existingRaw && !hasUtm) return;

        const existing: Partial<SessionAttribution> = existingRaw ? JSON.parse(existingRaw) : {};
        const referrerHost = (() => {
            try {
                return document.referrer ? new URL(document.referrer).hostname : '';
            } catch {
                return '';
            }
        })();
        const isPaymentGatewayReferrer =
            referrerHost.includes('tosspayments.com') ||
            referrerHost.includes('toss.im') ||
            referrerHost.includes('kakaopay.com') ||
            referrerHost.includes('naver.com');

        const next: SessionAttribution = {
            utm_source: params.get('utm_source') || existing.utm_source || '(direct)',
            utm_medium: params.get('utm_medium') || existing.utm_medium || '(none)',
            utm_campaign: params.get('utm_campaign') || existing.utm_campaign || '(not set)',
            utm_content: params.get('utm_content') || existing.utm_content || '',
            utm_term: params.get('utm_term') || existing.utm_term || '',
            initial_referrer:
                existing.initial_referrer || (isPaymentGatewayReferrer ? '' : document.referrer || ''),
            landing_path: existing.landing_path || `${pathname}${search}`,
        };
        sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(next));
    } catch {
        // ignore storage errors
    }
};

export const getSessionAttribution = (): SessionAttribution | null => {
    try {
        const raw = sessionStorage.getItem(ATTRIBUTION_KEY);
        if (!raw) return null;
        return JSON.parse(raw) as SessionAttribution;
    } catch {
        return null;
    }
};

const getAttributionFlatFields = (): Record<string, string> => {
    const attr = getSessionAttribution();
    if (!attr) return {};
    const fields: Record<string, string> = {
        attribution_source: attr.utm_source,
        attribution_medium: attr.utm_medium,
        attribution_campaign: attr.utm_campaign,
    };
    if (attr.utm_content) {
        fields.attribution_content = attr.utm_content;
    }
    return fields;
};

export const pushToDataLayer = (eventName: string, params: Record<string, any> = {}): void => {
    try {
        if (isAdminPath()) return;
        const dl = ensureDataLayer();
        if (!dl) return;

        const { env, debug_mode } = getEnvMeta();
        const locale = getLocale();
        const pagePath = `${window.location.pathname}${window.location.search}`;
        const safe = sanitizeParams(params);

        dl.push({
            event: eventName,
            env,
            debug_mode,
            locale,
            user_type: currentUserProperties.user_type,
            page_path: pagePath,
            ...safe,
        });
    } catch {
        // 측정 실패는 무시
    }
};

export const syncUserProperties = (params: {
    isLoggedIn: boolean;
    mbti?: string | null;
    gender?: string | null;
    birthDate?: string | null;
    birthTime?: string | null;
}): void => {
    try {
        if (isAdminPath()) return;
        const next: UserPropertiesSnapshot = {
            user_type: params.isLoggedIn ? 'member' : 'guest',
            mbti_type: params.mbti && params.mbti.trim() ? params.mbti.trim().toUpperCase() : 'none',
            gender:
                params.gender === 'male' || params.gender === 'female' ? params.gender : 'unknown',
            birth_decade: toBirthDecade(params.birthDate),
            has_birth_time: Boolean(params.birthTime && params.birthTime.trim()),
            locale: getLocale(),
        };
        currentUserProperties = next;

        const serialized = JSON.stringify(next);
        if (serialized === lastUserPropsKey) return;
        lastUserPropsKey = serialized;

        const dl = ensureDataLayer();
        if (!dl) return;
        const { env, debug_mode } = getEnvMeta();
        dl.push({
            event: 'user_properties_update',
            env,
            debug_mode,
            user_properties: next,
        });
    } catch {
        // ignore
    }
};

export const resolveRouteMeta = (
    pathname: string,
    search: string
): { page_group: string; service_code: string } => {
    const params = new URLSearchParams(search || '');
    const type = params.get('type') || '';

    if (pathname === '/') {
        return { page_group: 'home', service_code: 'home' };
    }
    if (pathname.startsWith('/myluck')) {
        const sub = type || 'today';
        return { page_group: 'myluck', service_code: `myluck_${sub}` };
    }
    if (pathname.startsWith('/gold')) {
        const sub = type || 'wealth';
        return { page_group: 'gold', service_code: `gold_${sub}` };
    }
    if (pathname.startsWith('/relationship')) {
        const sub = type || 'couple';
        return { page_group: 'relationship', service_code: `love_${sub}` };
    }
    if (pathname.startsWith('/mate')) {
        return { page_group: 'saju_mate', service_code: 'SAJU_MATE' };
    }
    if (pathname.startsWith('/premium/apply')) {
        return { page_group: 'deep_report_apply', service_code: 'DEEPREPORT' };
    }
    if (pathname.startsWith('/premium')) {
        return { page_group: 'deep_report_landing', service_code: 'DEEPREPORT' };
    }
    if (pathname.startsWith('/zh') || getLocale(pathname) === 'zh') {
        return { page_group: 'zh_deep_report', service_code: 'DEEPREPORT_ZH' };
    }
    if (pathname.startsWith('/chat') || pathname.startsWith('/room')) {
        return { page_group: 'kakao_consult', service_code: 'KAKAO_CONSULT' };
    }
    if (pathname.startsWith('/saju') || pathname.startsWith('/tarot')) {
        return { page_group: 'ai_chat', service_code: 'AI_CHAT_5' };
    }
    if (pathname.startsWith('/payment/')) {
        return { page_group: 'payment', service_code: pathname.includes('fail') ? 'payment_fail' : 'payment_success' };
    }

    const firstSegment = pathname.split('/').filter(Boolean)[0] || 'other';
    return { page_group: firstSegment, service_code: firstSegment };
};

export const trackPageView = (pathname: string, search = ''): void => {
    try {
        if (isAdminPath(pathname)) return;
        const pageKey = `${pathname}${search}`;
        if (pageKey === lastTrackedPageKey) return;
        lastTrackedPageKey = pageKey;

        const dl = ensureDataLayer();
        if (!dl) return;

        const { env, debug_mode } = getEnvMeta();
        const locale = getLocale(pathname);
        const { page_group, service_code } = resolveRouteMeta(pathname, search);

        dl.push({
            event: 'spa_page_view',
            env,
            debug_mode,
            locale,
            user_type: currentUserProperties.user_type,
            page_path: pageKey,
            page_location: window.location.href,
            page_title: document.title,
            page_group,
            service_code,
            ...getAttributionFlatFields(),
        });
    } catch {
        // ignore
    }
};

export const trackViewItem = (item: EcommerceItem, extra: Record<string, any> = {}): void => {
    try {
        if (isAdminPath()) return;
        const dl = ensureDataLayer();
        if (!dl) return;
        const { env, debug_mode } = getEnvMeta();
        const locale = getLocale();

        dl.push({ ecommerce: null });
        dl.push({
            event: 'view_item',
            env,
            debug_mode,
            locale,
            user_type: currentUserProperties.user_type,
            ecommerce: {
                currency: 'KRW',
                value: item.price,
                items: [{ ...item, quantity: item.quantity ?? 1 }],
            },
            ...sanitizeParams(extra),
        });
    } catch {
        // ignore
    }
};

export const trackBeginCheckout = (params: {
    orderId?: string;
    item: EcommerceItem;
    coupon?: string | null;
    extra?: Record<string, any>;
}): void => {
    try {
        if (isAdminPath()) return;
        const dl = ensureDataLayer();
        if (!dl) return;
        const { env, debug_mode } = getEnvMeta();
        const locale = getLocale();
        const { orderId, item, coupon, extra = {} } = params;

        dl.push({ ecommerce: null });
        dl.push({
            event: 'begin_checkout',
            env,
            debug_mode,
            locale,
            user_type: currentUserProperties.user_type,
            ...(orderId ? { order_id: orderId } : {}),
            ecommerce: {
                currency: 'KRW',
                value: item.price,
                ...(coupon ? { coupon } : {}),
                items: [{ ...item, quantity: item.quantity ?? 1 }],
            },
            ...getAttributionFlatFields(),
            ...sanitizeParams(extra),
        });
    } catch {
        // ignore
    }
};

export const trackPurchase = (params: {
    transactionId: string;
    value: number;
    item: EcommerceItem;
    coupon?: string | null;
    extra?: Record<string, any>;
}): void => {
    try {
        if (isAdminPath()) return;
        const { transactionId, value, item, coupon, extra = {} } = params;
        if (!transactionId) return;

        try {
            const dedupKey = `${PURCHASED_KEY_PREFIX}${transactionId}`;
            if (sessionStorage.getItem(dedupKey)) return;
            sessionStorage.setItem(dedupKey, '1');
        } catch {
            // sessionStorage unavailable
        }

        const dl = ensureDataLayer();
        if (!dl) return;
        const { env, debug_mode } = getEnvMeta();
        const locale = getLocale();

        dl.push({ ecommerce: null });
        dl.push({
            event: 'purchase',
            env,
            debug_mode,
            locale,
            user_type: currentUserProperties.user_type,
            ecommerce: {
                transaction_id: transactionId,
                value: Number(value) || 0,
                currency: 'KRW',
                ...(coupon ? { coupon } : {}),
                items: [{ ...item, quantity: item.quantity ?? 1 }],
            },
            ...getAttributionFlatFields(),
            ...sanitizeParams(extra),
        });
    } catch {
        // ignore
    }
};

export const trackPaymentFail = (params: {
    orderId?: string | null;
    errorCode?: string | null;
    serviceType?: string | null;
    amount?: number | null;
}): void => {
    if (isAdminPath()) return;
    const orderId = params.orderId ? String(params.orderId).trim() : '';
    if (orderId) {
        try {
            const dedupKey = `${PAYFAIL_KEY_PREFIX}${orderId}`;
            if (sessionStorage.getItem(dedupKey)) return;
            sessionStorage.setItem(dedupKey, '1');
        } catch {
            // sessionStorage unavailable
        }
    }

    const errorCode = params.errorCode || 'UNKNOWN_ERROR';
    pushToDataLayer('payment_fail', {
        order_id: orderId || null,
        error_code: errorCode,
        // 사용자가 결제창을 닫은 경우(PAY_PROCESS_CANCELED 등)와 실제 오류를 구분해 집계한다.
        fail_type: /CANCEL/i.test(errorCode) ? 'user_cancel' : 'error',
        // 인스타·Threads·카톡 등 인앱 브라우저에서 결제가 더 자주 끊기는지 확인하기 위한 비식별 값.
        in_app_browser: detectInAppBrowser(),
        service_type: params.serviceType || null,
        amount: typeof params.amount === 'number' ? params.amount : null,
    });
};

export const trackOpenExternalBrowserClick = (params: {
    from: 'payment_fail' | 'pre_checkout';
    inAppBrowser?: InAppBrowserType;
}): void => {
    pushToDataLayer('open_external_browser_click', {
        in_app_browser: params.inAppBrowser ?? detectInAppBrowser(),
        from: params.from,
    });
};

export const trackPaymentFailRetryClick = (params: {
    errorCode?: string | null;
    inAppBrowser?: InAppBrowserType;
    serviceType?: string | null;
}): void => {
    pushToDataLayer('payment_fail_retry_click', {
        error_code: params.errorCode || 'UNKNOWN_ERROR',
        in_app_browser: params.inAppBrowser ?? detectInAppBrowser(),
        service_type: params.serviceType || null,
    });
};

export const trackGenerateLead = (params: {
    from: string;
    leadType: 'kakao_consult' | 'deep_report_preview';
    value?: number;
    hasPromo?: boolean;
}): void => {
    pushToDataLayer('generate_lead', {
        from: params.from,
        lead_type: params.leadType,
        currency: 'KRW',
        ...(typeof params.value === 'number' ? { value: params.value } : {}),
        ...(typeof params.hasPromo === 'boolean' ? { has_promo: params.hasPromo } : {}),
        ...getAttributionFlatFields(),
    });
};

export const trackAiAnalysisResult = (params: {
    serviceType: string;
    status: 'complete' | 'error';
    errorReason?: string;
}): void => {
    const eventName = params.status === 'complete' ? 'ai_analysis_complete' : 'ai_analysis_error';
    pushToDataLayer(eventName, {
        service_type: params.serviceType,
        service_category: getServiceItemCategory(params.serviceType),
        ...(params.errorReason ? { error_reason: params.errorReason.slice(0, 100) } : {}),
    });
};

export const trackShare = (params: {
    method: 'web_share' | 'clipboard' | 'story_download';
    contentType: string;
    itemId?: string;
}): void => {
    pushToDataLayer('share', {
        method: params.method,
        content_type: params.contentType,
        ...(params.itemId ? { item_id: params.itemId } : {}),
    });
};

export const trackFileDownload = (params: {
    fileType: 'pdf' | 'image';
    contentType: string;
    itemId?: string;
}): void => {
    pushToDataLayer('file_download', {
        file_extension: params.fileType,
        content_type: params.contentType,
        ...(params.itemId ? { item_id: params.itemId } : {}),
    });
};

const ATTRIBUTION_FUNNEL_EVENTS = new Set<FunnelEvent>([
    'landing_view',
    'saju_mate_landing_view',
    'free_preview_calculate',
    'checkout_start',
    'checkout_success',
    'saju_mate_payment_click',
    'saju_mate_payment_success',
    'ny_event_report_paid',
]);

export const track = (event: FunnelEvent, props: Record<string, string | number | boolean | null> = {}) => {
    try {
        pushToDataLayer(event, props);

        if (isAdminPath()) return;

        const mergedProps: Record<string, any> = { ...sanitizeParams(props) };
        if (ATTRIBUTION_FUNNEL_EVENTS.has(event)) {
            const attr = getSessionAttribution();
            if (attr) {
                if (attr.utm_source && attr.utm_source !== '(direct)' && !mergedProps.utm_source) {
                    mergedProps.utm_source = attr.utm_source;
                }
                if (attr.utm_medium && attr.utm_medium !== '(none)' && !mergedProps.utm_medium) {
                    mergedProps.utm_medium = attr.utm_medium;
                }
                if (attr.utm_campaign && attr.utm_campaign !== '(not set)' && !mergedProps.utm_campaign) {
                    mergedProps.utm_campaign = attr.utm_campaign;
                }
                if (attr.utm_content && !mergedProps.utm_content) {
                    mergedProps.utm_content = attr.utm_content;
                }
            }
        }

        void Promise.resolve(
            supabase.from('funnel_events').insert({
                event,
                anon_id: getAnonId(),
                path: window.location.pathname,
                props: mergedProps,
            })
        ).catch(() => {});
    } catch {
        // 측정 실패는 무시
    }
};

// 같은 세션에서 한 번만 기록해야 하는 이벤트용
export const trackOnce = (event: FunnelEvent, props: Record<string, string | number | boolean | null> = {}) => {
    try {
        const k = `mbtiju_tracked_${event}`;
        if (sessionStorage.getItem(k)) return;
        sessionStorage.setItem(k, '1');
    } catch {
        // sessionStorage 불가 시 그냥 기록
    }
    track(event, props);
};
