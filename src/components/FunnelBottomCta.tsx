import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, MessageCircle, ArrowRight, Sparkles, Clock } from 'lucide-react';
import { DEEP_REPORT_ORIGINAL_PRICE, DEEP_REPORT_SALE_PRICE } from '../config/deepReportConfig';
import { KAKAO_CHANNEL_CHAT_URL, KAKAO_CONSULT_PRODUCTS, buildKakaoPromoInquiryText } from '../config/kakaoConsult';
import { YEAR_END_EVENT, isYearEndEventActive } from '../config/eventConfig';
import { usePromoPass, formatRemainingPassTime } from '../utils/promoPass';
import { track, trackOnce, trackGenerateLead } from '../utils/analytics';

interface FunnelBottomCtaProps {
  from?: string;
  onOpenDeepReport?: (() => void) | undefined;
  title?: string;
  subtitle?: string;
}

const FunnelBottomCta: React.FC<FunnelBottomCtaProps> = ({
  from = 'analysis_result',
  onOpenDeepReport,
  title = '방금 확인한 분석을 넘어, 내 인생의 결정적 해답이 필요하다면?',
  subtitle = '단건 요약 분석에서 다 다루지 못한 향후 3년 정밀 대운 리포트와 1:1 전문가 맞춤 상담을 이어서 받아보세요.',
}) => {
  const navigate = useNavigate();
  const { pass, verified, canUseDeepReport, canUseKakaoConsult } = usePromoPass();
  const eventActive = isYearEndEventActive();
  const showDeepHalfOff = verified && canUseDeepReport && Boolean(pass?.code);
  const showKakaoHalfOff = verified && canUseKakaoConsult && Boolean(pass?.code);
  const remainingText = formatRemainingPassTime(pass?.expiresAt);

  useEffect(() => {
    if (showDeepHalfOff || showKakaoHalfOff) {
      trackOnce('ny_event_cta_view', {
        from,
        deepHalfOff: showDeepHalfOff,
        kakaoHalfOff: showKakaoHalfOff,
      });
    }
  }, [from, showDeepHalfOff, showKakaoHalfOff]);

  const handleReportClick = () => {
    track('funnel_bottom_report_click', { from });
    if (showDeepHalfOff) {
      track('ny_event_report_click', { from });
    }
    if (onOpenDeepReport) {
      onOpenDeepReport();
    } else {
      navigate('/premium');
    }
  };

  const handleKakaoConsultClick = async () => {
    track('funnel_bottom_kakao_consult_click', { from });
    trackGenerateLead({
      from,
      leadType: 'kakao_consult',
      value: showKakaoHalfOff ? YEAR_END_EVENT.kakaoEventPrices.single : KAKAO_CONSULT_PRODUCTS.single.price,
      hasPromo: showKakaoHalfOff,
    });
    if (showKakaoHalfOff && pass?.code) {
      track('ny_event_kakao_copy', { from });
      try {
        await navigator.clipboard.writeText(buildKakaoPromoInquiryText(pass.code));
        alert(`990원 이용 고객 전용 50% 할인코드(${pass.code})가 복사되었습니다!\n카톡 채팅창에 붙여넣기 하시면 1문항 4,900원 · 3문항 9,900원으로 접수해 드립니다.`);
      } catch {
        alert(`카톡 상담 시 할인코드 '${pass.code}'를 함께 말씀해 주시면 50% 반값(4,900원/9,900원)이 적용됩니다.`);
      }
    }
    window.open(KAKAO_CHANNEL_CHAT_URL, '_blank', 'noopener,noreferrer');
  };

  return (
    <section className="mt-10 pt-8 border-t border-stone-200 space-y-5 text-left animate-fade-up">
      <div className="space-y-1.5 px-1">
        <p className="text-sm font-bold text-stone-500">
          {showDeepHalfOff || showKakaoHalfOff
            ? '연말·새해 990원 이용 고객 전용 · 특별 혜택 패스 발급 완료'
            : '심층 해답 · 1:1 전문가 솔루션'}
        </p>
        <h4 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight break-keep">
          {showDeepHalfOff || showKakaoHalfOff
            ? '방금 990원 분석을 이용하신 고객님께만 3년 리포트 특별가 & 1:1 상담 반값 혜택을 열어드렸어요!'
            : title}
        </h4>
        <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed break-keep">
          {subtitle}
        </p>
        {(showDeepHalfOff || showKakaoHalfOff) && remainingText && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-black mt-1">
            <Clock className="w-3.5 h-3.5" />
            <span>혜택 패스 유효기간: {remainingText} (코드: {pass?.code})</span>
          </div>
        )}
      </div>

      <div className="space-y-4">
        {/* 1. 3년 심층 사주 리포트 받기 */}
        <div className="rounded-2xl bg-slate-900 text-white p-6 sm:p-7 border border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {showDeepHalfOff ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500 text-white text-xs font-black">
                <Sparkles className="w-3.5 h-3.5" /> 990원 고객 특별가 적용 중
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-amber-200">
                <FileText className="w-4 h-4" /> A4 20장 분량 · 전문가 수기 검수
              </span>
            )}
            <span className="text-xs font-bold text-stone-300">비회원 즉시 신청 가능</span>
          </div>

          <div className="space-y-2">
            <h5 className="text-lg sm:text-xl font-bold leading-snug">
              3년 심층 사주 · MBTI 통합 리포트 받기
            </h5>
            <p className="text-sm sm:text-[15px] text-slate-200 leading-relaxed break-keep">
              향후 3년간의 대운·세운·월별 흐름부터 재물·이직·연애·결혼 타이밍까지 10년차 명리 전문가가 직접 대조·검수하여 PDF 리포트로 발송해 드립니다.
            </p>
          </div>

          {showDeepHalfOff ? (
            <div className="flex items-baseline gap-2.5 pt-1 flex-wrap">
              <span className="text-xs text-slate-400 line-through">
                {DEEP_REPORT_ORIGINAL_PRICE.toLocaleString()}원
              </span>
              <span className="text-sm text-slate-300 line-through">
                {DEEP_REPORT_SALE_PRICE.toLocaleString()}원
              </span>
              <span className="text-2xl font-black text-amber-300">
                {YEAR_END_EVENT.deepReportEventPrice.toLocaleString()}원
              </span>
              <span className="text-xs font-black text-rose-300">(특별가 66% OFF)</span>
            </div>
          ) : (
            <div className="flex items-baseline gap-2.5 pt-1">
              <span className="text-sm text-slate-400 line-through">
                {DEEP_REPORT_ORIGINAL_PRICE.toLocaleString()}원
              </span>
              <span className="text-xl font-bold text-amber-300">
                {DEEP_REPORT_SALE_PRICE.toLocaleString()}원
              </span>
              {eventActive && !pass && (
                <span className="text-xs font-bold text-rose-300">
                  · 990원 사주 이용 시 9,800원 특별가
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleReportClick}
            className="w-full py-4 px-5 rounded-xl bg-white hover:bg-stone-100 text-slate-950 font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors"
          >
            <span>{showDeepHalfOff ? '특별가로 3년 심층 리포트 받기' : '3년 심층 리포트 받기'}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>

        {/* 2. 카카오톡 1:1 상담하기 */}
        <div className="rounded-2xl bg-[#FAF7F0] border border-[#E6DFD1] p-6 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEE500] text-[#191919] text-xs font-bold">
              <MessageCircle className="w-3.5 h-3.5" />
              {showKakaoHalfOff ? '카카오톡 1:1 상담 · 50% 반값 적용' : '카카오톡 채널 1:1 상담'}
            </span>
            <span className="text-xs sm:text-sm font-semibold text-stone-700">평일 24시간 내 답변</span>
          </div>

          <div className="space-y-2">
            <h5 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              전문가 1:1 맞춤 사주 · 심리 상담하기
            </h5>
            <p className="text-sm sm:text-[15px] text-slate-700 leading-relaxed break-keep">
              “이 사람과 재회할 수 있을까요?”, “지금 이직해도 될까요?” 내 사주와 성향 결과를 바탕으로 가장 절실한 고민을 전문가에게 1:1로 직접 물어보세요.
            </p>
          </div>

          <div className="space-y-2 pt-1">
            {Object.values(KAKAO_CONSULT_PRODUCTS).map((p) => {
              const discountedPrice = YEAR_END_EVENT.kakaoEventPrices[p.id];
              return (
                <div
                  key={p.id}
                  className="bg-white border border-stone-200 rounded-xl px-4 py-2.5 flex items-center justify-between"
                >
                  <span className="text-sm font-semibold text-slate-800">{p.name}</span>
                  {showKakaoHalfOff ? (
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs text-slate-400 line-through">{p.price.toLocaleString()}원</span>
                      <span className="text-sm sm:text-base font-black text-rose-600">{discountedPrice.toLocaleString()}원</span>
                    </div>
                  ) : (
                    <span className="text-sm sm:text-base font-bold text-slate-950">{p.price.toLocaleString()}원</span>
                  )}
                </div>
              );
            })}
          </div>

          {showKakaoHalfOff && pass?.code && (
            <div className="bg-white/90 border border-amber-200 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-700">
              <span>내 50% 반값 할인코드</span>
              <span className="font-black text-rose-600 tracking-wider">{pass.code}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleKakaoConsultClick}
            className="w-full py-4 px-5 rounded-xl bg-[#FEE500] hover:bg-[#FDD835] text-[#191919] font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>{showKakaoHalfOff ? '할인코드 복사하고 반값 카톡 상담하기' : '카카오톡 1:1 상담하기'}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </section>
  );
};

export default FunnelBottomCta;
