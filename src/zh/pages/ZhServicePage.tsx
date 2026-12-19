import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowRight, Loader2, Lock, RefreshCw, Shuffle, Sparkles } from 'lucide-react';
import ZhLayout from '../components/ZhLayout';
import { ZhConsent, ZhExtraFields, ZhPersonFields } from '../components/ZhForms';
import ZhSajuChart from '../components/ZhSajuChart';
import { ZhMateHeader, ZhResultCards } from '../components/ZhResultView';
import ZhMoreServices from '../components/ZhMoreServices';
import {
  approxCny,
  getZhService,
  TAROT_SPREADS,
  TAROT_ZH,
  zhPriceLabel,
  type ZhExtraInput,
  type ZhProfileInput,
} from '../data';
import { useZhAnalysis, ZH_ERROR_TEXT } from '../useZhAnalysis';
import { useZhTitle } from '../ZhShell';
import { zt } from '../script';
import { useGuestProfile } from '../../hooks/useGuestProfile';
import { safeCalculateSaju } from '../../utils/sajuUtils';
import { getServicePrice } from '../../config/creditConfig';
import { TAROT_DECK, type TarotCard } from '../../data/tarotDeck';
import { peekPaidServiceTicket, startServicePayment } from '../../utils/servicePayCheckout';

const DEFAULT_EXTRA: ZhExtraInput = {
  partner: { name: '', gender: 'male', birthDate: '', birthTime: '', mbti: '' },
  relationType: 'lover',
  question: '',
  tripType: 'domestic',
  region: '',
  duration: 3,
  requirements: '',
  businessField: '',
  desiredCompany: '',
  desiredRole: '',
  currentJob: '',
  desiredJob: '',
  separationDate: '',
  separationReason: '',
  tarotSpread: 'daily',
  tarotCards: [],
};

interface ZhPayload {
  body: Record<string, unknown>;
  profile: ZhProfileInput;
  extra: ZhExtraInput;
}

