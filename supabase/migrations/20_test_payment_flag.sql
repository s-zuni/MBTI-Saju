-- 20_test_payment_flag.sql
-- 토스 테스트 키(test_sk_)로 승인된 결제를 매출 집계에서 제외하기 위한 플래그.
-- api/payment.ts 는 테스트 키로 승인된 결제에만 is_test = true 를 기록한다.
-- (운영 DB 수동 실행 필요. 실행 전에는 로컬 테스트 결제 저장이 실패하지만 라이브 결제에는 영향 없음)

ALTER TABLE public.service_orders
  ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

ALTER TABLE public.deep_report_requests
  ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

-- 이미 쌓인 테스트 결제는 직접 표시한다. 먼저 SELECT 로 대상 확인 후 UPDATE 할 것.
-- 예) 관리자 > 결제 관리에서 테스트로 결제한 주문번호를 확인해:
--   UPDATE public.service_orders        SET is_test = true WHERE order_id IN ('SVC_...', ...);
--   UPDATE public.deep_report_requests  SET is_test = true WHERE order_id IN ('DEEPREPORT_...', ...);
