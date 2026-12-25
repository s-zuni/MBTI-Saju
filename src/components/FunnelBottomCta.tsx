import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  MessageCircle,
  ArrowRight,
  Sparkles,
  Clock,
  Send,
  Download,
  Loader2,
} from 'lucide-react';
import {
  DEEP_REPORT_ORIGINAL_PRICE,
  DEEP_REPORT_SALE_PRICE,
  DEEP_REPORT_COUPLE_SALE_PRICE,
} from '../config/deepReportConfig';
import { SERVICE_COSTS } from '../config/creditConfig';
import { KAKAO_CHANNEL_CHAT_URL, KAKAO_CONSULT_PRODUCTS, buildKakaoPromoInquiryText } from '../config/kakaoConsult';
import { YEAR_END_EVENT, isYearEndEventActive } from '../config/eventConfig';
import { usePromoPass, formatRemainingPassTime } from '../utils/promoPass';
import { useGuestProfile } from '../hooks/useGuestProfile';
import { generateImage } from '../utils/exportUtils';
import { track, trackOnce, trackGenerateLead, trackFileDownload, trackShare } from '../utils/analytics';
import Fortune2027ShareCard, { PreviewMetaInfo, PreviewScoreRow } from './Fortune2027ShareCard';
import FortuneAlertLeadBox from './FortuneAlertLeadBox';

interface FunnelBottomCtaProps {
  from?: string;
  onOpenDeepReport?: (() => void) | undefined;
  title?: string;
  subtitle?: string;
}

const FOLLOWUP_CHIPS = [
  '2027년 상반기에 이직·이동해도 괜찮을까요?',
  '그 사람과 관계가 다시 가까워질 타이밍은?',
  '내 사주에서 돈이 새는 습관과 지키는 법은?',
];

const SCORE_COLUMNS: Array<[keyof PreviewScoreRow['scores'], string]> = [
  ['wealth', '재물'],
  ['career', '커리어'],
  ['love', '인연'],
  ['health', '건강'],
];

