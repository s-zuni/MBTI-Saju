import React from 'react';
import type { SajuResult } from '../../utils/sajuUtils';
import { BRANCH_HANJA, DAY_MASTER_TRAITS, ELEMENT_ZH, SHISHEN_ZH, STEM_HANJA } from '../data';

const ELEMENT_COLOR: Record<string, string> = {
  木: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  火: 'bg-rose-50 text-rose-700 border-rose-200',
  土: 'bg-amber-50 text-amber-700 border-amber-200',
  金: 'bg-slate-100 text-slate-700 border-slate-300',
  水: 'bg-sky-50 text-sky-700 border-sky-200',
};

const cell = (hanja: string, element: string) => {
  const el = ELEMENT_ZH[element] || '';
  return (
    <div className={`h-14 rounded-xl border flex flex-col items-center justify-center ${ELEMENT_COLOR[el] || 'bg-slate-50 text-slate-400 border-slate-200'}`}>
      <span className="text-2xl font-black leading-none">{hanja}</span>
      {el && <span className="text-[10px] font-bold mt-0.5">{el}</span>}
    </div>
  );
};

/** 결제 전 무료로 보여주는 八字 명식 (클라이언트 만세력 계산 결과) */
const ZhSajuChart: React.FC<{ saju: SajuResult; name?: string }> = ({ saju, name }) => {
  const cols = [
    { key: 'hour', title: '時柱' },
    { key: 'day', title: '日柱' },
    { key: 'month', title: '月柱' },
    { key: 'year', title: '年柱' },
  ] as const;
  const dayStem = STEM_HANJA[saju.pillars.day.gan] || saju.dayMaster.chinese;
  const ratio = saju.elementRatio;
  const ratioRows: [string, number][] = [
    ['木', ratio.wood], ['火', ratio.fire], ['土', ratio.earth], ['金', ratio.metal], ['水', ratio.water],
  ];
  return (
    <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-black text-slate-900">{name ? `${name} 的` : '你的'}八字命盤（免費）</h3>
        <span className="text-[10px] text-slate-400">韓國萬歲曆 · 真太陽時校正</span>
      </div>
      <div className="grid grid-cols-4 gap-2 text-center">
        {cols.map(c => {
          const p = saju.pillars[c.key];
          const unknown = p.gan === '?';
          const shishen = SHISHEN_ZH[p.ganShiShen] || '';
          return (
            <div key={c.key} className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-500">{c.title}</div>
              <div className="text-[10px] text-violet-600 font-bold h-3">{c.key === 'day' ? '日主' : shishen}</div>
              {unknown ? cell('?', '') : cell(STEM_HANJA[p.gan] || p.gan, p.ganElement)}
              {unknown ? cell('?', '') : cell(BRANCH_HANJA[p.zhi] || p.zhi, p.zhiElement)}
            </div>
          );
        })}
      </div>
      <div className="p-3 rounded-xl bg-violet-50 border border-violet-100">
        <div className="text-xs font-black text-violet-800">日主：{dayStem}{ELEMENT_ZH[saju.pillars.day.ganElement] || ''}</div>
        <p className="mt-1 text-xs text-slate-600 leading-relaxed">{DAY_MASTER_TRAITS[dayStem] || ''}</p>
      </div>
      <div>
        <div className="text-[11px] font-black text-slate-500 mb-1.5">五行比例</div>
        <div className="space-y-1">
          {ratioRows.map(([el, v]) => (
            <div key={el} className="flex items-center gap-2 text-xs">
              <span className="w-4 font-black text-slate-700">{el}</span>
              <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-violet-500 rounded-full" style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
              </div>
              <span className="w-10 text-right text-slate-500">{Math.round(v)}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ZhSajuChart;
