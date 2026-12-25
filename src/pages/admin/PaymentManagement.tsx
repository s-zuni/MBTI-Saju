import React, { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import {
    Search,
    Download,
    Loader2,
    CheckCircle2,
    Clock,
    AlertCircle,
    RotateCcw
} from 'lucide-react';
import { formatSafariDate } from '../../utils/textUtils';
import { DEEP_REPORT_SALE_PRICE } from '../../config/deepReportConfig';

interface Payment {
    id: string;
    type: 'credit' | 'deep_report' | 'single_service';
    user_id: string | null;
    price_paid: number;
    purchased_credits: number | null;
    remaining_uses?: number | null;
    total_uses?: number | null;
    product_name: string;
    status: string;
    purchased_at: string;
    payment_id: string;
    order_id?: string;
    payment_method?: string;
    profiles?: {
        name: string;
        email: string;
    } | null;
    email?: string;
    is_test?: boolean;
    source_channel?: string | null;
    is_bundle?: boolean;
}

const PaymentManagement: React.FC = () => {
    const [payments, setPayments] = useState<Payment[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [typeFilter, setTypeFilter] = useState<'all' | 'single_service' | 'deep_report' | 'credit'>('all');
    const [showTest, setShowTest] = useState(false);
    const [serviceOrdersMissing, setServiceOrdersMissing] = useState(false);
    const [refundingId, setRefundingId] = useState<string | null>(null);
    const [selectedPaymentInfo, setSelectedPaymentInfo] = useState<any>(null);
    const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
    const [infoLoadingId, setInfoLoadingId] = useState<string | null>(null);

    const fetchPayments = React.useCallback(async () => {
        try {
            setLoading(true);
            
            // 1. Fetch credit purchases
            const { data: creditData, error: creditError } = await supabase
                .from('credit_purchases')
                .select(`
                    *,
                    profiles:user_id (name, email)
                `)
                .order('purchased_at', { ascending: false });

            if (creditError) throw creditError;

            // 2. Fetch deep report requests (excluding pending_payment)
            const { data: reportData, error: reportError } = await supabase
                .from('deep_report_requests')
                .select(`
                    *,
                    profiles:user_id (name, email)
                `)
                .neq('status', 'pending_payment')
                .order('created_at', { ascending: false });

            if (reportError) throw reportError;

            // 3. Fetch single service orders (graceful until migration 18 is applied)
            let svcData: any[] = [];
            try {
                const { data: serviceOrderData, error: svcError } = await supabase
                    .from('service_orders')
                    .select('*')
                    .order('created_at', { ascending: false });
                if (!svcError && serviceOrderData) {
                    svcData = serviceOrderData;
                    setServiceOrdersMissing(false);
                } else if (svcError) {
                    console.warn('[PaymentManagement] service_orders query skipped:', svcError.message);
                    if (svcError.code === 'PGRST205' || svcError.message?.includes('service_orders')) {
                        setServiceOrdersMissing(true);
                    }
                }
            } catch (svcErr) {
                console.warn('[PaymentManagement] service_orders fetch exception:', svcErr);
            }

            // 4. Map credit purchases
            const mappedCredits: Payment[] = (creditData || []).map(p => ({
                id: p.id,
                type: 'credit',
                user_id: p.user_id,
                price_paid: p.price_paid,
                purchased_credits: p.purchased_credits,
                product_name: `${p.purchased_credits} 크레딧`,
                status: p.status,
                purchased_at: p.purchased_at,
                payment_id: p.payment_id,
                order_id: p.order_id,
                payment_method: p.payment_method,
                profiles: p.profiles
            }));


            // 5. Map deep report requests
            const mappedReports: Payment[] = (reportData || []).map(p => {
                const displayName = p.profiles?.name || p.generated_data?.clientName || (p.email ? p.email.split('@')[0] : '비회원');
                const displayEmail = p.profiles?.email || p.email || '-';
                return {
                    id: p.id,
                    type: 'deep_report',
                    user_id: p.user_id,
                    price_paid: p.amount || DEEP_REPORT_SALE_PRICE,
                    purchased_credits: null,
                    product_name: p.report_type || '심층 리포트',
                    status: p.status,
                    purchased_at: p.created_at,
                    payment_id: p.payment_id || '-',
                    order_id: p.order_id,
                    payment_method: p.payment_method,
                    profiles: { name: displayName, email: displayEmail },
                    email: displayEmail,
                    is_test: Boolean(p.is_test),
                    source_channel: p.source_channel || (String(p.order_id || '').startsWith('EXT_') ? String(p.order_id).split('_')[1]?.toLowerCase() : 'web'),
                };
            });

            // 6. Map single service orders
            const mappedServices: Payment[] = (svcData || []).map(s => ({
                id: s.id,
                type: 'single_service',
                user_id: s.user_id || '',
                price_paid: s.amount,
                purchased_credits: null,
                remaining_uses: s.remaining_uses ?? null,
                total_uses: s.total_uses ?? null,
                product_name: s.service_name || s.service_type || '단건 이용권',
                status: s.status || 'paid',
                purchased_at: s.created_at,
                payment_id: s.payment_key || '-',
                order_id: s.order_id,
                payment_method: s.payment_method || '카드',
                is_test: Boolean(s.is_test),
                is_bundle: String(s.service_type || '').startsWith('BUNDLE_'),
                profiles: {
                    name: s.customer_name || (s.user_id ? '회원' : '비회원'),
                    email: s.service_type || '-'
                },
            }));


            // 7. Merge and sort by purchased_at descending
            const merged = [...mappedCredits, ...mappedReports, ...mappedServices].sort((a, b) => {
                return new Date(formatSafariDate(b.purchased_at)).getTime() - new Date(formatSafariDate(a.purchased_at)).getTime();
            });

            setPayments(merged);
        } catch (err) {
            console.error('Error fetching payments:', err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchPayments();
    }, [fetchPayments]);

    const handleRefund = async (payment: Payment) => {
        const productName = payment.type === 'credit'
            ? `${payment.purchased_credits} 크레딧`
            : payment.product_name;
        const confirmRefund = window.confirm(`[${payment.profiles?.name}]님의 ${productName} 결제를 환불하시겠습니까? 토스페이먼츠 승인이 취소됩니다.`);
        if (!confirmRefund) return;

        setRefundingId(payment.id);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const response = await fetch('/api/payment?action=cancel', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : {}),
                },
                body: JSON.stringify({ 
                    purchaseId: payment.id,
                    type: payment.type,
                    cancelReason: '관리자 페이지를 통한 직접 환불 처리'
                }),
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || '환불 처리 중 오류가 발생했습니다.');
            }

            alert('환불 처리가 완료되었습니다.');
            fetchPayments();
        } catch (error: any) {
            console.error('Refund error:', error);
            alert(error.message || '환불 중 오류가 발생했습니다.');
        } finally {
            setRefundingId(null);
        }
    };

    const handleViewInfo = async (payment: Payment) => {
        const queryParam = payment.payment_id && payment.payment_id !== '-' 
            ? `paymentKey=${payment.payment_id}` 
            : (payment.order_id ? `orderId=${payment.order_id}` : null);

        if (!queryParam) {
            alert('조회할 수 있는 결제 키(paymentKey)나 주문 번호(orderId)가 없습니다.');
            return;
        }

        setInfoLoadingId(payment.id);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const response = await fetch(`/api/payment?action=info&${queryParam}`, {
                method: 'GET',
                headers: {
                    ...(session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : {}),
                },
            });
            const result = await response.json();
            
            if (!response.ok || !result.success) {
                throw new Error(result.message || '정보를 불러오는데 실패했습니다.');
            }
            setSelectedPaymentInfo(result.data);
            setIsInfoModalOpen(true);
        } catch (error: any) {
            console.error('Info fetch error:', error);
            alert(error.message || '결제 상세 정보를 불러오는데 실패했습니다.');
        } finally {
            setInfoLoadingId(null);
        }
    };



    const filteredPayments = payments.filter(p => {
        if (p.is_test && !showTest) return false;
        if (typeFilter !== 'all' && p.type !== typeFilter) return false;
        const q = searchTerm.toLowerCase().trim();
        if (!q) return true;
        return (
            p.profiles?.name?.toLowerCase().includes(q) ||
            p.profiles?.email?.toLowerCase().includes(q) ||
            p.payment_id?.toLowerCase().includes(q) ||
            p.order_id?.toLowerCase().includes(q) ||
            p.product_name?.toLowerCase().includes(q)
        );
    });

    const handleExportCsv = () => {
        const headers = ['구분', '고객명', '식별/서비스코드', '상품명', '금액', '상태', '주문번호', '결제키', '결제일시'];
        const rows = filteredPayments.map(p => [
            p.type === 'single_service' ? '단건결제' : p.type === 'deep_report' ? '심층리포트' : '크레딧충전',
            p.profiles?.name || '비회원',
            p.profiles?.email || '-',
            p.product_name,
            String(p.price_paid ?? 0),
            p.status,
            p.order_id || '',
            p.payment_id || '',
            p.purchased_at || '',
        ]);
        const csvContent = '\uFEFF' + [headers, ...rows]
            .map(row => row.map(col => `"${String(col).replace(/"/g, '""')}"`).join(','))
            .join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `mbtiju-payments-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    const getStatusBadge = (p: Payment) => {
        const isActive = p.status === 'active' || p.status === 'paid';
        const isConsumed = p.type === 'single_service' && p.status === 'consumed';
        const isPendingRefund = p.status === 'pending_refund' || p.status === 'refund_pending';
        const isRefunded = p.status === 'refunded';
        const isExternalOrder = Boolean(
            (p.order_id && p.order_id.startsWith('EXT_')) ||
            (p.source_channel && p.source_channel !== 'web')
        );

        if (isActive || isConsumed) {
            return (
                <div className="flex flex-col gap-1.5">
                    {p.type === 'single_service' ? (
                        <>
                            {p.is_bundle && (
                                <span className="bg-violet-100 text-violet-700 px-2.5 py-0.5 rounded-lg text-[10px] font-black w-fit">
                                    다회권 패스
                                </span>
                            )}
                            {isConsumed ? (
                                <span className="bg-slate-100 text-slate-700 px-3 py-1 rounded-lg text-xs font-black flex items-center gap-1 w-fit"><CheckCircle2 size={12} /> 사용완료</span>
                            ) : (
                                <span className="bg-emerald-100 text-emerald-700 px-3 py-1 rounded-lg text-xs font-black flex items-center gap-1 w-fit"><CheckCircle2 size={12} /> 결제완료 · 미사용</span>
                            )}
                            {typeof p.total_uses === 'number' && (
                                <span className="text-[10px] text-slate-400 font-bold">
                                    잔여 {p.remaining_uses ?? 0} / {p.total_uses}회
                                </span>
                            )}
                        </>
                    ) : (
                        <>
                            <span className="bg-emerald-100 text-emerald-600 px-3 py-1 rounded-lg text-xs font-black flex items-center gap-1 w-fit"><CheckCircle2 size={12} /> 결제완료</span>
                            {isExternalOrder && (
                                <span className="bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-lg text-[10px] font-black w-fit">
                                    외부마켓 ({p.source_channel || '외부'})
                                </span>
                            )}
                        </>
                    )}
                    {isExternalOrder ? (
                        <span className="text-[10px] text-slate-400 font-bold">외부 플랫폼에서 환불 처리</span>
                    ) : (
                        <>
                            <button 
                                onClick={() => handleRefund(p)}
                                disabled={refundingId === p.id}
                                className="text-[10px] text-slate-400 hover:text-rose-500 font-bold flex items-center gap-1 transition-colors disabled:opacity-50"
                            >
                                {refundingId === p.id ? <Loader2 size={10} className="animate-spin" /> : <RotateCcw size={10} />} 환불처리
                            </button>
                            <button 
                                onClick={() => handleViewInfo(p)}
                                disabled={infoLoadingId === p.id}
                                className="text-[10px] text-slate-400 hover:text-blue-500 font-bold flex items-center gap-1 transition-colors disabled:opacity-50"
                            >
                                {infoLoadingId === p.id ? <Loader2 size={10} className="animate-spin" /> : <Search size={10} />} 상세조회
                            </button>
                        </>
                    )}
                </div>
            );
        }

        if (isPendingRefund) {
            return (
                <div className="flex flex-col gap-2">
                    <span className="bg-amber-100 text-amber-600 px-3 py-1 rounded-lg text-xs font-black flex items-center gap-1 w-fit"><Clock size={12} /> 환불요청</span>
                    <button 
                        onClick={() => handleRefund(p)}
                        disabled={refundingId === p.id}
                        className="bg-rose-50 text-rose-600 px-3 py-1 rounded-lg text-[10px] font-black hover:bg-rose-100 transition-all flex items-center gap-1 disabled:opacity-50"
                    >
                         {refundingId === p.id ? <Loader2 size={10} className="animate-spin" /> : <RotateCcw size={10} />} 즉시 환불 승인
                    </button>
                    <button 
                        onClick={() => handleViewInfo(p)}
                        disabled={infoLoadingId === p.id}
                        className="text-[10px] text-slate-400 hover:text-blue-500 font-bold flex items-center gap-1 transition-colors disabled:opacity-50"
                    >
                        {infoLoadingId === p.id ? <Loader2 size={10} className="animate-spin" /> : <Search size={10} />} 상세조회
                    </button>
                </div>
            );
        }

        if (isRefunded) {
            return (
                <div className="flex flex-col gap-2">
                    <span className="bg-slate-100 text-slate-500 px-3 py-1 rounded-lg text-xs font-black flex items-center gap-1 w-fit"><AlertCircle size={12} /> 환불완료</span>
                    <button 
                        onClick={() => handleViewInfo(p)}
                        disabled={infoLoadingId === p.id}
                        className="text-[10px] text-slate-400 hover:text-blue-500 font-bold flex items-center gap-1 transition-colors disabled:opacity-50"
                    >
                        {infoLoadingId === p.id ? <Loader2 size={10} className="animate-spin" /> : <Search size={10} />} 상세조회
                    </button>
                </div>
            );
        }

        return (
            <div className="flex flex-col gap-2">
                <span className="bg-slate-100 text-slate-500 px-3 py-1 rounded-lg text-xs font-black w-fit">{p.status}</span>
                <button 
                    onClick={() => handleViewInfo(p)}
                    disabled={infoLoadingId === p.id}
                    className="text-[10px] text-slate-400 hover:text-blue-500 font-bold flex items-center gap-1 transition-colors disabled:opacity-50"
                >
                    {infoLoadingId === p.id ? <Loader2 size={10} className="animate-spin" /> : <Search size={10} />} 상세조회
                </button>
            </div>
        );
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end gap-4">
                <div>
                    <h2 className="text-2xl font-black text-slate-800 tracking-tight">결제 / 단건주문 관리</h2>
                    <p className="text-slate-500 font-medium text-sm">비회원 단건 결제(490·990원), 심층 리포트 및 기존 크레딧 내역을 통합 조회·환불합니다.</p>
                </div>
                <div className="flex gap-3 items-center">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 whitespace-nowrap cursor-pointer">
                        <input type="checkbox" checked={showTest} onChange={(e) => setShowTest(e.target.checked)} />
                        테스트 결제 표시
                    </label>
                    <div className="relative">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                        <input
                            type="text"
                            placeholder="이름, 서비스, 주문번호(SVC_...), 결제키 검색"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="pl-12 pr-4 py-3 bg-white border border-slate-200 rounded-2xl focus:ring-2 focus:ring-slate-950 focus:border-transparent outline-none transition-all w-80 font-medium text-sm"
                        />
                    </div>
                    <button
                        onClick={handleExportCsv}
                        title="CSV 내보내기"
                        className="p-3 bg-white border border-slate-200 rounded-2xl hover:bg-slate-50 transition-colors text-slate-600"
                    >
                        <Download size={20} />
                    </button>
                </div>
            </div>

            {serviceOrdersMissing && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 font-medium">
                    ⚠️ <code className="font-mono bg-amber-100 px-1 rounded">public.service_orders</code> 테이블이 아직 Supabase DB에 생성되지 않았습니다. <code className="font-mono bg-amber-100 px-1 rounded">supabase/migrations/18_service_orders.sql</code> 실행 후 단건 주문 내역이 표시됩니다.
                </div>
            )}

            <div className="flex flex-wrap gap-2">
                {([
                    { id: 'all', label: '전체', count: payments.length },
                    { id: 'single_service', label: '단건결제 (490/990원)', count: payments.filter(p => p.type === 'single_service').length },
                    { id: 'deep_report', label: '심층리포트', count: payments.filter(p => p.type === 'deep_report').length },
                    { id: 'credit', label: '기존 크레딧 (레거시)', count: payments.filter(p => p.type === 'credit').length },
                ] as const).map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setTypeFilter(tab.id)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
                            typeFilter === tab.id
                                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                    >
                        {tab.label} ({tab.count})
                    </button>
                ))}
            </div>

            <div className="bg-white rounded-3xl border border-slate-100 overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50/50 border-b border-slate-100">
                                <th className="px-6 py-4 text-sm font-bold text-slate-400">구분 / 주문 정보</th>
                                <th className="px-6 py-4 text-sm font-bold text-slate-400">결제 수단</th>
                                <th className="px-6 py-4 text-sm font-bold text-slate-400">결제 금액</th>
                                <th className="px-6 py-4 text-sm font-bold text-slate-400">상품 정보</th>
                                <th className="px-6 py-4 text-sm font-bold text-slate-400">상태</th>
                                <th className="px-6 py-4 text-sm font-bold text-slate-400">결제 일시</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium">
                            {loading ? (
                                <tr>
                                    <td colSpan={6} className="px-6 py-20 text-center">
                                        <Loader2 className="animate-spin text-slate-950 mx-auto" size={32} />
                                    </td>
                                </tr>
                            ) : filteredPayments.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-6 py-20 text-center text-slate-400">결제 내역이 없습니다.</td>
                                </tr>
                            ) : (
                                filteredPayments.map((p) => (
                                    <tr key={`${p.type}-${p.id}`} className="hover:bg-slate-50/50 transition-colors">
                                        <td className="px-6 py-4">
                                            <div className="flex items-start gap-2.5">
                                                {p.type === 'deep_report' ? (
                                                    <span className="bg-violet-50 text-violet-600 text-[10px] px-2 py-0.5 rounded-md font-black whitespace-nowrap mt-0.5">심층리포트</span>
                                                ) : p.type === 'single_service' ? (
                                                    <span className="bg-emerald-50 text-emerald-700 text-[10px] px-2 py-0.5 rounded-md font-black whitespace-nowrap mt-0.5">단건결제</span>
                                                ) : (
                                                    <span className="bg-blue-50 text-blue-600 text-[10px] px-2 py-0.5 rounded-md font-black whitespace-nowrap mt-0.5">크레딧충전</span>
                                                )}
                                                <div>
                                                    <div className="text-slate-800 font-bold">{p.profiles?.name || '비회원'}{p.is_test && <span className="ml-1.5 bg-amber-100 text-amber-700 text-[10px] px-1.5 py-0.5 rounded font-black">테스트</span>}</div>
                                                    <div className="text-xs text-slate-400">{p.profiles?.email || '-'}</div>
                                                    {p.order_id && (
                                                        <div className="text-[10px] text-slate-400 mt-0.5 font-mono truncate max-w-[230px]" title={p.order_id}>
                                                            {p.order_id}
                                                        </div>
                                                    )}
                                                    <div className="text-[10px] text-slate-300 mt-0.5 font-mono truncate max-w-[230px]" title={p.payment_id}>
                                                        {p.payment_id}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="text-sm text-slate-600">{p.payment_method ?? '기타'}</div>
                                        </td>
                                        <td className="px-6 py-4 text-slate-900 font-black">
                                            {p.price_paid?.toLocaleString()}원
                                        </td>
                                        <td className="px-6 py-4 text-slate-950 font-black">
                                            {p.type === 'deep_report' || p.type === 'single_service' ? (
                                                <span className="text-slate-800 font-bold">{p.product_name}</span>
                                            ) : (
                                                <span>{p.purchased_credits?.toLocaleString()} C</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4">
                                            {getStatusBadge(p)}
                                        </td>
                                        <td className="px-6 py-4 text-sm text-slate-500">
                                            {new Date(formatSafariDate(p.purchased_at)).toLocaleString()}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Modal */}
            {isInfoModalOpen && selectedPaymentInfo && (
                <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
                        <div className="p-6 border-b border-slate-100 flex justify-between items-center">
                            <h3 className="text-xl font-black text-slate-800">토스페이먼츠 결제 상세</h3>
                            <button onClick={() => setIsInfoModalOpen(false)} className="p-2 text-slate-400 hover:bg-slate-50 rounded-xl">닫기</button>
                        </div>
                        <div className="p-6 overflow-y-auto">
                            <pre className="bg-slate-50 p-4 rounded-2xl text-xs text-slate-700 whitespace-pre-wrap font-mono">
                                {JSON.stringify(selectedPaymentInfo, null, 2)}
                            </pre>
                            {selectedPaymentInfo.receipt && selectedPaymentInfo.receipt.url && (
                                <div className="mt-4">
                                    <a href={selectedPaymentInfo.receipt.url} target="_blank" rel="noreferrer" className="text-blue-500 hover:underline text-sm font-bold">
                                        영수증 보기
                                    </a>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default PaymentManagement;
