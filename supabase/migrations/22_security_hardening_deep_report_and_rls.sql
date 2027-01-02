-- =============================================================================
-- 22_security_hardening_deep_report_and_rls.sql
--
-- 목적:
--   1. deep_report_requests 직접 INSERT 우회 차단 (0원 심층 리포트 생성·탈취,
--      AI 비용 고갈, 매출 집계 오염, 임의 payment_id 취소 주입 방지)
--      - 비관리자/비service_role INSERT 시 status/payment_id/generated_data/is_test 강제 초기화 트리거
--      - anon / authenticated 분리 RLS WITH CHECK 강화
--   2. service_orders, promo_coupons RLS 정책 역할을 {authenticated}로 제한 및 통합
--   3. check_is_admin_v3()의 PUBLIC/anon EXECUTE 권한 회수
--   4. 중복 인덱스 idx_posts_announcement 제거 및 profiles 중복 정책 정리
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. deep_report_requests BEFORE INSERT 보안 트리거 + RLS 강화
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_deep_report_request_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role'
       AND NOT COALESCE((SELECT public.check_is_admin_v3()), false) THEN
        NEW.status := 'pending_payment';
        NEW.payment_id := NULL;
        NEW.generated_data := NULL;
        NEW.generated_at := NULL;
        NEW.is_test := false;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_deep_report_request_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_deep_report_request_insert ON public.deep_report_requests;
CREATE TRIGGER trg_enforce_deep_report_request_insert
    BEFORE INSERT ON public.deep_report_requests
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_deep_report_request_insert();

DROP POLICY IF EXISTS "deep_report_requests_admin_all" ON public.deep_report_requests;
DROP POLICY IF EXISTS "deep_report_requests_insert_own_or_guest" ON public.deep_report_requests;
DROP POLICY IF EXISTS "deep_report_requests_insert_guest" ON public.deep_report_requests;
DROP POLICY IF EXISTS "deep_report_requests_insert_own_or_admin" ON public.deep_report_requests;
DROP POLICY IF EXISTS "deep_report_requests_select_own" ON public.deep_report_requests;
DROP POLICY IF EXISTS "deep_report_requests_select_own_or_admin" ON public.deep_report_requests;
DROP POLICY IF EXISTS "deep_report_requests_admin_update" ON public.deep_report_requests;
DROP POLICY IF EXISTS "deep_report_requests_admin_delete" ON public.deep_report_requests;

CREATE POLICY "deep_report_requests_select_own_or_admin"
    ON public.deep_report_requests
    FOR SELECT TO authenticated
    USING ((SELECT auth.uid()) = user_id OR (SELECT public.check_is_admin_v3()));

CREATE POLICY "deep_report_requests_insert_guest"
    ON public.deep_report_requests
    FOR INSERT TO anon
    WITH CHECK (
        user_id IS NULL
        AND status = 'pending_payment'
        AND payment_id IS NULL
        AND generated_data IS NULL
        AND is_test = false
    );

CREATE POLICY "deep_report_requests_insert_own_or_admin"
    ON public.deep_report_requests
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT public.check_is_admin_v3())
        OR (
            (SELECT auth.uid()) = user_id
            AND status = 'pending_payment'
            AND payment_id IS NULL
            AND generated_data IS NULL
            AND is_test = false
        )
    );

CREATE POLICY "deep_report_requests_admin_update"
    ON public.deep_report_requests
    FOR UPDATE TO authenticated
    USING ((SELECT public.check_is_admin_v3()))
    WITH CHECK ((SELECT public.check_is_admin_v3()));

CREATE POLICY "deep_report_requests_admin_delete"
    ON public.deep_report_requests
    FOR DELETE TO authenticated
    USING ((SELECT public.check_is_admin_v3()));

-- ---------------------------------------------------------------------------
-- 2. service_orders & promo_coupons 정책 {authenticated}로 제한 및 통합
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "service_orders_admin_select" ON public.service_orders;
DROP POLICY IF EXISTS "service_orders_own_select" ON public.service_orders;
DROP POLICY IF EXISTS "service_orders_select_own_or_admin" ON public.service_orders;
CREATE POLICY "service_orders_select_own_or_admin"
    ON public.service_orders
    FOR SELECT TO authenticated
    USING ((SELECT auth.uid()) = user_id OR (SELECT public.check_is_admin_v3()));

DROP POLICY IF EXISTS "promo_coupons_admin_all" ON public.promo_coupons;
CREATE POLICY "promo_coupons_admin_all"
    ON public.promo_coupons
    FOR ALL TO authenticated
    USING ((SELECT public.check_is_admin_v3()))
    WITH CHECK ((SELECT public.check_is_admin_v3()));

-- ---------------------------------------------------------------------------
-- 3. check_is_admin_v3 PUBLIC/anon 실행 권한 회수
-- ---------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.check_is_admin_v3() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_is_admin_v3() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. 중복 인덱스 제거 및 profiles 정책 정리
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_posts_announcement;

DROP POLICY IF EXISTS "Admins can delete profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can delete own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
DROP POLICY IF EXISTS "super_admin_select_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
DROP POLICY IF EXISTS "profiles_delete_own_or_admin" ON public.profiles;

CREATE POLICY "profiles_select_own_or_admin"
    ON public.profiles
    FOR SELECT TO authenticated
    USING ((SELECT auth.uid()) = id OR (SELECT public.check_is_admin_v3()));

CREATE POLICY "profiles_insert_own"
    ON public.profiles
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_update_own_or_admin"
    ON public.profiles
    FOR UPDATE TO authenticated
    USING (
        (SELECT auth.uid()) = id
        OR (SELECT public.check_is_admin_v3())
        OR ((((SELECT auth.jwt()) -> 'app_metadata'::text) ->> 'role'::text) = 'admin'::text)
    )
    WITH CHECK (
        (SELECT auth.uid()) = id
        OR (SELECT public.check_is_admin_v3())
        OR ((((SELECT auth.jwt()) -> 'app_metadata'::text) ->> 'role'::text) = 'admin'::text)
    );

CREATE POLICY "profiles_delete_own_or_admin"
    ON public.profiles
    FOR DELETE TO authenticated
    USING ((SELECT auth.uid()) = id OR (SELECT public.check_is_admin_v3()));
