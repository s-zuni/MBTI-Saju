import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileText, Sparkles } from 'lucide-react';
import ZhLayout from '../components/ZhLayout';
import { approxCny, ZH_CATEGORIES, ZH_CHAT, ZH_SERVICES, zhPriceLabel } from '../data';
import { getServicePrice } from '../../config/creditConfig';
import { useZhTitle } from '../ZhShell';

/** /zh 메인: 한국인들이 전통적으로 즐겨온 운세(사주)를 중국어로 — 전체 서비스 허브 */
const ZhHomePage: React.FC = () => {
  useZhTitle('MBTIJU · 韓國人世代喜愛的傳統運勢｜八字 × MBTI');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <ZhLayout>
      {/* Hero */}
      <section className="px-4 pt-10 pb-12 bg-gradient-to-b from-violet-50/70 to-white border-b border-slate-100">
        <div className="max-w-3xl mx-auto">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-100 text-violet-700 text-xs font-black">
            <Sparkles className="w-3.5 h-3.5" /> 韓國人世代喜愛的傳統運勢 · 中文版
          </span>
          <h1 className="mt-4 text-3xl sm:text-5xl font-black tracking-tight leading-tight text-slate-950">
            韓國人新年、考試、<br />
            談戀愛前都會看的<br />
            <span className="text-violet-600">「사주（八字）」</span>
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed">
            八字（韓語「사주」）是韓國人世代相傳、至今仍深受喜愛的傳統運勢。
            新年看一年運勢、考試和求職前看時機、交往和結婚前看合盤（궁합）——在韓國是很日常的事。
            MBTIJU 以韓國萬歲曆排盤，再結合 MBTI，用中文為你解讀。
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <Link
              to="/zh/s/today"
              className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white font-black shadow-lg shadow-violet-600/20"
            >
              免費看今日運勢 <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/zh/s/mbti-saju"
              className="inline-flex items-center justify-center px-6 py-4 rounded-2xl bg-white border border-slate-200 text-slate-800 font-bold"
            >
              八字 × MBTI 完整分析
            </Link>
          </div>
          <p className="mt-3 text-[11px] text-slate-400">免註冊 · 輸入生日即可使用 · 單次付款（韓元信用卡）</p>
        </div>
      </section>

      {/* 서비스 목록 */}
      <section className="px-4 py-10">
        <div className="max-w-3xl mx-auto space-y-8">
          {ZH_CATEGORIES.map(cat => {
            const items = ZH_SERVICES.filter(s => s.category === cat.key);
            const withChat = cat.key === 'saju';
            if (!items.length) return null;
            return (
              <div key={cat.key}>
                <h2 className="text-base font-black text-slate-900 mb-3">{cat.title}</h2>
                <div className="grid sm:grid-cols-2 gap-3">
                  {items.map(s => {
                    const price = s.serviceType ? getServicePrice(s.serviceType) : 0;
                    return (
                      <Link
                        key={s.key}
                        to={`/zh/s/${s.key}`}
                        className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-violet-300 hover:shadow-md transition-all flex gap-3"
                      >
                        <span className="text-3xl">{s.emoji}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-black text-slate-900">{s.title}</span>
                            <span className={`text-[11px] font-bold ${price ? 'text-violet-600' : 'text-emerald-600'}`}>
                              {zhPriceLabel(s.serviceType)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{s.desc}</p>
                          {price > 0 && <p className="text-[10px] text-slate-400 mt-1">{approxCny(price)}</p>}
                        </div>
                      </Link>
                    );
                  })}
                  {withChat && (
                    <Link
                      to="/zh/chat"
                      className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-violet-300 hover:shadow-md transition-all flex gap-3"
                    >
                      <span className="text-3xl">{ZH_CHAT.emoji}</span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-slate-900">{ZH_CHAT.title}</span>
                          <span className="text-[11px] font-bold text-violet-600">{zhPriceLabel(ZH_CHAT.serviceType)} · 5 次</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{ZH_CHAT.desc}</p>
                      </div>
                    </Link>
                  )}
                </div>
              </div>
            );
          })}

          {/* 3년 심층 리포트 */}
          <Link to="/zh/premium" className="block p-6 rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <FileText className="w-4 h-4" /> 高階 · 3 年深度八字報告
            </div>
            <p className="mt-2 text-xl font-black">今年剩餘月份 ＋ 未來 3 年 · A4 約 20 頁 PDF</p>
            <p className="mt-1 text-sm text-slate-300">事業、財富、感情與 36 個月流月吉凶，寄送至你的 Email。29,000 韓元。</p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold">了解更多 <ArrowRight className="w-4 h-4" /></span>
          </Link>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-500 leading-relaxed space-y-1">
            <p className="font-bold text-slate-700">付款說明</p>
            <p>所有付費服務皆以韓元（KRW）透過韓國 TossPayments 信用卡單次付款，在韓國留學生活、持有韓國銀行卡即可使用。海外發行之卡片能否付款依發卡銀行而定，可能另收海外交易手續費。</p>
            <p>所有結果僅供娛樂與自我探索參考。付款後立即生成之客製化數位內容，開始生成後不得撤回（本公司系統故障除外）。</p>
          </div>
        </div>
      </section>
    </ZhLayout>
  );
};

export default ZhHomePage;
