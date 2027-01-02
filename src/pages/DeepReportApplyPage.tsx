import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { Loader2, Info, Clock, Sparkles, CheckCircle2, ArrowLeft, Download } from 'lucide-react';
import { requestPayment } from '../payment';
import { readGuestProfile } from '../hooks/useGuestProfile';
import { YEAR_END_EVENT, isYearEndEventActive } from '../config/eventConfig';
import { usePromoPass, savePendingDeepPromo, formatRemainingPassTime } from '../utils/promoPass';
import { generateImage } from '../utils/exportUtils';
import Fortune2027ShareCard, { PreviewMetaInfo } from '../components/Fortune2027ShareCard';
import InAppBrowserTip from '../components/common/InAppBrowserTip';
import { track, trackViewItem, trackBeginCheckout, trackGenerateLead, trackFileDownload, trackShare } from '../utils/analytics';
import {
  DEEP_REPORT_ORIGINAL_PRICE,
  DEEP_REPORT_SALE_PRICE,
  DEEP_REPORT_COUPLE_ORIGINAL_PRICE,
  DEEP_REPORT_COUPLE_SALE_PRICE,
  DEEP_REPORT_DISCOUNT_RATE,
  DEEP_REPORT_TYPE_LABEL,
  formatWon,
  type DeepReportType,
} from '../config/deepReportConfig';

interface DeepReportApplyPageProps {
  session: any;
}

interface PreviewRow {
  year: number;
  ganji: string;
  partial: boolean;
  scores: { wealth: number; career: number; love: number; health: number };
  total: number;
}

// 예약 일자 선택은 폐지: 접수일(오늘)을 기록용으로만 저장한다.
const todayLocalDate = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0] as string;
};

const SCORE_LABELS: [keyof PreviewRow['scores'], string][] = [['wealth', '재물'], ['career', '커리어'], ['love', '인연'], ['health', '건강']];

