-- =============================================================================
-- 21_growth_bundles_leads_and_coupons.sql
--
-- 목적:
--   1. 무료 월운·입춘 이메일 CRM 리드 수집 테이블(fortune_alert_subscriptions) 생성
--      - 익명/일반 유저 직접 SELECT/UPDATE/DELETE 차단 (PII 보호)
--      - 관리자 전용 ALL 정책 (check_is_admin_v3)
--      - 안전한 구독 전용 SECURITY DEFINER RPC(subscribe_fortune_alert) 제공
--   2. promo_coupons 확장 (관리자 제휴 크리에이터/후기 보상 쿠폰 발급 지원)
--   3. deep_report_requests 외부 마켓 채널 구분 컬럼(source_channel) 추가
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.fortune_alert_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL CHECK (length(email) <= 160 AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    birth_date text NOT NULL CHECK (birth_date ~ '^\d{4}-\d{2}-\d{2}$'),
    birth_time text,
    gender text NOT NULL CHECK (gender IN ('female', 'male')),
    mbti text,
    source text NOT NULL DEFAULT 'web',
    locale text NOT NULL DEFAULT 'ko',
    is_active boolean NOT NULL DEFAULT true,
    unsubscribe_token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
    last_sent_ym text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (email, birth_date)
);

CREATE INDEX IF NOT EXISTS idx_fortune_alert_subs_active ON public.fortune_alert_subscriptions (is_active, last_sent_ym);
CREATE INDEX IF NOT EXISTS idx_fortune_alert_subs_created_at ON public.fortune_alert_subscriptions (created_at DESC);

ALTER TABLE public.fortune_alert_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fortune_alert_subscriptions_admin_all" ON public.fortune_alert_subscriptions;
CREATE POLICY "fortune_alert_subscriptions_admin_all" ON public.fortune_alert_subscriptions
    FOR ALL TO authenticated
    USING ((SELECT public.check_is_admin_v3()))
    WITH CHECK ((SELECT public.check_is_admin_v3()));

CREATE OR REPLACE FUNCTION public.subscribe_fortune_alert(
    p_email text,
    p_birth_date text,
    p_gender text,
    p_birth_time text DEFAULT NULL,
    p_mbti text DEFAULT NULL,
    p_source text DEFAULT 'web',
    p_locale text DEFAULT 'ko'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_email text := lower(trim(COALESCE(p_email, '')));
    v_birth_date text := trim(COALESCE(p_birth_date, ''));
    v_gender text := lower(trim(COALESCE(p_gender, '')));
    v_birth_time text := NULLIF(trim(COALESCE(p_birth_time, '')), '');
    v_mbti text := NULLIF(upper(regexp_replace(COALESCE(p_mbti, ''), '[^A-Za-z]', '', 'g')), '');
    v_source text := left(COALESCE(NULLIF(trim(p_source), ''), 'web'), 48);
    v_locale text := CASE WHEN lower(trim(COALESCE(p_locale, 'ko'))) = 'zh' THEN 'zh' ELSE 'ko' END;
BEGIN
    IF length(v_email) < 5 OR length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'INVALID_EMAIL';
    END IF;

    IF v_birth_date !~ '^\d{4}-\d{2}-\d{2}$' THEN
        RAISE EXCEPTION 'INVALID_BIRTH_DATE';
    END IF;

    IF v_gender NOT IN ('female', 'male') THEN
        RAISE EXCEPTION 'INVALID_GENDER';
    END IF;

    IF v_mbti IS NOT NULL AND length(v_mbti) <> 4 THEN
        v_mbti := NULL;
    END IF;

    INSERT INTO public.fortune_alert_subscriptions (
        email, birth_date, birth_time, gender, mbti, source, locale, is_active
    )
    VALUES (
        v_email, v_birth_date, v_birth_time, v_gender, v_mbti, v_source, v_locale, true
    )
    ON CONFLICT (email, birth_date) DO UPDATE SET
        is_active = true,
        birth_time = COALESCE(EXCLUDED.birth_time, public.fortune_alert_subscriptions.birth_time),
        mbti = COALESCE(EXCLUDED.mbti, public.fortune_alert_subscriptions.mbti),
        gender = EXCLUDED.gender,
        source = EXCLUDED.source,
        locale = EXCLUDED.locale;

    RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.subscribe_fortune_alert(text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.subscribe_fortune_alert(text, text, text, text, text, text, text) TO anon, authenticated, service_role;

-- promo_coupons 확장 (관리자 제휴/후기 보상 쿠폰)
ALTER TABLE public.promo_coupons
    ALTER COLUMN source_order_id DROP NOT NULL;

ALTER TABLE public.promo_coupons
    ADD COLUMN IF NOT EXISTS custom_deep_price integer
    CHECK (custom_deep_price IS NULL OR (custom_deep_price >= 9900 AND custom_deep_price <= 49000));

ALTER TABLE public.promo_coupons
    ADD COLUMN IF NOT EXISTS memo text;

-- deep_report_requests 외부 마켓 채널 구분 컬럼 추가
ALTER TABLE public.deep_report_requests
    ADD COLUMN IF NOT EXISTS source_channel text NOT NULL DEFAULT 'web';
