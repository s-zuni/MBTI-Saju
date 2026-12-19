import React from 'react';
import { MBTI_OPTIONS } from '../../hooks/useGuestProfile';
import { ZH_BIRTH_TIMES, ZH_RELATION_TYPES, type ZhExtraInput, type ZhPartnerInput, type ZhProfileInput } from '../data';

// iOS Safari 자동 확대 방지를 위해 입력창 글자 크기 16px(text-base) 유지
const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-base focus:outline-none focus:ring-2 focus:ring-violet-500';
const labelCls = 'block text-xs font-bold text-slate-700 mb-1';

const GenderToggle: React.FC<{ value: 'female' | 'male'; onChange: (v: 'female' | 'male') => void }> = ({ value, onChange }) => (
  <div className="grid grid-cols-2 gap-2">
    {([['female', '女性'], ['male', '男性']] as const).map(([v, l]) => (
      <button
        key={v}
        type="button"
        onClick={() => onChange(v)}
        className={`py-2.5 rounded-xl text-sm font-bold border transition-colors ${value === v ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
      >
        {l}
      </button>
    ))}
  </div>
);

export const ZhPersonFields: React.FC<{
  value: ZhProfileInput | ZhPartnerInput;
  onChange: (patch: Partial<ZhProfileInput>) => void;
  who: 'me' | 'partner';
}> = ({ value, onChange, who }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
    <div>
      <label className={labelCls}>{who === 'me' ? '暱稱' : '對方暱稱'} <span className="text-slate-400 font-normal">(選填)</span></label>
      <input className={inputCls} value={value.name} maxLength={20} onChange={e => onChange({ name: e.target.value })} placeholder={who === 'me' ? '例：小雨' : '例：阿明'} />
    </div>
    <div>
      <label className={labelCls}>性別 <span className="text-rose-500">*</span></label>
      <GenderToggle value={value.gender} onChange={g => onChange({ gender: g })} />
    </div>
    <div>
      <label className={labelCls}>陽曆（國曆）出生日期 <span className="text-rose-500">*</span></label>
      <input type="date" className={inputCls} value={value.birthDate} min="1900-01-01" max="2050-12-31" onChange={e => onChange({ birthDate: e.target.value })} />
    </div>
    <div>
      <label className={labelCls}>出生時辰 <span className="text-slate-400 font-normal">(選填)</span></label>
      <select className={inputCls} value={value.birthTime} onChange={e => onChange({ birthTime: e.target.value })}>
        {ZH_BIRTH_TIMES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
      </select>
    </div>
    <div className="sm:col-span-2">
      <label className={labelCls}>MBTI <span className="text-slate-400 font-normal">(選填，不知道可略過)</span></label>
      <select className={inputCls} value={value.mbti} onChange={e => onChange({ mbti: e.target.value })}>
        <option value="">不知道 / 略過</option>
        {MBTI_OPTIONS.map(m => <option key={m} value={m}>{m}</option>)}
      </select>
    </div>
  </div>
);

export const ZhExtraFields: React.FC<{
  fields: string[];
  value: ZhExtraInput;
  onChange: (patch: Partial<ZhExtraInput>) => void;
}> = ({ fields, value, onChange }) => {
  const has = (f: string) => fields.includes(f);
  return (
    <div className="space-y-4">
      {has('relationType') && (
        <div>
          <label className={labelCls}>你們的關係</label>
          <div className="flex flex-wrap gap-2">
            {ZH_RELATION_TYPES.map(r => (
              <button
                key={r.value}
                type="button"
                onClick={() => onChange({ relationType: r.value })}
                className={`px-3 py-2 rounded-xl text-xs font-bold border ${value.relationType === r.value ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {has('partner') && (
        <div className="p-4 rounded-2xl bg-rose-50/50 border border-rose-100">
          <div className="text-xs font-black text-rose-700 mb-3">對方的資料</div>
          <ZhPersonFields
            who="partner"
            value={value.partner}
            onChange={patch => onChange({ partner: { ...value.partner, ...patch } as ZhPartnerInput })}
          />
          <p className="mt-2 text-[11px] text-slate-500">※ 輸入他人資料前，請先取得對方同意。</p>
        </div>
      )}
      {has('reunion') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>分手日期 <span className="text-slate-400 font-normal">(選填)</span></label>
            <input type="date" className={inputCls} value={value.separationDate} onChange={e => onChange({ separationDate: e.target.value })} />
          </div>
          <div>
            <label className={labelCls}>分手原因 <span className="text-slate-400 font-normal">(選填)</span></label>
            <input className={inputCls} maxLength={200} value={value.separationReason} onChange={e => onChange({ separationReason: e.target.value })} placeholder="例：遠距離、個性不合" />
          </div>
        </div>
      )}
      {has('goldJob') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>想去的公司或產業 <span className="text-slate-400 font-normal">(選填)</span></label>
            <input className={inputCls} maxLength={100} value={value.desiredCompany} onChange={e => onChange({ desiredCompany: e.target.value })} placeholder="例：韓國遊戲公司、外商" />
          </div>
          <div>
            <label className={labelCls}>想做的職務 <span className="text-slate-400 font-normal">(選填)</span></label>
            <input className={inputCls} maxLength={100} value={value.desiredRole} onChange={e => onChange({ desiredRole: e.target.value })} placeholder="例：行銷、翻譯、工程師" />
          </div>
        </div>
      )}
      {has('goldJobChange') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>目前的工作 <span className="text-slate-400 font-normal">(選填)</span></label>
            <input className={inputCls} maxLength={100} value={value.currentJob} onChange={e => onChange({ currentJob: e.target.value })} />
          </div>
          <div>
            <label className={labelCls}>想轉換的方向 <span className="text-slate-400 font-normal">(選填)</span></label>
            <input className={inputCls} maxLength={100} value={value.desiredJob} onChange={e => onChange({ desiredJob: e.target.value })} />
          </div>
        </div>
      )}
      {has('goldBusiness') && (
        <div>
          <label className={labelCls}>想創業的領域 <span className="text-slate-400 font-normal">(選填)</span></label>
          <input className={inputCls} maxLength={100} value={value.businessField} onChange={e => onChange({ businessField: e.target.value })} placeholder="例：咖啡店、電商、代購" />
        </div>
      )}
      {has('trip') && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {([['domestic', '韓國國內'], ['international', '海外']] as const).map(([v, l]) => (
              <button
                key={v}
                type="button"
                onClick={() => onChange({ tripType: v })}
                className={`py-2.5 rounded-xl text-sm font-bold border ${value.tripType === v ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>想去的地區 <span className="text-slate-400 font-normal">(選填)</span></label>
              <input className={inputCls} maxLength={60} value={value.region} onChange={e => onChange({ region: e.target.value })} placeholder={value.tripType === 'domestic' ? '例：釜山、濟州島、江陵' : '例：日本、泰國'} />
            </div>
            <div>
              <label className={labelCls}>天數：{value.duration} 天</label>
              <input type="range" min={1} max={10} value={value.duration} onChange={e => onChange({ duration: Number(e.target.value) })} className="w-full accent-violet-600 mt-3" />
            </div>
          </div>
          <div>
            <label className={labelCls}>其他需求 <span className="text-slate-400 font-normal">(選填)</span></label>
            <input className={inputCls} maxLength={200} value={value.requirements} onChange={e => onChange({ requirements: e.target.value })} placeholder="例：預算不高、想看海、和朋友一起" />
          </div>
        </div>
      )}
    </div>
  );
};

export const ZhConsent: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({ checked, onChange }) => (
  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
    <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-0.5 w-4 h-4 accent-violet-600 shrink-0" />
    <span className="text-[11px] text-slate-600 leading-relaxed">
      我已閱讀並同意 <a href="/zh/terms" target="_blank" rel="noreferrer" className="underline font-bold">服務條款</a> 與{' '}
      <a href="/zh/privacy" target="_blank" rel="noreferrer" className="underline font-bold">隱私權政策</a>（含 AI 分析之境外傳輸）。
      我了解本服務屬<strong>付款後立即生成之客製化數位內容</strong>，開始生成後依韓國《電子商務消費者保護法》第 17 條第 2 項<strong>不得撤回或退款</strong>（本公司系統故障除外）。
    </span>
  </label>
);
