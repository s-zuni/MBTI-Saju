import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import ZhLayout from '../components/ZhLayout';
import { useZhTitle } from '../ZhShell';
import { getPendingServiceOrder, promotePendingOrderToTicket } from '../../utils/servicePayCheckout';
import { getServiceItemCategory, trackPurchase } from '../../utils/analytics';

/**
 * 중국어 결제 완료 페이지.
 * - SVC_* : 서버 승인(/api/confirm-payment) → 영수증 티켓 저장 → returnPath 로 이동해 자동 분석
 * - DEEPREPORT_ZH_* : 서버 승인 → 리포트 자동 생성 트리거 → 이메일 발송 안내
 */
export const ZhPaymentSuccess: React.FC = () => {
  useZhTitle('付款完成 · MBTIJU');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [state, setState] = useState<'loading' | 'deep' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const ranRef = useRef(false);

  const paymentKey = params.get('paymentKey');
  const orderId = params.get('orderId');
  const amount = params.get('amount');

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    (async () => {
      if (!paymentKey || !orderId || !amount) {
        setState('error');
        setMessage('付款資訊不完整。');
        return;
      }
      try {
        const pending = orderId.startsWith('SVC_') ? getPendingServiceOrder() : null;
        const res = await fetch('/api/confirm-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentKey, orderId, amount: Number(amount) }),
        });
        const raw = await res.text();
        let data: any = null;
        try {
          data = raw ? JSON.parse(raw) : null;
        } catch {
          data = null;
        }
        if (!res.ok || !data || data.success === false) {
          throw new Error('CONFIRM_FAILED');
        }

        const serviceType = data?.data?.serviceType || pending?.serviceType || (orderId.startsWith('DEEPREPORT') ? 'DEEPREPORT_ZH' : 'unknown');
        trackPurchase({
          transactionId: orderId,
          value: Number(amount),
          item: {
            item_id: serviceType,
            item_name: pending?.serviceName || serviceType,
            item_category: getServiceItemCategory(serviceType),
            price: Number(amount),
          },
          coupon: null,
          extra: { order_kind: orderId.split('_')[0] ?? 'unknown', locale: 'zh' },
        });

        if (orderId.startsWith('SVC_')) {
          const ticket = promotePendingOrderToTicket(orderId, data?.data?.receiptToken, data?.data?.remainingUses, data?.data?.serviceType);
          const next = ticket?.returnPath?.startsWith('/zh') ? ticket.returnPath : '/zh';
          navigate(next, { replace: true });
          return;
        }
        if (orderId.startsWith('DEEPREPORT')) {
          fetch('/api/generate-and-save-report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId }),
          }).catch(() => {
            // 생성 트리거 실패는 관리자 화면에서 재시도 가능
          });
          setState('deep');
          return;
        }
        navigate('/zh', { replace: true });
      } catch {
        setState('error');
        setMessage('付款確認失敗。如果已經扣款，請保留下方訂單編號並聯繫客服，我們會為你處理。');
      }
    })();
  }, [amount, navigate, orderId, paymentKey]);

  return (
    <ZhLayout>
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        {state === 'loading' && (
          <>
            <Loader2 className="w-10 h-10 text-violet-600 animate-spin mx-auto" />
            <p className="text-sm font-bold text-slate-700">正在確認付款，請不要關閉頁面…</p>
          </>
        )}
        {state === 'deep' && (
          <>
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <h1 className="text-xl font-black text-slate-900">付款完成！</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              你的 3 年深度八字報告已開始製作，將於你選擇的交付日期前寄送至填寫的 Email。
              若沒有收到，請檢查垃圾郵件匣，或附上訂單編號聯繫客服。
            </p>
            <p className="text-xs text-slate-400 break-all">訂單編號：{orderId}</p>
            <Link to="/zh" className="inline-block mt-2 px-6 py-3 rounded-2xl bg-slate-950 text-white text-sm font-bold">回到首頁</Link>
          </>
        )}
        {state === 'error' && (
          <>
            <XCircle className="w-12 h-12 text-rose-500 mx-auto" />
            <h1 className="text-xl font-black text-slate-900">付款確認失敗</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
            {orderId && <p className="text-xs text-slate-400 break-all">訂單編號：{orderId}</p>}
            <p className="text-xs text-slate-500">客服：support@mbtiju.com ｜ +82-70-8095-3075</p>
            <Link to="/zh" className="inline-block mt-2 px-6 py-3 rounded-2xl bg-slate-950 text-white text-sm font-bold">回到首頁</Link>
          </>
        )}
      </div>
    </ZhLayout>
  );
};

export const ZhPaymentFail: React.FC = () => {
  useZhTitle('付款未完成 · MBTIJU');
  const [params] = useSearchParams();
  const back = getPendingServiceOrder()?.returnPath;
  const code = params.get('code');
  const canceled = code === 'PAY_PROCESS_CANCELED' || code === 'USER_CANCEL';
  return (
    <ZhLayout>
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        <XCircle className="w-12 h-12 text-slate-400 mx-auto" />
        <h1 className="text-xl font-black text-slate-900">{canceled ? '已取消付款' : '付款未完成'}</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          {canceled ? '沒有扣款。你可以隨時回去重新付款。' : '付款過程中發生問題，沒有完成扣款。若持續失敗，可能是卡片不支援海外或韓國線上付款，請換一張卡再試。'}
        </p>
        <Link to={back && back.startsWith('/zh') ? back : '/zh'} className="inline-block px-6 py-3 rounded-2xl bg-violet-600 text-white text-sm font-bold">
          返回重新嘗試
        </Link>
      </div>
    </ZhLayout>
  );
};
