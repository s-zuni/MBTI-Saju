import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileText } from 'lucide-react';
import { ZH_CHAT, ZH_SERVICES, zhPriceLabel } from '../data';

/** 결과 하단 퍼널: 3년 심층 리포트 + 다른 서비스 (한국어 FunnelBottomCta 대응) */
const ZhMoreServices: React.FC<{ currentKey?: string }> = ({ currentKey }) => {
  const picks = ZH_SERVICES.filter(s => s.key !== currentKey && s.key !== 'today').slice(0, 4);
  return (
    <div className="space-y-4 pt-4">
      <Link
        to="/zh/premium"
        className="block p-5 rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white shadow-lg"
      >
        <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
          <FileText className="w-4 h-4" /> 3 年深度八字報告（A4 約 20 頁 PDF）
        </div>
        <p className="mt-2 text-base font-black">從今年剩餘月份到未來三年，一份完整的人生運勢地圖</p>
        <p className="mt-1 text-xs text-slate-300">29,000 韓元 · 寄送至你的 Email</p>
        <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-white">
          了解更多 <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </Link>
      <div className="grid grid-cols-2 gap-2">
        {picks.map(s => (
          <Link key={s.key} to={`/zh/s/${s.key}`} className="p-3 rounded-xl bg-white border border-slate-200 hover:border-violet-300">
            <div className="text-lg">{s.emoji}</div>
            <div className="text-sm font-bold text-slate-900">{s.title}</div>
            <div className="text-[11px] text-slate-500">{zhPriceLabel(s.serviceType)}</div>
          </Link>
        ))}
        <Link to="/zh/chat" className="col-span-2 p-3 rounded-xl bg-violet-50 border border-violet-100">
          <div className="text-sm font-bold text-violet-800">{ZH_CHAT.emoji} {ZH_CHAT.title}（{zhPriceLabel(ZH_CHAT.serviceType)} · 5 次提問）</div>
          <div className="text-[11px] text-slate-500">{ZH_CHAT.desc}</div>
        </Link>
      </div>
    </div>
  );
};

export default ZhMoreServices;
