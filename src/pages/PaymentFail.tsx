import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { XCircle, AlertCircle, ExternalLink, Copy, Check } from 'lucide-react';
import { getPendingServiceOrder } from '../utils/servicePayCheckout';
import {
    trackPaymentFail,
    trackOpenExternalBrowserClick,
    trackPaymentFailRetryClick,
} from '../utils/analytics';
import {
    detectInAppBrowser,
    detectMobileOS,
    getInAppBrowserLabel,
    openInExternalBrowser,
    copyTextToClipboard,
    OpenExternalBrowserResult,
} from '../utils/inAppBrowser';


const PaymentFail: React.FC = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();

    const code = searchParams.get('code');
    const message = searchParams.get('message');
    const orderId = searchParams.get('orderId');
    const pendingOrder = getPendingServiceOrder();
    const retryPath = pendingOrder?.returnPath || '/pricing';
    const isUserCancel = Boolean(code && /CANCEL/i.test(code));

    const inAppBrowser = useMemo(() => detectInAppBrowser(), []);
    const isInApp = inAppBrowser !== 'none' && inAppBrowser !== 'unknown';
    const mobileOS = useMemo(() => detectMobileOS(), []);
    const externalRetryUrl = useMemo(() => {
        if (typeof window === 'undefined') return '';
        try {
            return new URL(retryPath, window.location.origin).toString();
        } catch {
            return window.location.href;
        }
    }, [retryPath]);

    const [externalResult, setExternalResult] = useState<OpenExternalBrowserResult | null>(null);
    const [recopied, setRecopied] = useState(false);

    useEffect(() => {
        trackPaymentFail({
            orderId,
            errorCode: code,
            serviceType: pendingOrder?.serviceType || null,
            amount: pendingOrder?.price || null,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orderId, code]);

    const handleOpenExternal = async () => {
        trackOpenExternalBrowserClick({ from: 'payment_fail', inAppBrowser });
        const result = await openInExternalBrowser(externalRetryUrl);
        setExternalResult(result);
    };

    const handleRecopyLink = async () => {
        const ok = await copyTextToClipboard(externalRetryUrl);
        if (ok) {
            setRecopied(true);
            setTimeout(() => setRecopied(false), 2000);
        }
    };

    const handleRetry = () => {
        trackPaymentFailRetryClick({
            errorCode: code,
            inAppBrowser,
            serviceType: pendingOrder?.serviceType || null,
        });
        navigate(retryPath);
    };

    return (
        <div className="min-h-screen bg-slate-50 pt-14 md:pt-20 pb-24 flex flex-col items-center justify-center px-4">


            <div className="bg-white p-8 rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100 max-w-md w-full text-center animate-fade-in">
                {isInApp && (
                    <div className="mb-6 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-left space-y-3">
                        <div className="space-y-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                                {getInAppBrowserLabel(inAppBrowser)} 안내
                            </span>
                            <p className="text-sm font-bold text-slate-900 leading-snug">
                                인앱 브라우저에서는 간편결제·카드사 앱 전환이 원활하지 않을 수 있습니다.
                            </p>
                        </div>

                        <button
                            type="button"
                            onClick={handleOpenExternal}
                            className="w-full py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                        >
                            <ExternalLink className="w-4 h-4 shrink-0" />
                            <span>
                                {mobileOS === 'android'
                                    ? 'Chrome으로 열고 다시 결제하기'
                                    : '링크 복사 후 Safari로 열기 안내'}
                            </span>
                        </button>

                        {externalResult && (
                            <div className="rounded-xl bg-white border border-amber-200/80 p-3 space-y-2 text-xs text-slate-700">
                                {externalResult.mode === 'ios_guide' ? (
                                    <>
                                        <p className="font-bold text-slate-900">
                                            1. {externalResult.copied ? '결제 페이지 링크가 복사되었습니다.' : '아래 링크를 복사해 주세요.'}
                                        </p>
                                        <p className="leading-relaxed">
                                            2. 우측 하단/상단 메뉴(⋯) → <strong>&apos;외부 브라우저(Safari)로 열기&apos;</strong>를 눌러주세요.
                                        </p>
                                        <div className="flex items-center gap-2 pt-1">
                                            <span className="flex-1 truncate font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-500">
                                                {externalRetryUrl}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={handleRecopyLink}
                                                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[11px] hover:bg-slate-800 transition-colors"
                                            >
                                                {recopied ? (
                                                    <Check className="w-3 h-3 text-emerald-400" />
                                                ) : (
                                                    <Copy className="w-3 h-3" />
                                                )}
                                                <span>{recopied ? '복사됨' : '복사'}</span>
                                            </button>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <p className="leading-relaxed">
                                            Chrome 실행을 시도했습니다. 자동으로 열리지 않으면 복사된 링크를 Chrome 주소창에 붙여넣어 주세요.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={handleRecopyLink}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 font-bold text-[11px] hover:bg-slate-200 transition-colors"
                                        >
                                            {recopied ? (
                                                <Check className="w-3 h-3 text-emerald-600" />
                                            ) : (
                                                <Copy className="w-3 h-3" />
                                            )}
                                            <span>{recopied ? '복사됨' : '링크 다시 복사'}</span>
                                        </button>
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {isUserCancel ? (
                    <>
                        <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-6">
                            <AlertCircle className="w-8 h-8 text-amber-600" />
                        </div>
                        <h2 className="text-2xl font-black text-slate-900 mb-2">결제가 완료되지 않았습니다</h2>
                        <p className="text-slate-500 mb-8">결제창을 닫았거나 인증 단계에서 중단되었습니다.</p>
                    </>
                ) : (
                    <>
                        <div className="w-16 h-16 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-6">
                            <XCircle className="w-8 h-8 text-rose-500" />
                        </div>
                        <h2 className="text-2xl font-black text-slate-900 mb-2">결제에 실패했습니다</h2>
                        <p className="text-slate-500 mb-8">요청하신 결제 처리를 완료할 수 없었습니다.</p>
                    </>
                )}

                <div className="bg-slate-50 rounded-2xl p-5 mb-8 text-left space-y-3">
                    <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-slate-400 mt-0.5 flex-shrink-0" />
                        <div>
                            <p className="text-xs text-slate-400 mb-0.5">
                                {isUserCancel ? '사유' : '실패 사유'}
                            </p>
                            <p className="text-sm font-bold text-slate-700 leading-tight">
                                {message ||
                                    (isUserCancel
                                        ? '사용자가 결제를 취소했습니다.'
                                        : '알 수 없는 오류가 발생했습니다.')}
                            </p>
                        </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200">
                        <p className="text-xs text-slate-400 mb-0.5">주문 번호</p>
                        <p className="text-sm font-mono text-slate-500">{orderId || '-'}</p>
                    </div>

                    <div>
                        <p className="text-xs text-slate-400 mb-0.5">
                            {isUserCancel ? '상태 코드' : '에러 코드'}
                        </p>
                        <p
                            className={`text-sm font-bold uppercase tracking-wider ${
                                isUserCancel ? 'text-slate-600' : 'text-indigo-400'
                            }`}
                        >
                            {code || 'UNKNOWN_ERROR'}
                        </p>
                    </div>
                </div>

                {isInApp ? (
                    <div className="grid grid-cols-2 gap-3">
                        <button
                            type="button"
                            onClick={() => navigate('/')}
                            className="py-3.5 px-4 bg-slate-100 text-slate-600 rounded-xl font-bold text-sm hover:bg-slate-200 transition-colors"
                        >
                            홈으로
                        </button>
                        <button
                            type="button"
                            onClick={handleRetry}
                            className="py-3.5 px-4 bg-white border border-slate-200 text-slate-800 rounded-xl font-bold text-sm hover:bg-slate-50 transition-colors"
                        >
                            이 화면에서 다시 시도하기
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-3">
                        <button
                            type="button"
                            onClick={() => navigate('/')}
                            className="py-3.5 px-4 bg-slate-100 text-slate-600 rounded-xl font-bold text-sm hover:bg-slate-200 transition-colors"
                        >
                            홈으로
                        </button>
                        <button
                            type="button"
                            onClick={handleRetry}
                            className="btn-primary py-3.5 px-4 text-sm"
                        >
                            다시 시도하기
                        </button>
                    </div>
                )}
            </div>

            <div className="mt-8 text-center">
                <p className="text-xs text-slate-400">
                    {isUserCancel
                        ? '계속해서 결제가 중단되면 고객센터(070-8095-3075)로 문의해주세요.'
                        : '계속해서 문제가 발생하면 고객센터(070-8095-3075)로 문의해주세요.'}
                </p>
            </div>
        </div>
    );
};

export default PaymentFail;
