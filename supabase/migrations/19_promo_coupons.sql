-- =============================================================================
-- 19_promo_coupons.sql
--
-- 목적:
--   연말·새해 이벤트(ny2027_half_off) 대상인 990원 사주 단건 결제 완료자(비회원 포함)에게
--   3년 심층 리포트(14,500원) 및 카카오톡 1:1 상담(4,900원/9,900원) 반값 혜택을
--   실제 결제 주문(service_orders) 검증 기반으로 1회씩만 제공하기 위한 쿠폰 원장 테이블
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.promo_coupons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    event_id text NOT NULL,
    source_order_id text NOT NULL UNIQUE REFERENCES public.service_orders(order_id) ON DELETE CASCADE,
    source_service_type text NOT NULL,
    user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    customer_name text,
    expires_at timestamptz NOT NULL,
    deep_report_used_at timestamptz,
    deep_report_order_id text,
    kakao_consult_used_at timestamptz,
    kakao_receipt_code text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promo_coupons_expires_at ON public.promo_coupons (expires_at DESC);

ALTER TABLE public.promo_coupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "promo_coupons_admin_all" ON public.promo_coupons;
CREATE POLICY "promo_coupons_admin_all" ON public.promo_coupons
    FOR ALL USING (public.check_is_admin_v3()) WITH CHECK (public.check_is_admin_v3());

ALTER TABLE public.deep_report_requests
    ADD COLUMN IF NOT EXISTS promo_code text;

ALTER TABLE public.kakao_consultations
    ADD COLUMN IF NOT EXISTS promo_code text;
