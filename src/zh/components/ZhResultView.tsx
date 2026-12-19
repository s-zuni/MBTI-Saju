import React from 'react';
import { MATE_ZH, ZH_FIELD_LABELS, ZH_HIDDEN_KEYS } from '../data';
import type { SajuMateId } from '../../config/sajuMateConfig';

const labelOf = (key: string) => ZH_FIELD_LABELS[key] || '';

/** 아주 단순한 마크다운(###, **, - 목록) 렌더러 — HTML 삽입 없이 React 노드로만 만든다. */
const InlineBold: React.FC<{ text: string }> = ({ text }) => {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <strong key={i} className="text-slate-900">{p.slice(2, -2)}</strong>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      )}
    </>
  );
};

export const ZhText: React.FC<{ text: string }> = ({ text }) => {
  const lines = String(text).split(/\n+/).map(l => l.trim()).filter(Boolean);
  return (
    <div className="space-y-2">
      {lines.map((line, i) => {
        const h = /^#{1,4}\s*(.+)$/.exec(line);
        if (h && h[1]) return <h4 key={i} className="pt-2 text-sm font-black text-violet-700"><InlineBold text={h[1]} /></h4>;
        const li = /^[-•*]\s+(.+)$/.exec(line);
        if (li && li[1]) return <p key={i} className="pl-3 border-l-2 border-violet-200 text-sm text-slate-700 leading-relaxed"><InlineBold text={li[1]} /></p>;
        return <p key={i} className="text-sm text-slate-700 leading-relaxed"><InlineBold text={line} /></p>;
      })}
    </div>
  );
};

const isLabelValueArray = (v: unknown): v is { label: string; value: number; description?: string }[] =>
  Array.isArray(v) && v.length > 0 && v.every(x => x && typeof x === 'object' && 'label' in x && typeof (x as any).value === 'number');

const ScoreBar: React.FC<{ label: string; value: number; description?: string | undefined }> = ({ label, value, description }) => {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div>
      <div className="flex justify-between text-xs font-bold text-slate-700">
        <span>{label}</span>
        <span className="text-violet-600">{value}</span>
      </div>
      <div className="h-2 mt-1 rounded-full bg-slate-100 overflow-hidden">
        <div className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 rounded-full" style={{ width: `${pct}%` }} />
      </div>
      {description && <p className="mt-1 text-xs text-slate-500 leading-relaxed">{description}</p>}
    </div>
  );
};

const ValueView: React.FC<{ k: string; v: unknown; depth: number }> = ({ k, v, depth }) => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') return <ZhText text={v} />;
  if (typeof v === 'number') {
    if (/score|value/i.test(k) && v <= 100) return <ScoreBar label={labelOf(k) || k} value={v} />;
    return <p className="text-sm font-bold text-slate-800">{v}</p>;
  }
  if (typeof v === 'boolean') return null;
  if (isLabelValueArray(v)) {
    return (
      <div className="space-y-3">
        {v.map((x, i) => <ScoreBar key={i} label={x.label} value={x.value} description={x.description} />)}
      </div>
    );
  }
  if (Array.isArray(v)) {
    if (v.every(x => typeof x === 'string' || typeof x === 'number')) {
      const long = v.some(x => String(x).length > 24);
      if (long) {
        return (
          <ul className="space-y-1.5">
            {v.map((x, i) => <li key={i} className="pl-3 border-l-2 border-violet-200 text-sm text-slate-700 leading-relaxed">{String(x)}</li>)}
          </ul>
        );
      }
      return (
        <div className="flex flex-wrap gap-1.5">
          {v.map((x, i) => (
            <span key={i} className="px-2.5 py-1 rounded-full bg-violet-50 text-violet-700 text-xs font-bold">{String(x)}</span>
          ))}
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {v.map((x, i) => (
          <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <ObjectView obj={x} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }
  if (typeof v === 'object') return <ObjectView obj={v as Record<string, unknown>} depth={depth + 1} />;
  return null;
};

export const ObjectView: React.FC<{ obj: unknown; depth?: number; parentKey?: string }> = ({ obj, depth = 0, parentKey }) => {
  if (!obj || typeof obj !== 'object') return <ValueView k="" v={obj} depth={depth} />;
  const entries = Object.entries(obj as Record<string, unknown>).filter(
    ([k, v]) => !ZH_HIDDEN_KEYS.has(k) && v !== null && v !== undefined && v !== ''
  );
  // 'name' / 'title' 같은 머리 필드는 굵게
  return (
    <div className="space-y-3">
      {entries.map(([k, v]) => {
        const label = labelOf(k);
        if ((k === 'name' || k === 'title' || k === 'label') && typeof v === 'string') {
          return <p key={k} className="text-sm font-black text-slate-900">{v}</p>;
        }
        return (
          <div key={k}>
            {label && depth > 0 && k !== parentKey && <div className="text-[11px] font-black text-slate-400 mb-1">{label}</div>}
            <ValueView k={k} v={v} depth={depth} />
          </div>
        );
      })}
    </div>
  );
};

/** 최상위 결과: 키마다 카드 하나 */
export const ZhResultCards: React.FC<{ result: Record<string, unknown> }> = ({ result }) => {
  const entries = Object.entries(result || {}).filter(
    ([k, v]) => !ZH_HIDDEN_KEYS.has(k) && v !== null && v !== undefined && v !== ''
  );
  return (
    <div className="space-y-4">
      {entries.map(([k, v]) => (
        <section key={k} className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-sm">
          {labelOf(k) && <h3 className="text-sm font-black text-slate-900 mb-3">{labelOf(k)}</h3>}
          {/* 단일 객체는 한 단계 내려서 하위 제목을 보여준다 */}
          {v && typeof v === 'object' && !Array.isArray(v) ? <ObjectView obj={v} depth={1} parentKey={k} /> : <ValueView k={k} v={v} depth={0} />}
        </section>
      ))}
    </div>
  );
};

const MateCard: React.FC<{ id?: string; title: string; score?: number; tone: string }> = ({ id, title, score, tone }) => {
  if (!id || !(id in MATE_ZH)) return null;
  const m = MATE_ZH[id as SajuMateId];
  return (
    <div className={`p-4 rounded-2xl border ${tone} flex gap-3 items-center`}>
      <img src={`/images/saju-mates/${id}.jpg`} alt={m.name} className="w-16 h-16 rounded-xl object-cover bg-white" />
      <div className="min-w-0">
        <div className="text-[11px] font-black text-slate-500">{title}{typeof score === 'number' ? ` · ${score}` : ''}</div>
        <div className="text-base font-black text-slate-900">{m.name}</div>
        <div className="text-xs text-slate-500">{m.subtitle}</div>
      </div>
    </div>
  );
};

export const ZhMateHeader: React.FC<{ result: any }> = ({ result }) => (
  <div className="grid sm:grid-cols-3 gap-3">
    <MateCard id={result?.bestCharacterId} title="最佳夥伴" score={result?.bestScore} tone="bg-emerald-50 border-emerald-200" />
    <MateCard id={result?.mirrorCharacterId} title="最像你的角色" tone="bg-violet-50 border-violet-200" />
    <MateCard id={result?.worstCharacterId} title="需要小心" score={result?.worstAlertScore} tone="bg-rose-50 border-rose-200" />
  </div>
);
