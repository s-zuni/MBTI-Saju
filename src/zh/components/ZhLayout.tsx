import React from 'react';
import { Link } from 'react-router-dom';
import { Globe, Sparkles } from 'lucide-react';
import { useZhScript } from '../ZhShell';

export const ZhScriptToggle: React.FC = () => {
  const { script, switchScript } = useZhScript();
  return (
    <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-[11px] font-bold" data-zt-skip>
      <button
        type="button"
        onClick={() => switchScript('cn')}
        className={`px-2 py-1 ${script === 'cn' ? 'bg-slate-900 text-white' : 'bg-white text-slate-500'}`}
      >
        简体
      </button>
      <button
        type="button"
        onClick={() => switchScript('tw')}
        className={`px-2 py-1 ${script === 'tw' ? 'bg-slate-900 text-white' : 'bg-white text-slate-500'}`}
      >
        繁體
      </button>
    </div>
  );
};

export const ZhNav: React.FC = () => (
  <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-slate-100">
    <div className="max-w-5xl mx-auto px-4 h-14 sm:h-16 flex items-center justify-between gap-2">
      <Link to="/zh" className="flex items-center gap-2 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-500 flex items-center justify-center text-white font-black shadow-md shadow-violet-500/20">
          M
        </div>
        <div className="min-w-0">
          <div className="font-black text-base tracking-tight text-slate-900 leading-none">MBTIJU</div>
          <div className="text-[10px] text-slate-400 font-medium truncate">韓國人世代喜愛的傳統運勢</div>
        </div>
      </Link>
      <div className="flex items-center gap-2">
        <ZhScriptToggle />
        <a
          href="/"
          className="hidden sm:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-50"
          data-zt-skip
        >
          <Globe className="w-3.5 h-3.5" /> 한국어
        </a>
        <Link
          to="/zh/premium"
          className="inline-flex items-center gap-1 px-3 py-2 bg-slate-950 text-white text-xs font-bold rounded-xl"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          <span>3年深度報告</span>
        </Link>
      </div>
    </div>
  </nav>
);

export const ZhFooterBar: React.FC = () => (
  <footer className="bg-slate-950 text-slate-400 py-10 px-6 mt-16 text-xs">
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex flex-wrap gap-4">
        <Link to="/zh" className="hover:text-white">全部服務</Link>
        <Link to="/zh/terms" className="hover:text-white">服務條款</Link>
        <Link to="/zh/privacy" className="hover:text-white">隱私權政策</Link>
        <a href="/" className="hover:text-white" data-zt-skip>한국어</a>
      </div>
      <div className="space-y-1.5 text-[11px] text-slate-500 leading-relaxed">
        <p>經營者：스즈니 (SZUNI) ｜ 代表：이승준 ｜ 韓國營業登記號：364-45-01374</p>
        <p>地址：韓國首爾特別市東大門區忘憂路 109, 207 號 ｜ 客服：+82-70-8095-3075 ｜ support@mbtiju.com</p>
        <p>
          ※ 所有分析結果皆以萬歲曆計算、MBTI 與 AI 解讀為基礎，僅供娛樂與自我探索參考。
          本服務屬付款後立即開始生成之客製化數位內容，開始生成後不得撤回（退款）。
        </p>
        <p className="text-slate-600">© {new Date().getFullYear()} MBTIJU. All rights reserved.</p>
      </div>
    </div>
  </footer>
);

const ZhLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="bg-white text-slate-900 min-h-screen font-sans">
    <ZhNav />
    <main>{children}</main>
    <ZhFooterBar />
  </div>
);

export default ZhLayout;