const FunnelBottomCta: React.FC<FunnelBottomCtaProps> = ({
  from = 'analysis_result',
  onOpenDeepReport,
  title = '방금 확인한 분석을 넘어, 내 향후 3년 흐름과 해답이 필요하다면',
  subtitle = '추가 질문, 3개년 결정론적 운세 점수표, 전문가 1:1 상담까지 한 번에 이어서 확인해 보세요.',
}) => {
  const navigate = useNavigate();
  const { profile } = useGuestProfile();
  const { pass, verified, canUseDeepReport, canUseKakaoConsult } = usePromoPass();
  const eventActive = isYearEndEventActive();
  const showDeepDiscount = verified && canUseDeepReport && Boolean(pass?.code);
  const showKakaoHalfOff = verified && canUseKakaoConsult && Boolean(pass?.code);
  const remainingText = formatRemainingPassTime(pass?.expiresAt);

  const deepPromoPrice = pass?.deepReportPrice ?? YEAR_END_EVENT.deepReportEventPrice;
  const deepDiscountPct = Math.round(
    ((DEEP_REPORT_ORIGINAL_PRICE - deepPromoPrice) / DEEP_REPORT_ORIGINAL_PRICE) * 100
  );

  // 1단: 인라인 AI 후속 질문
  const [followUpText, setFollowUpText] = useState('');

  // 2단: 개인화 3개년 운세 점수표 자동 선렌더링 + 9:16 카드 저장
  const [previewRows, setPreviewRows] = useState<PreviewScoreRow[] | null>(null);
  const [previewMeta, setPreviewMeta] = useState<PreviewMetaInfo | undefined>(undefined);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [isDownloadingCard, setIsDownloadingCard] = useState(false);
  const shareCardRef = useRef<HTMLDivElement>(null);

  const previewCacheKey = useMemo(() => {
    if (!profile.birthDate || (profile.gender !== 'female' && profile.gender !== 'male')) return null;
    return `mbtiju_preview_${profile.birthDate}_${profile.birthTime || ''}_${profile.gender}`;
  }, [profile.birthDate, profile.birthTime, profile.gender]);

  useEffect(() => {
    if (!previewCacheKey) return;
    let active = true;

    try {
      const cached = sessionStorage.getItem(previewCacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as { rows?: PreviewScoreRow[]; meta?: PreviewMetaInfo };
        if (Array.isArray(parsed.rows) && parsed.rows.length > 0) {
          setPreviewRows(parsed.rows);
          setPreviewMeta(parsed.meta);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }

    (async () => {
      setPreviewLoading(true);
      try {
        const res = await fetch('/api/report-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            birthInfo: `${profile.birthDate} ${profile.birthTime || ''}`.trim(),
            gender: profile.gender,
          }),
        });
        const data = await res.json();
        if (!active) return;
        if (res.ok && data?.success && Array.isArray(data.rows)) {
          setPreviewRows(data.rows);
          setPreviewMeta(data.meta);
          try {
            sessionStorage.setItem(
              previewCacheKey,
              JSON.stringify({ rows: data.rows, meta: data.meta })
            );
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // silent fail — fallback card remains usable
      } finally {
        if (active) setPreviewLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [previewCacheKey, profile.birthDate, profile.birthTime, profile.gender]);

  useEffect(() => {
    if (showDeepDiscount || showKakaoHalfOff) {
      trackOnce('ny_event_cta_view', {
        from,
        deepHalfOff: showDeepDiscount,
        kakaoHalfOff: showKakaoHalfOff,
      });
    }
  }, [from, showDeepDiscount, showKakaoHalfOff]);

  const handleFollowUpSubmit = (rawQuery?: string) => {
    const q = (rawQuery ?? followUpText).trim();
    track('inline_followup_chat_click', { from, hasQuery: Boolean(q) });
    if (q) {
      navigate(`/saju?q=${encodeURIComponent(q)}`);
    } else {
      navigate('/saju');
    }
  };

  const handleReportClick = () => {
    track('funnel_bottom_report_click', { from });
    if (showDeepDiscount) {
      track('ny_event_report_click', { from });
    }
    if (onOpenDeepReport) {
      onOpenDeepReport();
    } else {
      navigate('/premium');
    }
  };

  const handleDownload2027Card = async () => {
    if (!shareCardRef.current || !previewRows) return;
    setIsDownloadingCard(true);
    track('fortune_2027_card_download', { from });
    try {
      const ok = await generateImage(
        shareCardRef.current,
        `MBTIJU_2027_Fortune_${Date.now()}`,
        2,
        {
          title: '2027 정미년 운의 지도 | MBTIJU',
          text: `${profile.name || '나'}님의 2027 보완 오행과 3개년 운세 흐름 카드`,
          backgroundColor: '#FAF7F0',
        }
      );
      if (ok) {
        trackFileDownload({ fileType: 'image', contentType: 'fortune_2027_card', itemId: 'DEEPREPORT' });
        trackShare({ method: 'story_download', contentType: 'fortune_2027_card', itemId: 'DEEPREPORT' });
      }
    } catch {
      alert('이미지 저장 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setIsDownloadingCard(false);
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
        alert(
          `사주 이용 고객 전용 50% 할인코드(${pass.code})가 복사되었습니다.\n카카오톡 채팅창에 붙여넣기 하시면 1문항 4,900원 · 3문항 9,900원으로 접수해 드립니다.`
        );
      } catch {
        alert(`카카오톡 상담 시 할인코드 '${pass.code}'를 함께 말씀해 주시면 50% 할인이 적용됩니다.`);
      }
    }
    window.open(KAKAO_CHANNEL_CHAT_URL, '_blank', 'noopener,noreferrer');
  };

  const visibleScoreRows = previewRows ? previewRows.slice(0, 4) : [];

  return (
    <section id="funnel-bottom-cta" className="mt-10 pt-8 border-t border-slate-200 space-y-5 text-left">
      <div className="space-y-1.5 px-1">
        <p className="text-xs font-bold text-violet-600">
          {showDeepDiscount || showKakaoHalfOff
            ? '이용 고객 전용 특별 혜택 패스 발급됨'
            : '다음 단계 이어서 확인하기'}
        </p>
        <h4 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight break-keep">
          {showDeepDiscount || showKakaoHalfOff
            ? '방금 이용하신 고객님께 3년 리포트 1만 원 추가 할인과 1:1 상담 반값 혜택이 열렸습니다.'
            : title}
        </h4>
        <p className="text-sm text-slate-600 leading-relaxed break-keep">{subtitle}</p>
        {(showDeepDiscount || showKakaoHalfOff) && remainingText && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 text-white text-xs font-semibold mt-1">
            <Clock className="w-3.5 h-3.5 text-violet-300" />
            <span>
              유효기간 {remainingText} · 코드 {pass?.code}
            </span>
          </div>
        )}
      </div>

      {/* 1단: 인라인 AI 후속 질문 → AI_CHAT_5 (490원) */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h5 className="text-base font-bold text-slate-900">
              방금 나온 사주에서 한 가지만 더 물어보기
            </h5>
            <p className="text-xs text-slate-500">
              내 원국을 반영한 AI 상담으로 궁금한 질문을 5회까지 이어서 확인할 수 있습니다.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold shrink-0">
            5회권 {SERVICE_COSTS.AI_CHAT_5.toLocaleString()}원
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {FOLLOWUP_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleFollowUpSubmit(chip)}
              className="text-left px-3 py-2 rounded-xl bg-slate-50 hover:bg-violet-50 border border-slate-200 hover:border-violet-200 text-xs font-medium text-slate-700 hover:text-violet-700 transition-colors"
            >
              {chip}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleFollowUpSubmit();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={followUpText}
            onChange={(e) => setFollowUpText(e.target.value)}
            placeholder="궁금한 질문을 직접 입력해 보세요"
            className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-[16px] text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
          />
          <button
            type="submit"
            className="px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>AI 상담 이어가기</span>
          </button>
        </form>
      </div>

      {/* 2단: 개인화 3개년 점수표 자동 선렌더링 + 3년 심층 리포트 업셀 + 9:16 개운 카드 무료 저장 */}
      <div className="rounded-2xl bg-slate-900 text-white p-6 sm:p-7 border border-slate-800 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300">
            <FileText className="w-4 h-4" />
            {showDeepDiscount
              ? `이용 고객 특가 ${deepDiscountPct}% 할인 적용`
              : 'A4 20장 내외 · 만세력 계산 기반 PDF'}
          </span>
          <span className="text-xs font-medium text-slate-300">비회원 즉시 신청</span>
        </div>

        <div className="space-y-1.5">
          <h5 className="text-lg sm:text-xl font-bold leading-snug">
            3년 심층 사주 · MBTI 통합 리포트
          </h5>
          <p className="text-sm text-slate-300 leading-relaxed break-keep">
            {previewMeta
              ? `${previewMeta.dayMasterKo}(${previewMeta.dayMasterHanja}) 원국 기준, 향후 3년 중 흐름이 가장 강한 해는 ${previewMeta.bestYear}년입니다. 월별 좋은 달과 조심할 달까지 36개월 지도로 정리해 드립니다.`
              : '향후 3년간의 대운·세운·월별 흐름부터 재물·이직·연애 타이밍까지 한 권의 PDF 리포트로 받아보세요.'}
          </p>
        </div>

        {/* 결정론적 3개년 점수표 미리보기 */}
        {previewLoading ? (
          <div className="rounded-xl bg-slate-800/70 border border-slate-700 p-4 flex items-center gap-2.5 text-xs text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-violet-300" />
            <span>입력하신 생년월일 기준 3개년 점수표를 계산하고 있습니다...</span>
          </div>
        ) : (
          visibleScoreRows.length > 0 && (
            <div className="rounded-xl bg-slate-800/80 border border-slate-700 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-700 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">내 무료 3개년 운세 점수표</span>
                {previewMeta && (
                  <span className="text-violet-300 font-semibold">
                    보완 오행: {previewMeta.yongshinKo}
                  </span>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-center text-xs">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-700/80">
                      <th className="py-2 px-3 text-left font-medium">연도</th>
                      {SCORE_COLUMNS.map(([key, label]) => (
                        <th key={key} className="py-2 px-2 font-medium">
                          {label}
                        </th>
                      ))}
                      <th className="py-2 px-3 font-medium">총점</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleScoreRows.map((row) => {
                      const isPeak = previewMeta?.bestYear === row.year && !row.partial;
                      return (
                        <tr
                          key={row.year}
                          className={`border-b border-slate-700/40 last:border-b-0 ${
                            isPeak ? 'bg-violet-950/50' : ''
                          }`}
                        >
                          <td className="py-2 px-3 text-left font-semibold text-white whitespace-nowrap">
                            {row.year}년
                            {row.partial && (
                              <span className="ml-1.5 text-[10px] text-slate-300 font-normal">
                                남은 기간
                              </span>
                            )}
                            {isPeak && (
                              <span className="ml-1.5 text-[10px] text-violet-300 font-bold">
                                상승기
                              </span>
                            )}
                          </td>
                          {SCORE_COLUMNS.map(([key]) => (
                            <td key={key} className="py-2 px-2 text-slate-200 tabular-nums">
                              {row.scores[key]}/5
                            </td>
                          ))}
                          <td className="py-2 px-3 font-bold text-white tabular-nums">
                            {row.total}/20
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}

        {/* 가격 요약 */}
        <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="text-xs text-slate-400 line-through">
              {DEEP_REPORT_ORIGINAL_PRICE.toLocaleString()}원
            </span>
            {showDeepDiscount ? (
              <>
                <span className="text-sm text-slate-300 line-through">
                  {DEEP_REPORT_SALE_PRICE.toLocaleString()}원
                </span>
                <span className="text-2xl font-black text-white">
                  {deepPromoPrice.toLocaleString()}원
                </span>
              </>
            ) : (
              <span className="text-2xl font-black text-white">
                {DEEP_REPORT_SALE_PRICE.toLocaleString()}원
              </span>
            )}
            {eventActive && !showDeepDiscount && (
              <span className="text-xs text-violet-300 font-semibold">
                990원 이상 이용 시 {YEAR_END_EVENT.deepReportEventPrice.toLocaleString()}원
              </span>
            )}
          </div>
          <span className="text-xs text-slate-400">
            2인 커플 합본 {DEEP_REPORT_COUPLE_SALE_PRICE.toLocaleString()}원
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleReportClick}
            className="flex-1 py-3.5 px-5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <span>
              {showDeepDiscount
                ? `특가 ${deepPromoPrice.toLocaleString()}원으로 심층 리포트 받기`
                : '36개월 심층 리포트 받기'}
            </span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

          {previewRows && previewRows.length > 0 && (
            <button
              type="button"
              disabled={isDownloadingCard}
              onClick={handleDownload2027Card}
              className="py-3.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60"
            >
              {isDownloadingCard ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>2027 카드 무료 저장</span>
            </button>
          )}
        </div>
      </div>

      {/* 3단: 카카오톡 1:1 상담 카드 */}
      <div className="rounded-2xl bg-[#FAF7F0] border border-[#E6DFD1] p-6 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEE500] text-[#191919] text-xs font-bold">
            <MessageCircle className="w-3.5 h-3.5" />
            {showKakaoHalfOff ? '카카오톡 1:1 상담 · 50% 할인' : '카카오톡 채널 1:1 상담'}
          </span>
          <span className="text-xs font-semibold text-stone-600">평일 24시간 내 답변</span>
        </div>

        <div className="space-y-1.5">
          <h5 className="text-lg font-bold text-slate-900 leading-snug">
            전문가 1:1 맞춤 사주 · 심리 상담
          </h5>
          <p className="text-sm text-slate-700 leading-relaxed break-keep">
            AI 분석 초안에 운세 서비스 전문가의 직접 검수를 더해, 가장 궁금한 고민에 대해 평일 기준 24시간 이내 맞춤 답변을 전달해 드립니다.
          </p>
        </div>

        <div className="space-y-2">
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
                    <span className="text-xs text-slate-400 line-through">
                      {p.price.toLocaleString()}원
                    </span>
                    <span className="text-sm font-black text-slate-950">
                      {discountedPrice.toLocaleString()}원
                    </span>
                  </div>
                ) : (
                  <span className="text-sm font-bold text-slate-950">
                    {p.price.toLocaleString()}원
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {showKakaoHalfOff && pass?.code && (
          <div className="bg-white border border-stone-200 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-violet-600" />
              내 50% 할인코드
            </span>
            <span className="font-black text-slate-950 tracking-wider">{pass.code}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleKakaoConsultClick}
          className="w-full py-3.5 px-5 rounded-xl bg-[#FEE500] hover:bg-[#FDD835] text-[#191919] font-bold text-sm flex items-center justify-center gap-2 transition-colors"
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span>{showKakaoHalfOff ? '할인코드 복사하고 카톡 상담하기' : '카카오톡 1:1 상담하기'}</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      </div>

      {/* 무료 월운·입춘 이메일 알림 구독 */}
      <FortuneAlertLeadBox source={from} />

      {/* Off-screen 9:16 2027 Fortune Share Card */}
      {previewRows && previewRows.length > 0 && (
        <div className="fixed left-[-9999px] top-0 pointer-events-none" aria-hidden="true">
          <Fortune2027ShareCard
            ref={shareCardRef}
            userName={profile.name}
            mbti={profile.mbti}
            rows={previewRows}
            meta={previewMeta}
          />
        </div>
      )}
    </section>
  );
};

export default FunnelBottomCta;