const ZhServicePage: React.FC = () => {
  const { key } = useParams();
  const service = getZhService(key);
  useZhTitle(service ? `${service.title} · 韓國人世代喜愛的傳統運勢 | MBTIJU` : 'MBTIJU');

  const { profile: savedProfile, updateProfile } = useGuestProfile();
  const [profile, setProfile] = useState<ZhProfileInput>({
    name: savedProfile.name,
    gender: savedProfile.gender,
    birthDate: savedProfile.birthDate,
    birthTime: savedProfile.birthTime,
    mbti: savedProfile.mbti,
  });
  const [extra, setExtra] = useState<ZhExtraInput>(DEFAULT_EXTRA);
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [formError, setFormError] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [paying, setPaying] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [deck, setDeck] = useState<TarotCard[]>(() => [...TAROT_DECK].sort(() => Math.random() - 0.5));

  const analysis = useZhAnalysis(service?.key || 'none');
  const lastRunRef = useRef<{ body: Record<string, unknown>; token: string | null } | null>(null);
  const autoRanRef = useRef(false);
  const resultTopRef = useRef<HTMLDivElement>(null);

  const saju = useMemo(
    () => (profile.birthDate ? safeCalculateSaju(profile.birthDate, profile.birthTime || null, profile.gender) : null),
    [profile.birthDate, profile.birthTime, profile.gender]
  );

  // 결제 후 복귀: 티켓이 있으면 결제 당시 입력값으로 자동 분석
  useEffect(() => {
    if (!service || !service.serviceType || autoRanRef.current) return;
    const ticket = peekPaidServiceTicket(service.acceptTypes);
    if (!ticket?.receiptToken) return;
    autoRanRef.current = true;
    const payload = ticket.payload as ZhPayload | null;
    if (payload?.profile) setProfile(payload.profile);
    if (payload?.extra) setExtra(payload.extra);
    if (payload?.body) {
      lastRunRef.current = { body: payload.body, token: ticket.receiptToken };
      analysis.run(service.endpoint, payload.body, ticket.receiptToken);
    } else {
      // 결제 정보는 남았지만 입력값이 사라진 경우: 다시 입력 후 바로 분석
      lastRunRef.current = { body: {}, token: ticket.receiptToken };
      setShowForm(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service?.key]);

  useEffect(() => {
    if (analysis.status === 'loading' || analysis.status === 'done') {
      resultTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [analysis.status]);

  if (!service) return <Navigate to="/zh" replace />;

  const price = service.serviceType ? getServicePrice(service.serviceType) : 0;
  const needsPartner = service.fields.includes('partner');
  const isTarot = service.renderer === 'tarot';
  const spread = TAROT_SPREADS.find(s => s.value === extra.tarotSpread) || TAROT_SPREADS[0]!;

  const patchProfile = (patch: Partial<ZhProfileInput>) => setProfile(prev => ({ ...prev, ...patch }));
  const patchExtra = (patch: Partial<ZhExtraInput>) => setExtra(prev => ({ ...prev, ...patch }));

  const validate = (): string => {
    if (!profile.birthDate) return '請輸入你的出生日期。';
    if (!saju) return '請輸入有效的出生日期（1900～2050 年）。';
    if (needsPartner) {
      if (!extra.partner.birthDate) return '請輸入對方的出生日期。';
      if (!safeCalculateSaju(extra.partner.birthDate, extra.partner.birthTime || null, extra.partner.gender)) return '請輸入對方有效的出生日期。';
    }
    if (isTarot) {
      if (extra.tarotSpread !== 'daily' && !extra.question.trim()) return '請輸入你想問的問題。';
      if (extra.tarotCards.length !== spread.count) return `請抽 ${spread.count} 張牌。`;
    }
    return '';
  };

  const buildBody = () => {
    const partnerSaju = needsPartner ? safeCalculateSaju(extra.partner.birthDate, extra.partner.birthTime || null, extra.partner.gender) : null;
    const body = service.buildBody(profile, extra, saju);
    if (partnerSaju) body.targetSajuData = partnerSaju;
    return body;
  };

  const handleNext = (e?: React.FormEvent) => {
    e?.preventDefault();
    const err = validate();
    setFormError(err);
    if (err) return;
    updateProfile({ ...profile });
    // 결제를 이미 했지만 입력값이 사라진 경우 → 바로 분석
    if (lastRunRef.current && lastRunRef.current.token && Object.keys(lastRunRef.current.body).length === 0) {
      const body = buildBody();
      lastRunRef.current = { body, token: lastRunRef.current.token };
      setShowForm(false);
      analysis.run(service.endpoint, body, lastRunRef.current.token);
      return;
    }
    if (!service.serviceType) {
      const body = buildBody();
      lastRunRef.current = { body, token: null };
      setShowForm(false);
      analysis.run(service.endpoint, body, null);
      return;
    }
    setStep('preview');
    setTimeout(() => document.getElementById('zh-preview')?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const handlePay = async () => {
    if (!service.serviceType) return;
    if (!agreed) {
      setFormError('請先勾選同意服務條款與撤回限制說明。');
      return;
    }
    setFormError('');
    setPaying(true);
    const payload: ZhPayload = { body: buildBody(), profile, extra };
    const res = await startServicePayment<ZhPayload>({
      serviceType: service.serviceType,
      serviceName: zt(service.title),
      returnPath: `/zh/s/${service.key}`,
      payload,
      customerName: profile.name || 'Guest',
      orderName: `MBTIJU ${zt(service.title)}`,
      successPath: '/zh/payment/success',
      failPath: '/zh/payment/fail',
    });
    if (!res.success) {
      setFormError(zt('無法開啟付款視窗，請稍後再試。'));
      setPaying(false);
    }
  };

  const handleRetry = () => {
    if (!lastRunRef.current) return;
    analysis.run(service.endpoint, lastRunRef.current.body, lastRunRef.current.token);
  };

  const drawCard = (card: TarotCard) => {
    if (extra.tarotCards.length >= spread.count || extra.tarotCards.some(c => c.id === card.id)) return;
    patchExtra({ tarotCards: [...extra.tarotCards, { id: card.id, name: card.name, name_ko: card.name_ko, keywords: card.keywords }] });
  };

  const shownResult = analysis.status === 'loading' ? analysis.partial : analysis.result;
  const hasResult = !!shownResult && Object.keys(shownResult).length > 0;
  const formVisible = !hasResult || showForm || analysis.status === 'error';

  return (
    <ZhLayout>
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        {/* 헤더 */}
        <header className="space-y-2">
          <Link to="/zh" className="text-xs font-bold text-violet-600">← 全部服務</Link>
          <div className="flex items-center gap-3">
            <span className="text-4xl">{service.emoji}</span>
            <div>
              <h1 className="text-2xl font-black text-slate-950 tracking-tight">{service.title}</h1>
              <div className="text-xs font-bold text-slate-500">
                {service.subtitle} ·{' '}
                <span className={price ? 'text-violet-600' : 'text-emerald-600'}>
                  {zhPriceLabel(service.serviceType)}{price ? `（${approxCny(price)}）` : ''}
                </span>
              </div>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">{service.desc}</p>
          <p className="text-[11px] text-slate-400">八字（사주）是韓國人世代相傳、至今仍很喜愛的傳統運勢。免註冊，輸入生日即可使用。</p>
        </header>

        {/* 결과 */}
        <div ref={resultTopRef} />
        {(hasResult || analysis.status === 'loading') && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">
                {analysis.status === 'loading' ? '分析中…' : '分析結果'}
              </h2>
              {analysis.status === 'loading' ? (
                <Loader2 className="w-5 h-5 text-violet-600 animate-spin" />
              ) : (
                <button type="button" onClick={() => { setShowForm(true); setStep('form'); }} className="text-xs font-bold text-violet-600">
                  重新輸入
                </button>
              )}
            </div>
            {analysis.status === 'loading' && !hasResult && (
              <div className="p-6 rounded-2xl bg-violet-50 border border-violet-100 text-center text-sm text-violet-700 font-bold">
                正在以韓國萬歲曆排盤並生成解讀，約需 20～60 秒，請不要關閉頁面。
              </div>
            )}
            {isTarot && extra.tarotCards.length > 0 && (
              <div className="flex gap-2 flex-wrap">
                {extra.tarotCards.map(c => {
                  const img = TAROT_DECK.find(d => d.id === c.id)?.image;
                  return (
                    <div key={c.id} className="w-20 text-center">
                      {img && <img src={img} alt={TAROT_ZH[c.id] || c.name} className="w-20 h-32 object-cover rounded-lg border border-slate-200" />}
                      <div className="text-[11px] font-bold text-slate-700 mt-1">{TAROT_ZH[c.id] || c.name}</div>
                    </div>
                  );
                })}
              </div>
            )}
            {hasResult && service.renderer === 'mate' && <ZhMateHeader result={shownResult} />}
            {hasResult && <ZhResultCards result={shownResult} />}
          </div>
        )}

        {analysis.status === 'error' && analysis.errorCode && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-100 space-y-2">
            <p className="text-sm font-bold text-rose-700">{ZH_ERROR_TEXT[analysis.errorCode] || ZH_ERROR_TEXT.FAILED}</p>
            {analysis.errorCode === 'FAILED' && lastRunRef.current && (
              <button type="button" onClick={handleRetry} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">
                <RefreshCw className="w-3.5 h-3.5" /> 重新分析
              </button>
            )}
          </div>
        )}

        {/* 입력 폼 */}
        {formVisible && analysis.status !== 'loading' && (
          <form onSubmit={handleNext} className="space-y-5">
            <section className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
              <h2 className="text-sm font-black text-slate-900">1. 輸入你的資料</h2>
              <ZhPersonFields who="me" value={profile} onChange={patchProfile} />
              {service.fields.length > 0 && !isTarot && <ZhExtraFields fields={service.fields} value={extra} onChange={patchExtra} />}
            </section>

            {isTarot && (
              <section className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
                <h2 className="text-sm font-black text-slate-900">2. 選擇牌陣並抽牌</h2>
                <div className="grid sm:grid-cols-3 gap-2">
                  {TAROT_SPREADS.map(s => (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() => patchExtra({ tarotSpread: s.value, tarotCards: [] })}
                      className={`p-3 rounded-xl border text-left ${extra.tarotSpread === s.value ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}
                    >
                      <div className="text-sm font-bold">{s.label}</div>
                      <div className={`text-[11px] mt-0.5 ${extra.tarotSpread === s.value ? 'text-slate-300' : 'text-slate-500'}`}>{s.desc}</div>
                    </button>
                  ))}
                </div>
                {extra.tarotSpread !== 'daily' && (
                  <input
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-base"
                    maxLength={200}
                    value={extra.question}
                    onChange={e => patchExtra({ question: e.target.value })}
                    placeholder="例：這學期能順利拿到好成績嗎？"
                  />
                )}
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600">已抽 {extra.tarotCards.length} / {spread.count} 張</span>
                  <button
                    type="button"
                    onClick={() => { setDeck([...TAROT_DECK].sort(() => Math.random() - 0.5)); patchExtra({ tarotCards: [] }); }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-violet-600"
                  >
                    <Shuffle className="w-3.5 h-3.5" /> 重新洗牌
                  </button>
                </div>
                <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5">
                  {deck.map(card => {
                    const picked = extra.tarotCards.some(c => c.id === card.id);
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => drawCard(card)}
                        aria-label="抽這張牌"
                        className={`aspect-[2/3] rounded-md border transition-all ${picked ? 'bg-violet-600 border-violet-600 scale-95' : 'bg-gradient-to-br from-indigo-900 to-violet-800 border-indigo-700 hover:-translate-y-0.5'}`}
                      />
                    );
                  })}
                </div>
              </section>
            )}

            {formError && step === 'form' && <p className="text-sm font-bold text-rose-600">{formError}</p>}
            <button
              type="submit"
              className="w-full py-4 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white font-black text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-600/20"
            >
              {service.serviceType ? '下一步：查看免費八字命盤' : `免費查看${service.title}`}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* 무료 명식 + 결제 */}
        {step === 'preview' && service.serviceType && formVisible && analysis.status !== 'loading' && saju && (
          <div id="zh-preview" className="space-y-4">
            <ZhSajuChart saju={saju} name={profile.name} />
            <div className="relative p-5 rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50 to-white overflow-hidden">
              <div className="space-y-2 blur-[3px] select-none pointer-events-none" aria-hidden>
                <p className="text-sm text-slate-600">你的日主與五行組合顯示，{saju.dayMaster.chinese} 日主的你在今年下半年會迎來一個重要的轉折點，特別是在……</p>
                <p className="text-sm text-slate-600">從 MBTI 的角度來看，你在人際關係中最容易被誤會的地方是……</p>
              </div>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-4">
                <Lock className="w-5 h-5 text-violet-600" />
                <p className="mt-1 text-sm font-black text-slate-900">完整的「{service.title}」分析</p>
                <p className="text-xs text-slate-500">付款後立即以中文生成</p>
              </div>
            </div>
            <ZhConsent checked={agreed} onChange={setAgreed} />
            {formError && <p className="text-sm font-bold text-rose-600">{formError}</p>}
            <button
              type="button"
              onClick={handlePay}
              disabled={paying}
              className="w-full py-4 rounded-2xl bg-slate-950 hover:bg-slate-800 text-white font-black text-base inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {paying ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-4 h-4 text-amber-300" />}
              付款 {price.toLocaleString()} 韓元，查看完整分析
            </button>
            <p className="text-[11px] text-slate-400 text-center leading-relaxed">
              以韓元（KRW）信用卡付款，由韓國 TossPayments 處理（{approxCny(price)}，實際金額依發卡銀行匯率）。
              付款視窗為韓文介面；海外發行之卡片能否使用依發卡銀行而定，可能另收海外交易手續費。
            </p>
          </div>
        )}

        {analysis.status === 'done' && <ZhMoreServices currentKey={service.key} />}
      </div>
    </ZhLayout>
  );
};

export default ZhServicePage;