const DeepReportApplyPage: React.FC<DeepReportApplyPageProps> = ({ session }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialReportType = searchParams.get('type') || undefined;
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [previewMeta, setPreviewMeta] = useState<PreviewMetaInfo | undefined>(undefined);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [isDownloadingCard, setIsDownloadingCard] = useState(false);
  const shareCardRef = useRef<HTMLDivElement>(null);
  const resolvedInitialType: DeepReportType =
    initialReportType === 'saju'
      ? 'saju'
      : initialReportType === 'couple_dual'
      ? 'couple_dual'
      : 'mbti_saju';
  const [formData, setFormData] = useState({
    email: '',
    kakaoId: '',
    birthDate: '',
    birthTime: '',
    birthTimeLabel: '',
    mbti: '',
    gender: '',
    reportType: resolvedInitialType,
    specialRequest: '',
    partnerInfo: {
      includePartner: resolvedInitialType === 'couple_dual',
      name: '',
      gender: '',
      birthDate: '',
      birthTime: '',
      birthTimeLabel: '',
      mbti: '',
      relationship: 'lover',
      relationshipCustom: '',
    }
  });
  const { pass, verified, canUseDeepReport, applyManualCode } = usePromoPass();
  const isCoupleDual = formData.reportType === 'couple_dual';
  const isHalfOffApplied = Boolean(verified && canUseDeepReport && pass?.code);
  const regularSaleAmount = isCoupleDual ? DEEP_REPORT_COUPLE_SALE_PRICE : DEEP_REPORT_SALE_PRICE;
  const discountedSinglePrice = pass?.deepReportPrice ?? YEAR_END_EVENT.deepReportEventPrice;
  const discountedCouplePrice = pass?.coupleDeepReportPrice ?? YEAR_END_EVENT.coupleDeepReportEventPrice;
  const amount = isHalfOffApplied
    ? (isCoupleDual ? discountedCouplePrice : discountedSinglePrice)
    : regularSaleAmount;
  const [promoInput, setPromoInput] = useState('');
  const [promoStatusMsg, setPromoStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [promoApplying, setPromoApplying] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    trackViewItem({
      item_id: 'DEEPREPORT',
      item_name: '3년 심층 사주 리포트 신청',
      item_category: 'deep_report',
      price: amount,
    }, { from: 'deep_report_apply' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const guest = readGuestProfile();
    const meta = session?.user?.user_metadata;
    const rawBirthTime = meta?.birth_time || guest.birthTime || '';
    const slotToDeepTime: Record<string, { value: string; label: string }> = {
      '23:00-01:00': { value: '00:00', label: '자시 (23:30 ~ 01:30)' },
      '01:00-03:00': { value: '02:00', label: '축시 (01:30 ~ 03:30)' },
      '03:00-05:00': { value: '04:00', label: '인시 (03:30 ~ 05:30)' },
      '05:00-07:00': { value: '06:00', label: '묘시 (05:30 ~ 07:30)' },
      '07:00-09:00': { value: '08:00', label: '진시 (07:30 ~ 09:30)' },
      '09:00-11:00': { value: '10:00', label: '사시 (09:30 ~ 11:30)' },
      '11:00-13:00': { value: '12:00', label: '오시 (11:30 ~ 13:30)' },
      '13:00-15:00': { value: '14:00', label: '미시 (13:30 ~ 15:30)' },
      '15:00-17:00': { value: '16:00', label: '신시 (15:30 ~ 17:30)' },
      '17:00-19:00': { value: '18:00', label: '유시 (17:30 ~ 19:30)' },
      '19:00-21:00': { value: '20:00', label: '술시 (19:30 ~ 21:30)' },
      '21:00-23:00': { value: '22:00', label: '해시 (21:30 ~ 23:30)' },
    };
    const mapped = slotToDeepTime[rawBirthTime];
    setFormData(prev => ({
      ...prev,
      email: session?.user?.email || prev.email,
      birthDate: prev.birthDate || meta?.birth_date || guest.birthDate || '',
      birthTime: prev.birthTime || mapped?.value || rawBirthTime,
      birthTimeLabel: prev.birthTimeLabel || mapped?.label || '',
      mbti: prev.mbti || meta?.mbti || guest.mbti || '',
      gender: prev.gender || meta?.gender || guest.gender || '',
    }));
  }, [session]);

  useEffect(() => {
    if (initialReportType) {
      const nextType: DeepReportType =
        initialReportType === 'saju'
          ? 'saju'
          : initialReportType === 'couple_dual'
          ? 'couple_dual'
          : 'mbti_saju';
      setFormData(prev => ({
        ...prev,
        reportType: nextType,
        partnerInfo: nextType === 'couple_dual' ? { ...prev.partnerInfo, includePartner: true } : prev.partnerInfo,
      }));
    }
  }, [initialReportType]);

  // 무료 미리보기: 올해 남은 기간 + 앞으로 3개년 점수표 (AI 호출 없는 서버 계산값)
  const handlePreview = async () => {
    setPreviewError('');
    if (!formData.birthDate) return setPreviewError('생년월일을 먼저 입력해주세요.');
    if (!formData.gender) return setPreviewError('성별을 먼저 선택해주세요.');
    setPreviewLoading(true);
    try {
      const res = await fetch('/api/report-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          birthInfo: `${formData.birthDate} ${formData.birthTimeLabel || formData.birthTime}`.trim(),
          gender: formData.gender,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || '미리보기를 불러오지 못했습니다.');
      setPreview(data.rows as PreviewRow[]);
      setPreviewMeta(data.meta as PreviewMetaInfo | undefined);
      trackGenerateLead({
        from: 'deep_report_apply',
        leadType: 'deep_report_preview',
      });
    } catch (e: any) {
      setPreview(null);
      setPreviewMeta(undefined);
      setPreviewError(e.message || '미리보기를 불러오지 못했습니다.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownload2027Card = async () => {
    if (!shareCardRef.current || !preview) return;
    setIsDownloadingCard(true);
    track('fortune_2027_card_download', { from: 'deep_report_apply' });
    try {
      const ok = await generateImage(
        shareCardRef.current,
        `MBTIJU_2027_Fortune_${Date.now()}`,
        2,
        {
          title: '2027 정미년 운의 지도 | MBTIJU',
          text: '2027 보완 오행과 3개년 운세 흐름 카드',
          backgroundColor: '#FAF7F0',
        }
      );
      if (ok) {
        trackFileDownload({ fileType: 'image', contentType: 'fortune_2027_card', itemId: 'DEEPREPORT' });
        trackShare({ method: 'story_download', contentType: 'fortune_2027_card', itemId: 'DEEPREPORT' });
      }
    } catch {
      alert('이미지 저장 중 오류가 발생했습니다.');
    } finally {
      setIsDownloadingCard(false);
    }
  };

  const handleApplyPromoCode = async () => {
    const trimmed = promoInput.trim();
    if (!trimmed) {
      setPromoStatusMsg({ type: 'err', text: '할인코드를 입력해 주세요.' });
      return;
    }
    setPromoApplying(true);
    setPromoStatusMsg(null);
    const res = await applyManualCode(trimmed);
    setPromoApplying(false);
    if (res.valid && res.pass && !res.pass.deepReportUsed) {
      const nextPrice = isCoupleDual
        ? (res.pass.coupleDeepReportPrice ?? YEAR_END_EVENT.coupleDeepReportEventPrice)
        : (res.pass.deepReportPrice ?? YEAR_END_EVENT.deepReportEventPrice);
      setPromoStatusMsg({
        type: 'ok',
        text: `특별가 할인코드(${res.pass.code})가 적용되었습니다! (${formatWon(nextPrice)})`,
      });
    } else if (res.valid && res.pass?.deepReportUsed) {
      setPromoStatusMsg({ type: 'err', text: '이미 3년 심층 리포트 할인에 사용된 코드입니다.' });
    } else {
      setPromoStatusMsg({ type: 'err', text: res.message || '유효하지 않은 할인코드입니다.' });
    }
  };

  const handlePayment = async () => {
    // Guest checkout is allowed. If session is missing, we proceed as guest.
    // We will use a guest customer key for TOSS payments.
    
    setLoading(true);

    if (!formData.email.trim()) {
      setLoading(false);
      return alert('이메일을 입력해주세요.');
    }
    if (!formData.birthDate.trim()) {
      setLoading(false);
      return alert('생년월일(및 시간)을 입력해주세요.');
    }
    if (!formData.gender) {
      setLoading(false);
      return alert('성별을 선택해주세요. (대운의 순행/역행 계산에 필요합니다.)');
    }
    const partnerRequired = isCoupleDual || formData.partnerInfo.includePartner;
    if (partnerRequired && !formData.partnerInfo.birthDate.trim()) {
      setLoading(false);
      return alert(
        isCoupleDual
          ? '2인 커플·인연 합본 리포트는 상대방 생년월일 입력이 필수입니다.'
          : '파트너(상대방) 궁합 추가 시 상대방 생년월일을 입력해주세요.'
      );
    }

    try {
      // 1. 심층 리포트 요청 데이터 생성
      const orderPrefix = isCoupleDual ? 'DEEPREPORT_DUAL' : 'DEEPREPORT';
      const orderId = `${orderPrefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      const dbReportType = DEEP_REPORT_TYPE_LABEL[formData.reportType];
      const appliedPromoCode = isHalfOffApplied ? pass!.code : null;
      savePendingDeepPromo(appliedPromoCode);

      const insertPayload: Record<string, any> = {
        order_id: orderId,
        user_id: session?.user?.id || null,
        email: formData.email,
        kakao_id: formData.kakaoId,
        birth_info: `${formData.birthDate} ${formData.birthTimeLabel || formData.birthTime}`,
        mbti: formData.mbti,
        gender: formData.gender,
        report_type: dbReportType,
        special_requests: formData.specialRequest,
        amount: amount,
        status: 'pending_payment',
        reservation_date: todayLocalDate(),
        source_channel: 'web',
        partner_info: partnerRequired ? {
          name: formData.partnerInfo.name,
          gender: formData.partnerInfo.gender || undefined,
          birth_info: `${formData.partnerInfo.birthDate} ${formData.partnerInfo.birthTimeLabel || formData.partnerInfo.birthTime}`,
          mbti: formData.partnerInfo.mbti,
          relationship: formData.partnerInfo.relationship === 'custom' ? formData.partnerInfo.relationshipCustom : formData.partnerInfo.relationship
        } : null
      };
      if (appliedPromoCode) {
        insertPayload.promo_code = appliedPromoCode;
      }

      const { error: insertError } = await supabase.from('deep_report_requests').insert(insertPayload);

      if (insertError) {
        console.error('Insert error:', insertError);
        throw new Error(`리포트 신청 초기화에 실패했습니다: ${insertError.message || 'DB 연결 오류'}`);
      }

      // 2. Toss 페이먼츠 호출
      // Guest인 경우 session.user.id 대신 고유 식별자 생성하여 사용
      const customerKey = session?.user?.id || `GUEST_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`;
      
      const tossProductName =
        formData.reportType === 'couple_dual'
          ? '2인 커플·인연 3년 심층 합본 리포트'
          : formData.reportType === 'saju'
          ? '3년 심층 결합 분석 리포트 (사주)'
          : '3년 심층 결합 분석 리포트 (MBTI+사주)';

      trackBeginCheckout({
        orderId,
        item: {
          item_id: 'DEEPREPORT',
          item_name: tossProductName,
          item_category: 'deep_report',
          item_variant: formData.reportType,
          price: amount,
        },
        coupon: appliedPromoCode,
      });

      const response = await requestPayment({
        name: tossProductName,
        amount: amount,
        orderId: orderId,
        customerKey: customerKey.replace(/[^a-zA-Z0-9_\-:]/g, '').substring(0, 50),
        customerEmail: formData.email,
        customerName: session?.user?.user_metadata?.full_name || '비회원 이용자',
        metadata: {
            productId: 'deep_report',
            ...(appliedPromoCode ? { promoCode: appliedPromoCode } : {}),
        }
      });

      if (!response.success) {
        throw new Error(response.error_msg || '결제창 호출에 실패했습니다.');
      }
      
    } catch (err: any) {
        console.error('Payment Error:', err);
        alert(err.message || '결제 중 오류가 발생했습니다.');
        setLoading(false);
    }
  };

  return (
    <div className="bg-slate-50 min-h-screen pt-24 md:pt-28 pb-28 md:pb-16 px-4 text-slate-950">
      <div className="w-full max-w-2xl mx-auto">
        <button
          type="button"
          onClick={() => navigate('/premium')}
          className="mb-5 inline-flex items-center gap-1 text-sm font-bold text-slate-500 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> 리포트 소개로 돌아가기
        </button>

        <div className="mb-8">
          <div className="inline-flex items-center gap-2 mb-3">
            <span className="w-2 h-2 rounded-full bg-[#FFB7B2]" />
            <span className="text-xs font-bold tracking-widest text-violet-600">3년 심층 사주 리포트</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tight leading-tight">리포트 신청</h1>
          <p className="mt-3 text-sm md:text-base text-slate-600 leading-relaxed">
            만세력 계산과 MBTI 교차 분석으로 만드는 A4 20장 내외의 맞춤 리포트입니다. 아래 정보를 입력하고 결제하면 이메일로 보내드려요.
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8">
          <div className="flex flex-col items-start gap-2 mb-8">
            <span className={`px-4 py-2 text-xs font-black rounded-full shadow-lg tracking-wide ${
              isHalfOffApplied
                ? 'bg-gradient-to-r from-rose-500 to-violet-600 text-white shadow-rose-500/20'
                : 'bg-rose-500 text-white shadow-rose-500/20'
            }`}>
              {isHalfOffApplied
                ? `사주 이용 고객 특별가 적용 중 (${formatWon(regularSaleAmount)} → ${formatWon(amount)})`
                : `출시 기념 ${DEEP_REPORT_DISCOUNT_RATE}% 특별 할인가 적용 중 (${formatWon(DEEP_REPORT_ORIGINAL_PRICE)} → ${formatWon(DEEP_REPORT_SALE_PRICE)})`}
            </span>
            {isHalfOffApplied && pass?.expiresAt && (
              <span className="text-xs font-bold text-rose-600">
                코드 {pass.code} 자동 적용 ({formatRemainingPassTime(pass.expiresAt)})
              </span>
            )}
          </div>

          <div className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
               <div className="space-y-2">
                 <label className="text-sm font-black text-slate-800">받으실 이메일 <span className="text-rose-500">*</span></label>
                 <input 
                   type="email" 
                   value={formData.email} 
                   onChange={e => setFormData({...formData, email: e.target.value})} 
                   className="w-full bg-white border border-slate-200 px-4 py-3 rounded-xl focus:ring-2 focus:ring-violet-500 outline-none text-sm font-medium"
                   placeholder="example@email.com"
                 />
               </div>
               <div className="space-y-2">
                 <label className="text-sm font-black text-slate-800">카카오톡 아이디 <span className="text-slate-400 font-normal">(선택)</span></label>
                 <input 
                   type="text" 
                   value={formData.kakaoId} 
                   onChange={e => setFormData({...formData, kakaoId: e.target.value})} 
                   className="w-full bg-white border border-slate-200 px-4 py-3 rounded-xl focus:ring-2 focus:ring-violet-500 outline-none text-sm font-medium"
                   placeholder="카카오톡 ID 검색용"
                 />
               </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
               <div className="space-y-2">
                 <label className="text-sm font-black text-slate-800">생년월일 및 태어난 시간 <span className="text-rose-500">*</span></label>
                 <div className="flex flex-col gap-2">
                    <input 
                      type="date" 
                      max="2050-12-31"
                      value={formData.birthDate} 
                      onChange={e => setFormData({...formData, birthDate: e.target.value})} 
                      className="w-full bg-white border border-slate-200 px-4 py-3 rounded-xl focus:ring-2 focus:ring-violet-500 outline-none text-sm font-medium"
                    />
                      <select 
                        value={formData.birthTime} 
                        onChange={e => {
                          const target = e.target as HTMLSelectElement;
                          const label = target.options[target.selectedIndex]?.text || '';
                          setFormData({...formData, birthTime: target.value, birthTimeLabel: label});
                        }} 
                        className="w-full bg-white border border-slate-200 px-4 py-3 rounded-xl focus:ring-2 focus:ring-violet-500 outline-none text-sm font-medium"
                      >
                      <option value="">태어난 시간 선택</option>
                      <option value="00:00">자시 (23:30 ~ 01:30)</option>
                      <option value="02:00">축시 (01:30 ~ 03:30)</option>
                      <option value="04:00">인시 (03:30 ~ 05:30)</option>
                      <option value="06:00">묘시 (05:30 ~ 07:30)</option>
                      <option value="08:00">진시 (07:30 ~ 09:30)</option>
                      <option value="10:00">사시 (09:30 ~ 11:30)</option>
                      <option value="12:00">오시 (11:30 ~ 13:30)</option>
                      <option value="14:00">미시 (13:30 ~ 15:30)</option>
                      <option value="16:00">신시 (15:30 ~ 17:30)</option>
                      <option value="18:00">유시 (17:30 ~ 19:30)</option>
                      <option value="20:00">술시 (19:30 ~ 21:30)</option>
                      <option value="22:00">해시 (21:30 ~ 23:30)</option>
                      <option value="unknown">모름 / 입력안함</option>
                    </select>
                 </div>
               </div>
               <div className="space-y-2">
                 <label className="text-sm font-black text-slate-800">성별 <span className="text-rose-500">*</span></label>
                 <div className="grid grid-cols-2 gap-2">
                   {[{ v: 'female', l: '여성' }, { v: 'male', l: '남성' }].map(o => (
                     <button
                       key={o.v}
                       type="button"
                       onClick={() => setFormData({...formData, gender: o.v})}
                       className={`py-3 rounded-xl border-2 text-sm font-bold transition-all ${formData.gender === o.v ? 'border-violet-600 bg-violet-50/50 text-violet-700' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}
                     >{o.l}</button>
                   ))}
                 </div>
                 <p className="text-[11px] text-slate-400 font-medium">대운(10년 단위 운)의 흐름 방향을 정확히 계산하는 데 사용됩니다.</p>
               </div>
               <div className="space-y-2">
                 <label className="text-sm font-black text-slate-800">본인의 MBTI <span className="text-slate-400 font-normal">(선택)</span></label>
                 <input 
                   type="text" 
                   value={formData.mbti} 
                   onChange={e => setFormData({...formData, mbti: e.target.value.toUpperCase()})} 
                   className="w-full bg-white border border-slate-200 px-4 py-3 rounded-xl focus:ring-2 focus:ring-violet-500 outline-none text-sm font-medium uppercase"
                   placeholder="예: ENFP"
                   maxLength={4}
                 />
               </div>
            </div>

            <div className="bg-violet-50/60 p-5 rounded-2xl border border-violet-100 space-y-3">
               <div className="flex items-center justify-between gap-3">
                 <div>
                   <h3 className="text-sm font-black text-slate-900">무료 미리보기 · 올해 남은 기간 + 3개년 점수표</h3>
                   <p className="text-[11px] text-slate-500 font-medium mt-1">생년월일과 성별을 입력하면 분야별 점수를 바로 확인할 수 있어요. 총평과 월별 상세 분석은 리포트에서 제공됩니다.</p>
                 </div>
                 <button
                   type="button"
                   onClick={handlePreview}
                   disabled={previewLoading}
                   className="shrink-0 px-4 py-2.5 bg-violet-600 text-white text-xs font-black rounded-xl hover:bg-violet-700 disabled:opacity-60 transition-colors"
                 >{previewLoading ? '계산 중...' : '점수표 보기'}</button>
               </div>
               {previewError && <p className="text-xs font-bold text-rose-500">{previewError}</p>}
               {preview && (
                 <div className="overflow-x-auto">
                   <table className="w-full text-center text-xs bg-white rounded-xl overflow-hidden">
                     <thead>
                       <tr className="bg-slate-900 text-white">
                         <th className="py-2 px-2 font-bold text-left">연도</th>
                         {SCORE_LABELS.map(([k, l]) => <th key={k} className="py-2 px-2 font-bold">{l}</th>)}
                         <th className="py-2 px-2 font-bold">합계</th>
                       </tr>
                     </thead>
                     <tbody>
                       {preview.map(r => (
                         <tr key={r.year} className="border-t border-slate-100">
                           <td className="py-2 px-2 text-left font-black text-slate-800">
                             {r.year}<span className="text-slate-400 font-medium ml-1">{r.ganji.split('(')[0]}</span>
                             {r.partial && <span className="ml-1.5 text-[10px] font-black text-violet-600 bg-violet-100 px-1.5 py-0.5 rounded-full">남은 기간</span>}
                           </td>
                           {SCORE_LABELS.map(([k]) => (
                             <td key={k} className="py-2 px-2 font-bold text-slate-700">{'●'.repeat(r.scores[k])}<span className="text-slate-200">{'●'.repeat(5 - r.scores[k])}</span></td>
                           ))}
                           <td className="py-2 px-2 font-black text-violet-700">{r.total}/20</td>
                         </tr>
                       ))}
                     </tbody>
                   </table>
                   <p className="text-[10px] text-slate-400 mt-2 font-medium">※ 만세력 계산값에 따른 점수입니다. 유료 리포트에서 총평, 36개월 월별 지도, 점수의 근거와 대응 방법을 확인하실 수 있어요.</p>
                   <button
                     type="button"
                     disabled={isDownloadingCard}
                     onClick={handleDownload2027Card}
                     className="mt-3 w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                   >
                     {isDownloadingCard ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                     <span>2027 내 운세 그래프 &amp; 수호 오행 카드 무료 저장 (9:16)</span>
                   </button>
                 </div>
               )}
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
               <label className="text-sm font-black text-slate-800">리포트 상품 선택 <span className="text-rose-500">*</span></label>
               <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <button 
                    type="button"
                    onClick={() => setFormData({...formData, reportType: 'mbti_saju'})}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${formData.reportType === 'mbti_saju' ? 'border-violet-600 bg-violet-50/50 text-violet-700 font-bold' : 'border-slate-200 hover:border-slate-300 text-slate-600'}`}
                  >
                     <p className="font-bold text-sm mb-1">1인 · MBTI 융합</p>
                     <p className="flex items-center gap-1.5 mb-1">
                       <span className="text-[10px] line-through text-slate-400 font-medium">{formatWon(DEEP_REPORT_ORIGINAL_PRICE)}</span>
                       <span className="text-xs font-black text-violet-600">{formatWon(DEEP_REPORT_SALE_PRICE)}</span>
                     </p>
                     <p className="text-[11px] opacity-70 font-medium leading-tight">3년 세부 로드맵 & 성향</p>
                  </button>
                  <button 
                    type="button"
                    onClick={() => setFormData({...formData, reportType: 'saju'})}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${formData.reportType === 'saju' ? 'border-violet-600 bg-violet-50/50 text-violet-700 font-bold' : 'border-slate-200 hover:border-slate-300 text-slate-600'}`}
                  >
                     <p className="font-bold text-sm mb-1">1인 · 사주 전용</p>
                     <p className="flex items-center gap-1.5 mb-1">
                       <span className="text-[10px] line-through text-slate-400 font-medium">{formatWon(DEEP_REPORT_ORIGINAL_PRICE)}</span>
                       <span className="text-xs font-black text-violet-600">{formatWon(DEEP_REPORT_SALE_PRICE)}</span>
                     </p>
                     <p className="text-[11px] opacity-70 font-medium leading-tight">전통 명리학 집중 해독</p>
                  </button>
                  <button 
                    type="button"
                    onClick={() => setFormData(prev => ({...prev, reportType: 'couple_dual', partnerInfo: { ...prev.partnerInfo, includePartner: true }}))}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${formData.reportType === 'couple_dual' ? 'border-slate-900 bg-slate-900 text-white font-bold' : 'border-slate-200 hover:border-slate-300 text-slate-600'}`}
                  >
                     <p className="font-bold text-sm mb-1">2인 커플·인연 합본</p>
                     <p className="flex items-center gap-1.5 mb-1">
                       <span className={`text-[10px] line-through font-medium ${formData.reportType === 'couple_dual' ? 'text-slate-400' : 'text-slate-400'}`}>{formatWon(DEEP_REPORT_COUPLE_ORIGINAL_PRICE)}</span>
                       <span className={`text-xs font-black ${formData.reportType === 'couple_dual' ? 'text-amber-300' : 'text-slate-900'}`}>{formatWon(DEEP_REPORT_COUPLE_SALE_PRICE)}</span>
                     </p>
                     <p className={`text-[11px] font-medium leading-tight ${formData.reportType === 'couple_dual' ? 'text-slate-300' : 'opacity-70'}`}>두 사람 3년 겹침·궁합 포함</p>
                  </button>
               </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-slate-100">
                 <div className="flex items-center justify-between">
                   <label className="text-sm font-black text-slate-800">
                     상대방 정보 포함 {isCoupleDual ? '(2인 합본 필수)' : '(궁합 분석)'}
                   </label>
                   {!isCoupleDual && (
                     <button 
                       type="button"
                       onClick={() => setFormData(prev => ({...prev, partnerInfo: {...prev.partnerInfo, includePartner: !prev.partnerInfo.includePartner}}))}
                       className={`w-12 h-6 rounded-full transition-all relative ${formData.partnerInfo.includePartner ? 'bg-violet-600' : 'bg-slate-200'}`}
                     >
                       <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${formData.partnerInfo.includePartner ? 'left-7' : 'left-1'}`} />
                     </button>
                   )}
                 </div>
                 
                 {(isCoupleDual || formData.partnerInfo.includePartner) && (
                   <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-xs font-black text-slate-500">상대방 이름</label>
                          <input 
                            type="text" 
                            value={formData.partnerInfo.name}
                            onChange={e => setFormData(prev => ({...prev, partnerInfo: {...prev.partnerInfo, name: e.target.value}}))}
                            className="w-full bg-white border border-slate-200 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-violet-500"
                            placeholder="이름"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-black text-slate-500">관계</label>
                          <select 
                            value={formData.partnerInfo.relationship}
                            onChange={e => setFormData(prev => ({...prev, partnerInfo: {...prev.partnerInfo, relationship: e.target.value}}))}
                            className="w-full bg-white border border-slate-200 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-violet-500"
                          >
                            <option value="lover">연인/배우자</option>
                            <option value="crush">짝사랑/썸</option>
                            <option value="family">가족</option>
                            <option value="friend">친구</option>
                            <option value="colleague">직장동료</option>
                            <option value="custom">기타(직접입력)</option>
                          </select>
                        </div>
                      </div>

                      {formData.partnerInfo.relationship === 'custom' && (
                        <div className="space-y-2">
                          <input 
                            type="text" 
                            value={formData.partnerInfo.relationshipCustom}
                            onChange={e => setFormData(prev => ({...prev, partnerInfo: {...prev.partnerInfo, relationshipCustom: e.target.value}}))}
                            className="w-full bg-white border border-slate-200 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-violet-500"
                            placeholder="상세 관계를 입력해주세요"
                          />
                        </div>
                      )}

                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-xs font-black text-slate-500">상대방 생년월일</label>
                          <input 
                            type="date" 
                            value={formData.partnerInfo.birthDate}
                            onChange={e => setFormData(prev => ({...prev, partnerInfo: {...prev.partnerInfo, birthDate: e.target.value}}))}
                            className="w-full bg-white border border-slate-200 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-violet-500"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-black text-slate-500">태어난 시간 (모름 가능)</label>
                          <select 
                            value={formData.partnerInfo.birthTime}
                            onChange={e => {
                              const target = e.target as HTMLSelectElement;
                              const label = target.options[target.selectedIndex]?.text || '';
                              setFormData(prev => ({
                                ...prev, 
                                partnerInfo: {
                                  ...prev.partnerInfo, 
                                  birthTime: target.value, 
                                  birthTimeLabel: label
                                }
                              }));
                            }}
                            className="w-full bg-white border border-slate-200 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-violet-500"
                          >
                            <option value="">태어난 시간 선택</option>
                            <option value="00:00">자시 (23:30 ~ 01:30)</option>
                            <option value="02:00">축시 (01:30 ~ 03:30)</option>
                            <option value="04:00">인시 (03:30 ~ 05:30)</option>
                            <option value="06:00">묘시 (05:30 ~ 07:30)</option>
                            <option value="08:00">진시 (07:30 ~ 09:30)</option>
                            <option value="10:00">사시 (09:30 ~ 11:30)</option>
                            <option value="12:00">오시 (11:30 ~ 13:30)</option>
                            <option value="14:00">미시 (13:30 ~ 15:30)</option>
                            <option value="16:00">신시 (15:30 ~ 17:30)</option>
                            <option value="18:00">유시 (17:30 ~ 19:30)</option>
                            <option value="20:00">술시 (19:30 ~ 21:30)</option>
                            <option value="22:00">해시 (21:30 ~ 23:30)</option>
                            <option value="unknown">모름 / 입력안함</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-xs font-black text-slate-500">상대방 성별 (대운 계산용)</label>
                          <select
                            value={formData.partnerInfo.gender}
                            onChange={e => setFormData(prev => ({...prev, partnerInfo: {...prev.partnerInfo, gender: e.target.value}}))}
                            className="w-full bg-white border border-slate-200 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-violet-500"
                          >
                            <option value="">성별 선택</option>
                            <option value="female">여성</option>
                            <option value="male">남성</option>
                          </select>
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-black text-slate-500">상대방 MBTI (선택)</label>
                          <input 
                            type="text" 
                            value={formData.partnerInfo.mbti}
                            onChange={e => setFormData(prev => ({...prev, partnerInfo: {...prev.partnerInfo, mbti: e.target.value.toUpperCase()}}))}
                            className="w-full bg-white border border-slate-200 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-violet-500 uppercase"
                            placeholder="예: INFJ"
                            maxLength={4}
                          />
                        </div>
                      </div>
                   </div>
                 )}
              </div>

             <div className="space-y-2 pt-4 border-t border-slate-100">
                <label className="text-sm font-black text-slate-800">
                  특별 요청사항 (선택)
                </label>
                <textarea 
                  value={formData.specialRequest}
                  onChange={e => setFormData({...formData, specialRequest: e.target.value})}
                  className="w-full bg-white border border-slate-200 p-4 rounded-xl focus:ring-2 focus:ring-violet-500 outline-none text-sm h-32 resize-none leading-relaxed font-medium"
                  placeholder="요즘 가장 큰 고민(이직·연애·재물 등)이나 분석에서 집중적으로 다뤄졌으면 하는 부분을 자세히 적어주세요. 작성하신 내용은 리포트 맨 앞 '나의 고민에 대한 마스터의 답'에서 우선 다룹니다."
                />
             </div>

             {isYearEndEventActive() && (
               <div className="space-y-2 pt-4 border-t border-slate-100">
                 <label className="text-sm font-black text-slate-800 flex items-center gap-1.5">
                   <Sparkles className="w-4 h-4 text-rose-500" />
                   990원 사주 고객 특별가 할인코드 (선택)
                 </label>
                 {isHalfOffApplied && pass?.code ? (
                   <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 text-xs font-bold text-rose-700">
                     <span className="inline-flex items-center gap-1.5">
                       <CheckCircle2 className="w-4 h-4 text-rose-600 shrink-0" />
                       코드 {pass.code} 적용됨 ({formatWon(DEEP_REPORT_SALE_PRICE)} → {formatWon(amount)})
                     </span>
                     <span className="text-[11px] font-black text-rose-600">
                       {formatRemainingPassTime(pass.expiresAt)}
                     </span>
                   </div>
                 ) : (
                   <div className="flex gap-2">
                     <input
                       type="text"
                       value={promoInput}
                       onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                       placeholder="예: NY27-XXXX-XXXX"
                       className="flex-1 bg-white border border-slate-200 px-4 py-2.5 rounded-xl text-sm font-bold uppercase outline-none focus:ring-2 focus:ring-rose-400"
                     />
                     <button
                       type="button"
                       onClick={handleApplyPromoCode}
                       disabled={promoApplying}
                       className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shrink-0 disabled:opacity-40"
                     >
                       {promoApplying ? '확인 중...' : '적용'}
                     </button>
                   </div>
                 )}
                 {promoStatusMsg && (
                   <p className={`text-xs font-bold ${promoStatusMsg.type === 'ok' ? 'text-emerald-600' : 'text-rose-600'}`}>
                     {promoStatusMsg.text}
                   </p>
                 )}
               </div>
             )}
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-100">
           <div className="flex flex-col items-center gap-1.5 mb-4">
             <span className="px-3 py-1 bg-amber-50 text-amber-600 text-xs font-black rounded-full border border-amber-200 flex items-center gap-1">
               <Clock className="w-3 h-3" /> 결제 후 분석·검증에 약 하루가 걸려요 (주문 순차 제작)
             </span>
             <p className="text-xs font-bold text-slate-600">
               최종 결제 금액:{' '}
               {isHalfOffApplied ? (
                 <>
                   <span className="line-through text-slate-400 mr-1">{formatWon(regularSaleAmount)}</span>
                   <span className="text-rose-600 font-black">{formatWon(amount)} (사주 고객 특별가)</span>
                 </>
               ) : (
                 <span className="text-slate-900 font-black">{formatWon(amount)}</span>
               )}
             </p>
           </div>
           <button 
             onClick={handlePayment} 
             disabled={loading}
             className="w-full py-5 bg-[#0A0A0A] text-white rounded-2xl font-manrope font-bold text-lg shadow-xl hover:shadow-2xl hover:-translate-y-1 transition-all flex items-center justify-center gap-2"
           >
             {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : <span className="material-symbols-outlined">auto_awesome</span>}
             결제하고 리포트 신청하기
           </button>
           <InAppBrowserTip className="mt-3" />
           <p className="text-center text-xs text-slate-500 mt-4 font-bold leading-relaxed flex flex-col items-center gap-1">
             <span className="inline-flex items-center gap-1">
               <Info className="w-4 h-4 shrink-0" />
               개별 주문 제작 상품으로 작성 착수 후 전자상거래법 제17조 제2항에 따라 환불(청약철회)이 불가합니다.
             </span>
             <span className="font-medium text-slate-400">
               결제 시{' '}
               <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline text-slate-600 hover:text-violet-600">이용약관</a>
               {' '}및{' '}
               <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline text-slate-600 hover:text-violet-600">개인정보처리방침</a>
               에 동의하게 됩니다.
             </span>
           </p>
        </div>

        {preview && preview.length > 0 && (
          <div className="fixed left-[-9999px] top-0 pointer-events-none" aria-hidden="true">
            <Fortune2027ShareCard
              ref={shareCardRef}
              userName={session?.user?.user_metadata?.full_name || '나'}
              mbti={formData.mbti}
              rows={preview}
              meta={previewMeta}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default DeepReportApplyPage;
