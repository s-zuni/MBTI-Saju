import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { Loader2, Info, Clock, Sparkles, CheckCircle2 } from 'lucide-react';
import { requestPayment } from '../payment';
import { readGuestProfile } from '../hooks/useGuestProfile';
import { YEAR_END_EVENT, isYearEndEventActive } from '../config/eventConfig';
import { usePromoPass, savePendingDeepPromo, formatRemainingPassTime } from '../utils/promoPass';
import {
  DEEP_REPORT_ORIGINAL_PRICE,
  DEEP_REPORT_SALE_PRICE,
  DEEP_REPORT_DISCOUNT_RATE,
  DEEP_REPORT_TYPE_LABEL,
  formatWon,
  type DeepReportType,
} from '../config/deepReportConfig';

interface DeepReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: any;
  initialReportType?: string;
}

interface PreviewRow {
  year: number;
  ganji: string;
  partial: boolean;
  scores: { wealth: number; career: number; love: number; health: number };
  total: number;
}

const SCORE_LABELS: [keyof PreviewRow['scores'], string][] = [['wealth', '재물'], ['career', '커리어'], ['love', '인연'], ['health', '건강']];

const DeepReportModal: React.FC<DeepReportModalProps> = ({ isOpen, onClose, session, initialReportType }) => {
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [formData, setFormData] = useState({
    email: '',
    kakaoId: '',
    birthDate: '',
    birthTime: '',
    birthTimeLabel: '',
    mbti: '',
    gender: '',
    reportType: (initialReportType === 'saju' ? 'saju' : 'mbti_saju') as DeepReportType,
    specialRequest: '',
    reservationDate: '',
    partnerInfo: {
      includePartner: false,
      name: '',
      birthDate: '',
      birthTime: '',
      birthTimeLabel: '',
      mbti: '',
      relationship: 'lover',
      relationshipCustom: '',
    }
  });
  const { pass, verified, canUseDeepReport, applyManualCode } = usePromoPass();
  const isHalfOffApplied = Boolean(verified && canUseDeepReport && pass?.code);
  const amount = isHalfOffApplied ? YEAR_END_EVENT.deepReportEventPrice : DEEP_REPORT_SALE_PRICE;
  const [promoInput, setPromoInput] = useState('');
  const [promoStatusMsg, setPromoStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [promoApplying, setPromoApplying] = useState(false);
  const [availability, setAvailability] = useState<Record<string, boolean>>({});

  // 다음 4일 계산 (오늘 포함)
  const availableDates = React.useMemo(() => {
    return Array.from({ length: 4 }).map((_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      return (new Date(d.getTime() - (d.getTimezoneOffset() * 60000)).toISOString().split('T')[0] as string);
    });
  }, []);

  useEffect(() => {
    if (isOpen) {
      const setAllAvailable = () => {
        const newAvail: Record<string, boolean> = {};
        availableDates.forEach(d => {
          newAvail[d] = true;
        });
        setAvailability(newAvail);
        setFormData(prev => ({ ...prev, reservationDate: prev.reservationDate || availableDates[0] || "" }));
      };
      setAllAvailable();
    }
  }, [isOpen, availableDates]);

  useEffect(() => {
    if (!isOpen) return;
    const guest = readGuestProfile();
    const meta = session?.user?.user_metadata;
    setFormData(prev => ({
      ...prev,
      email: session?.user?.email || prev.email,
      birthDate: prev.birthDate || meta?.birth_date || guest.birthDate || '',
      birthTime: prev.birthTime || meta?.birth_time || '',
      mbti: prev.mbti || meta?.mbti || guest.mbti || '',
      gender: prev.gender || meta?.gender || guest.gender || '',
    }));
  }, [isOpen, session]);

  useEffect(() => {
    if (isOpen && initialReportType) {
      setFormData(prev => ({ ...prev, reportType: initialReportType === 'saju' ? 'saju' : 'mbti_saju' }));
    }
  }, [isOpen, initialReportType]);

  // ESC 키로 닫기
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleEsc);
    }
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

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
    } catch (e: any) {
      setPreview(null);
      setPreviewError(e.message || '미리보기를 불러오지 못했습니다.');
    } finally {
      setPreviewLoading(false);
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
      setPromoStatusMsg({
        type: 'ok',
        text: `50% 반값 할인코드(${res.pass.code})가 적용되었습니다! (${formatWon(YEAR_END_EVENT.deepReportEventPrice)})`,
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
    if (!formData.reservationDate) {
      setLoading(false);
      return alert('예약 일자를 선택해주세요.');
    }
    if (!formData.gender) {
      setLoading(false);
      return alert('성별을 선택해주세요. (대운의 순행/역행 계산에 필요합니다.)');
    }

    try {
      // 1. 심층 리포트 요청 데이터 생성
      const orderId = `DEEPREPORT_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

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
        reservation_date: formData.reservationDate,
        partner_info: formData.partnerInfo.includePartner ? {
          name: formData.partnerInfo.name,
          birth_info: `${formData.partnerInfo.birthDate} ${formData.partnerInfo.birthTime}`,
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
      
      const tossProductName = formData.reportType === 'saju'
        ? '3년 심층 결합 분석 리포트 (사주)'
        : '3년 심층 결합 분석 리포트 (MBTI+사주)';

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
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 bg-slate-950/90 backdrop-blur-xl flex justify-center items-end sm:items-center z-[1000] p-0 sm:p-6 overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl max-h-[92vh] bg-white rounded-t-[32px] sm:rounded-[32px] overflow-hidden flex flex-col sm:my-auto shadow-2xl">
        <button onClick={onClose} className="absolute top-6 right-6 p-2 bg-slate-100 rounded-full text-slate-500 hover:bg-slate-200 transition-colors z-10">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
        </button>

        <div className="p-8 md:p-10 pb-6 shrink-0 bg-[#0A0A0A] text-white">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl flex items-center justify-center shadow-lg">
              <span className="material-symbols-outlined text-white text-3xl">auto_awesome</span>
            </div>
          </div>
          <h2 className="text-3xl md:text-4xl font-newsreader font-light tracking-tight mb-4">운명 심층 분석 리포트 신청</h2>
          <p className="text-slate-400 text-base md:text-lg font-manrope font-light leading-relaxed max-w-2xl">
            <strong className="text-white font-medium">정밀 만세력 연산과 최신 MBTI 심리 모델의 교차 분석</strong>을 바탕으로, 전문가가 직접 당신만의 특별한 <span className="text-white italic underline underline-offset-4 decoration-white/30 font-medium">A4 20장 내외</span> 분량의 정밀 리포트를 작성해 드립니다.
          </p>
        </div>

        <div className="px-8 md:px-10 py-8 overflow-y-auto custom-scrollbar">
          
          <div className="flex flex-col items-center gap-2 mb-8">
            <span className={`px-4 py-2 text-xs font-black rounded-full shadow-lg tracking-widest uppercase ${
              isHalfOffApplied
                ? 'bg-gradient-to-r from-rose-500 to-violet-600 text-white shadow-rose-500/20'
                : 'bg-rose-500 text-white shadow-rose-500/20 animate-pulse'
            }`}>
              {isHalfOffApplied
                ? `990원 이용 고객 50% 반값 적용 중! (${formatWon(DEEP_REPORT_SALE_PRICE)} → ${formatWon(amount)})`
                : `출시 기념 ${DEEP_REPORT_DISCOUNT_RATE}% 특별 할인가 적용 중! (${formatWon(DEEP_REPORT_ORIGINAL_PRICE)} → ${formatWon(DEEP_REPORT_SALE_PRICE)})`}
            </span>
            {isHalfOffApplied && pass?.expiresAt && (
              <span className="text-xs font-bold text-rose-600">
                코드 {pass.code} 자동 적용 ({formatRemainingPassTime(pass.expiresAt)})
              </span>
            )}
          </div>

          <div className="space-y-6">
            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
               <div className="flex items-center gap-2 mb-3">
                 <span className="material-symbols-outlined text-slate-900">calendar_month</span>
                 <h3 className="text-sm font-black text-slate-900">리포트 예약 일자 선택 <span className="text-rose-500">*</span></h3>
               </div>
                <p className="text-xs text-slate-600 mb-4 font-bold flex flex-col gap-1.5 leading-relaxed">
                  <span className="flex items-center gap-1"><Info className="w-4 h-4 text-violet-600 shrink-0" /> 프리미엄 수기 분석을 받으실 예약 일자를 선택해주세요.</span>
                  <span className="text-rose-500 font-extrabold flex items-center gap-1">
                    <span className="material-symbols-outlined text-xs">info</span>
                    실제 분석과 정밀한 검증에 하루 정도 소요되므로 오늘 신청 시 빠르면 내일, 늦어도 이틀 뒤에 받아보실 수 있습니다.
                  </span>
                </p>
               <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {availableDates.map(date => {
                    const isAvailable = availability[date] !== false;
                    const isSelected = formData.reservationDate === date;
                    const dateObj = new Date(date);
                    const formattedDisplay = `${dateObj.getMonth() + 1}/${dateObj.getDate()} (${['일','월','화','수','목','금','토'][dateObj.getDay()]})`;
                    
                    return (
                      <button
                        type="button"
                        key={date}
                        disabled={!isAvailable}
                        onClick={() => setFormData({...formData, reservationDate: date})}
                        className={`py-3 px-2 rounded-xl border-2 text-center transition-all ${
                          !isAvailable 
                            ? 'bg-slate-100 border-transparent text-slate-400 cursor-not-allowed opacity-60' 
                            : isSelected
                              ? 'bg-violet-600 border-violet-600 text-white shadow-md shadow-violet-600/20'
                              : 'bg-white border-violet-200 text-slate-700 hover:border-violet-400'
                        }`}
                      >
                        <div className="font-black text-sm">{formattedDisplay}</div>
                        <div className={`text-[10px] font-bold mt-1 ${isSelected ? 'text-violet-200' : !isAvailable ? 'text-slate-400' : 'text-violet-500'}`}>
                          {!isAvailable ? '예약 마감' : '예약 가능'}
                        </div>
                      </button>
                    );
                  })}
               </div>
            </div>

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
                 </div>
               )}
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
               <label className="text-sm font-black text-slate-800">리포트 상품 선택 <span className="text-rose-500">*</span></label>
               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <button 
                    type="button"
                    onClick={() => setFormData({...formData, reportType: 'mbti_saju'})}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${formData.reportType === 'mbti_saju' ? 'border-violet-600 bg-violet-50/50 text-violet-700 font-bold' : 'border-slate-200 hover:border-slate-300 text-slate-600'}`}
                  >
                     <p className="font-bold text-sm mb-1 flex justify-between items-center">
                       <span>3년 사주 (MBTI 융합)</span>
                       <span className="flex items-center gap-1.5">
                         <span className="text-[10px] line-through text-slate-400 font-medium">{formatWon(DEEP_REPORT_ORIGINAL_PRICE)}</span>
                         <span className="text-xs font-black text-violet-600">{formatWon(DEEP_REPORT_SALE_PRICE)}</span>
                       </span>
                     </p>
                     <p className="text-[11px] opacity-70 font-medium leading-tight mt-1">내년부터 3년 세부 로드맵 & 성향</p>
                  </button>
                  <button 
                    type="button"
                    onClick={() => setFormData({...formData, reportType: 'saju'})}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${formData.reportType === 'saju' ? 'border-violet-600 bg-violet-50/50 text-violet-700 font-bold' : 'border-slate-200 hover:border-slate-300 text-slate-600'}`}
                  >
                     <p className="font-bold text-sm mb-1 flex justify-between items-center">
                       <span>3년 사주 (사주 전용)</span>
                       <span className="flex items-center gap-1.5">
                         <span className="text-[10px] line-through text-slate-400 font-medium">{formatWon(DEEP_REPORT_ORIGINAL_PRICE)}</span>
                         <span className="text-xs font-black text-violet-600">{formatWon(DEEP_REPORT_SALE_PRICE)}</span>
                       </span>
                     </p>
                     <p className="text-[11px] opacity-70 font-medium leading-tight mt-1">전통 명리학 관점 집중 해독</p>
                  </button>
               </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-slate-100">
                 <div className="flex items-center justify-between">
                   <label className="text-sm font-black text-slate-800">상대방 정보 포함 (궁합 분석)</label>
                   <button 
                     type="button"
                     onClick={() => setFormData(prev => ({...prev, partnerInfo: {...prev.partnerInfo, includePartner: !prev.partnerInfo.includePartner}}))}
                     className={`w-12 h-6 rounded-full transition-all relative ${formData.partnerInfo.includePartner ? 'bg-violet-600' : 'bg-slate-200'}`}
                   >
                     <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${formData.partnerInfo.includePartner ? 'left-7' : 'left-1'}`} />
                   </button>
                 </div>
                 
                 {formData.partnerInfo.includePartner && (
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
                   990원 사주 고객 50% 반값 할인코드 (선택)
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

        <div className="p-8 border-t border-slate-100 bg-slate-50 shrink-0">
           <div className="flex flex-col items-center gap-1.5 mb-4">
             <span className="px-3 py-1 bg-amber-50 text-amber-600 text-xs font-black rounded-full border border-amber-200 animate-pulse flex items-center gap-1">
               <Clock className="w-3 h-3" /> 실시간 분석 진행 중! (주문 순차 제작)
             </span>
             <p className="text-xs font-bold text-slate-600">
               최종 결제 금액:{' '}
               {isHalfOffApplied ? (
                 <>
                   <span className="line-through text-slate-400 mr-1">{formatWon(DEEP_REPORT_SALE_PRICE)}</span>
                   <span className="text-rose-600 font-black">{formatWon(amount)} (50% 반값 적용)</span>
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
      </div>
      <style dangerouslySetInnerHTML={{__html: `
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 4px; }
      `}} />
    </div>
  );
};

export default DeepReportModal;
