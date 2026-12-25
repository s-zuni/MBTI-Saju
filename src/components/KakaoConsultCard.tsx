import React from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, ChevronRight, Sparkles, Clock, FileText } from 'lucide-react';
import {
    KAKAO_CHANNEL_CHAT_URL,
    KAKAO_CONSULT_PRODUCTS,
    KAKAO_CONSULT_RESPONSE_TEXT,
    buildKakaoPromoInquiryText,
} from '../config/kakaoConsult';
import { YEAR_END_EVENT, isYearEndEventActive } from '../config/eventConfig';
import { usePromoPass, formatRemainingPassTime } from '../utils/promoPass';
import { track, trackGenerateLead } from '../utils/analytics';

interface KakaoConsultCardProps {
    /** 퍼널 측정용 노출 위치 (예: 'home', 'support', 'premium', 'consultation') */
    from: string;
    /** compact: 한 줄 버튼형, full: 카드형 */
    variant?: 'compact' | 'full';
    /** true이면 메인 화면 등에서 가격 숫자를 숨기고 상담 가치 중심으로 노출 */
    hidePrice?: boolean;
    className?: string;
}

const KakaoConsultCard: React.FC<KakaoConsultCardProps> = ({ from, variant = 'full', hidePrice = false, className = '' }) => {
    const { pass, verified, canUseKakaoConsult } = usePromoPass();
    const showHalfOff = verified && canUseKakaoConsult && Boolean(pass?.code);
    const eventActive = isYearEndEventActive();
    const { single, triple } = KAKAO_CONSULT_PRODUCTS;

    const handleClick = async (e?: React.MouseEvent) => {
        track('kakao_consult_click', { from });
        trackGenerateLead({
            from,
            leadType: 'kakao_consult',
            value: showHalfOff ? YEAR_END_EVENT.kakaoEventPrices.single : single.price,
            hasPromo: showHalfOff,
        });
        if (showHalfOff && pass?.code) {
            e?.preventDefault();
            track('ny_event_kakao_copy', { from });
            try {
                await navigator.clipboard.writeText(buildKakaoPromoInquiryText(pass.code));
                alert(`990원 이용 고객 전용 50% 할인코드(${pass.code})가 복사되었습니다!\n카톡 채팅창에 붙여넣기 하시면 1문항 4,900원 · 3문항 9,900원으로 접수해 드립니다.`);
            } catch {
                alert(`카톡 상담 시 할인코드 '${pass.code}'를 함께 말씀해 주시면 50% 반값(4,900원/9,900원)이 적용됩니다.`);
            }
            window.open(KAKAO_CHANNEL_CHAT_URL, '_blank', 'noopener,noreferrer');
        }
    };

    if (variant === 'compact') {
        return (
            <a
                href={KAKAO_CHANNEL_CHAT_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleClick}
                className={`w-full p-5 bg-[#FEE500] rounded-3xl flex items-center gap-4 hover:brightness-95 transition-all ${className}`}
            >
                <div className="w-12 h-12 bg-black/10 rounded-2xl flex items-center justify-center text-[#191919] shrink-0">
                    <MessageCircle size={24} />
                </div>
                <div className="text-left flex-1 min-w-0">
                    <h3 className="font-black text-[#191919]">
                        {showHalfOff ? '카톡 1:1 사주 상담 50% 반값 받기' : '카톡으로 1:1 사주 상담받기'}
                    </h3>
                    <p className="text-xs text-[#191919]/75 font-medium mt-0.5">
                        {showHalfOff
                            ? `${YEAR_END_EVENT.kakaoEventPrices.single.toLocaleString()}원부터 (990원 고객 특가) · ${KAKAO_CONSULT_RESPONSE_TEXT}`
                            : `${single.price.toLocaleString()}원부터 · ${KAKAO_CONSULT_RESPONSE_TEXT}`}
                    </p>
                </div>
                <ChevronRight className="text-[#191919]/50 shrink-0" size={20} />
            </a>
        );
    }

    return (
        <div className={`bg-white rounded-3xl border border-slate-200 p-6 md:p-8 ${className}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <p className="text-xs font-black text-violet-600 tracking-widest">카카오톡 1:1 상담</p>
                {showHalfOff && pass?.expiresAt && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-600 text-[11px] font-black">
                        <Clock size={12} /> {formatRemainingPassTime(pass.expiresAt)}
                    </span>
                )}
            </div>

            {showHalfOff && (
                <div className="mb-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500 text-white text-xs font-black">
                    <Sparkles size={13} />{' '}
                    {hidePrice
                        ? '사주 이용 고객 전용 50% 혜택 패스 적용 가능'
                        : '990원 사주 이용 고객 50% 반값 혜택 적용됨'}
                </div>
            )}

            <h3 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight mb-2">
                고민 하나만 콕 집어, 카톡으로 물어보세요
            </h3>
            <p className="text-sm text-slate-500 font-medium leading-relaxed mb-5">
                사주와 MBTI를 함께 보고, 운세 서비스 전문가가 AI 분석 초안을 직접 검수해 답변드려요.
            </p>

            {hidePrice ? (
                <ul className="space-y-2 mb-5">
                    <li className="rounded-2xl bg-slate-50 px-4 py-3">
                        <p className="text-sm font-bold text-slate-800">핵심 고민 1문항 집중 풀이</p>
                        <p className="text-xs text-slate-500 mt-0.5">사주·MBTI 교차 분석으로 지금 가장 급한 고민 해답</p>
                    </li>
                    <li className="rounded-2xl bg-slate-50 px-4 py-3">
                        <p className="text-sm font-bold text-slate-800">심층 고민 3문항 종합 상담</p>
                        <p className="text-xs text-slate-500 mt-0.5">연애·진로·재물 등 복합 고민을 한 번에 정리</p>
                    </li>
                </ul>
            ) : (
                <ul className="space-y-2 mb-5">
                    {[single, triple].map(p => {
                        const eventPrice = YEAR_END_EVENT.kakaoEventPrices[p.id];
                        return (
                            <li key={p.id} className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                                <span className="text-sm font-bold text-slate-800">{p.name}</span>
                                {showHalfOff ? (
                                    <span className="flex items-baseline gap-2">
                                        <span className="text-xs text-slate-400 line-through">{p.price.toLocaleString()}원</span>
                                        <span className="text-sm font-black text-rose-600">{eventPrice.toLocaleString()}원</span>
                                    </span>
                                ) : (
                                    <span className="text-sm font-black text-slate-900">{p.price.toLocaleString()}원</span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            {showHalfOff && pass?.code ? (
                <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>내 전용 50% 할인코드</span>
                    <span className="font-black text-rose-600 tracking-wider">{pass.code}</span>
                </div>
            ) : !hidePrice && eventActive && (
                <p className="mb-4 rounded-2xl bg-violet-50 border border-violet-100 px-4 py-2.5 text-xs font-bold text-violet-700 text-center">
                    990원 사주 이용 고객님은 1:1 상담 50% 반값(4,900원 / 9,900원) 패스가 자동 발급됩니다.
                </p>
            )}

            {hidePrice ? (
                <>
                    <Link
                        to="/consult/kakao"
                        onClick={() => track('kakao_consult_form_click', { from })}
                        className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 hover:bg-slate-800 transition-all"
                    >
                        <FileText size={16} />
                        상담 안내 및 접수하기
                    </Link>
                    <a
                        href={KAKAO_CHANNEL_CHAT_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={handleClick}
                        className="mt-2.5 w-full py-3.5 bg-[#FEE500] text-[#191919] rounded-2xl font-black text-sm flex items-center justify-center gap-2 hover:brightness-95 transition-all"
                    >
                        <MessageCircle size={18} />
                        카카오톡 채널로 바로 문의하기
                    </a>
                    <p className="mt-3 text-[11px] text-slate-400 leading-relaxed text-center">
                        {KAKAO_CONSULT_RESPONSE_TEXT} · 답변 발송 전 전액 환불
                    </p>
                </>
            ) : (
                <>
                    <a
                        href={KAKAO_CHANNEL_CHAT_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={handleClick}
                        className="w-full py-4 bg-[#FEE500] text-[#191919] rounded-2xl font-black flex items-center justify-center gap-2 hover:brightness-95 transition-all"
                    >
                        <MessageCircle size={20} />
                        {showHalfOff ? '할인코드 복사하고 반값 상담 시작하기' : '카카오톡 채널로 상담 시작하기'}
                    </a>
                    <Link
                        to="/consult/kakao"
                        onClick={() => track('kakao_consult_form_click', { from })}
                        className="mt-2.5 w-full py-3.5 bg-slate-900 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 hover:bg-slate-800 transition-all"
                    >
                        <FileText size={16} />
                        온라인으로 먼저 접수하고 입금 안내 받기
                    </Link>
                    <p className="mt-3 text-[11px] text-slate-400 leading-relaxed text-center">
                        {KAKAO_CONSULT_RESPONSE_TEXT} · 계좌이체 결제 · 답변 발송 전 전액 환불
                    </p>
                </>
            )}
        </div>
    );
};

export default KakaoConsultCard;
