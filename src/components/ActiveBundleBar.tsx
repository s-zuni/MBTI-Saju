import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ticket, ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import { useModalStore } from '../hooks/useModalStore';
import {
  BUNDLE_CHANGE_EVENT,
  PendingServiceOrder,
  getActiveBundleTickets,
} from '../utils/servicePayCheckout';

const QUICK_LINKS: Record<string, Array<{ label: string; path: string }>> = {
  BUNDLE_NEWYEAR_2027: [
    { label: 'MBTI×사주', path: '/?openService=freePreview' },
    { label: '말랑 메이트', path: '/mate' },
    { label: '재물·이직', path: '/gold?type=wealth' },
    { label: '연애·궁합', path: '/relationship?type=couple' },
    { label: '자미두수', path: '/myluck?type=jamidusu' },
  ],
  BUNDLE_LOVE_3: [
    { label: '연인 궁합', path: '/relationship?type=couple' },
    { label: '재회 사주', path: '/relationship?type=reunion' },
    { label: '짝사랑 사주', path: '/relationship?type=crush' },
    { label: '말랑 메이트', path: '/mate' },
  ],
};

const ActiveBundleBar: React.FC = () => {
  const navigate = useNavigate();
  const { isAnyModalOpen } = useModalStore();
  const [bundles, setBundles] = useState<PendingServiceOrder[]>(() => getActiveBundleTickets());
  const [collapsed, setCollapsed] = useState(true);

  useEffect(() => {
    const sync = () => setBundles(getActiveBundleTickets());
    window.addEventListener(BUNDLE_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(BUNDLE_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  if (bundles.length === 0 || isAnyModalOpen) return null;
  const active = bundles[0];
  if (!active) return null;
  const links = QUICK_LINKS[active.serviceType] || QUICK_LINKS.BUNDLE_NEWYEAR_2027!;

  if (collapsed) {
    return (
      <button
        type="button"
        data-pdf-ignore="true"
        onClick={() => setCollapsed(false)}
        className="fixed bottom-[68px] md:bottom-5 right-3 sm:right-5 z-[90] inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-slate-900 text-white shadow-xl border border-slate-700 text-xs font-bold hover:bg-slate-800 transition-colors"
      >
        <Ticket className="w-3.5 h-3.5 text-violet-300" />
        <span>패스 잔여 {active.remainingUses ?? 0}회</span>
        <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
      </button>
    );
  }

  return (
    <div
      data-pdf-ignore="true"
      className="fixed bottom-[68px] md:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:w-[380px] z-[90] rounded-2xl bg-slate-900/95 backdrop-blur-md text-white border border-slate-700/80 shadow-2xl p-3.5 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Ticket className="w-4 h-4 text-violet-300 shrink-0" />
          <span className="text-xs font-bold text-white truncate">{active.serviceName}</span>
          <span className="px-2 py-0.5 rounded-md bg-violet-600 text-white text-[11px] font-bold shrink-0">
            잔여 {active.remainingUses ?? 0}회
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label="패스 안내 접기"
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {links.map((item) => (
          <button
            key={item.path}
            type="button"
            onClick={() => navigate(item.path)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1 transition-colors shrink-0"
          >
            <span>{item.label}</span>
            <ArrowRight className="w-3 h-3 text-slate-400" />
          </button>
        ))}
      </div>
    </div>
  );
};

export default ActiveBundleBar;
