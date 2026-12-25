import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ticket,
  Mail,
  BarChart2,
  Copy,
  Check,
  Download,
  Loader2,
  Link2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../../supabaseClient';

type TabKey = 'coupons' | 'leads' | 'funnel';

interface PromoCouponRow {
  id: string;
  code: string;
  event_id: string;
  source_order_id: string | null;
  source_service_type: string;
  customer_name: string | null;
  expires_at: string;
  deep_report_used_at: string | null;
  kakao_consult_used_at: string | null;
  custom_deep_price: number | null;
  memo: string | null;
  created_at: string;
}

interface FortuneLeadRow {
  id: string;
  email: string;
  birth_date: string;
  birth_time: string | null;
  gender: string;
  mbti: string | null;
  source: string;
  locale: string;
  is_active: boolean;
  last_sent_ym: string | null;
  created_at: string;
}

interface FunnelEventRow {
  event: string;
  anon_id: string;
  path: string | null;
  created_at: string;
}

const AdminMarketingPage: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('coupons');
  const [loading, setLoading] = useState(true);
  const [coupons, setCoupons] = useState<PromoCouponRow[]>([]);
  const [leads, setLeads] = useState<FortuneLeadRow[]>([]);
  const [funnelRows, setFunnelRows] = useState<FunnelEventRow[]>([]);

  // 쿠폰 발급 폼
  const [prefix, setPrefix] = useState('CREATOR');
  const [customDeepPrice, setCustomDeepPrice] = useState('19000');
  const [validDays, setValidDays] = useState('30');
  const [memo, setMemo] = useState('');
  const [creatingCoupon, setCreatingCoupon] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // UTM 링크 생성기
  const [utmTarget, setUtmTarget] = useState('/mate');
  const [utmSource, setUtmSource] = useState('instagram');
  const [utmMedium, setUtmMedium] = useState('social');
  const [utmCampaign, setUtmCampaign] = useState('ny2027_seed');
  const [copiedUtm, setCopiedUtm] = useState(false);

  const generatedUtmUrl = useMemo(() => {
    const url = new URL(`https://www.mbtiju.com${utmTarget.startsWith('/') ? utmTarget : `/${utmTarget}`}`);
    if (utmSource.trim()) url.searchParams.set('utm_source', utmSource.trim());
    if (utmMedium.trim()) url.searchParams.set('utm_medium', utmMedium.trim());
    if (utmCampaign.trim()) url.searchParams.set('utm_campaign', utmCampaign.trim());
    return url.toString();
  }, [utmTarget, utmSource, utmMedium, utmCampaign]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const [couponRes, leadRes, funnelRes] = await Promise.allSettled([
        supabase.from('promo_coupons').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('fortune_alert_subscriptions').select('*').order('created_at', { ascending: false }).limit(300),
        supabase
          .from('funnel_events')
          .select('event, anon_id, path, created_at')
          .gte('created_at', thirtyDaysAgo)
          .order('created_at', { ascending: false })
          .limit(3000),
      ]);

      if (couponRes.status === 'fulfilled' && !couponRes.value.error && Array.isArray(couponRes.value.data)) {
        setCoupons(couponRes.value.data as PromoCouponRow[]);
      }
      if (leadRes.status === 'fulfilled' && !leadRes.value.error && Array.isArray(leadRes.value.data)) {
        setLeads(leadRes.value.data as FortuneLeadRow[]);
      }
      if (funnelRes.status === 'fulfilled' && !funnelRes.value.error && Array.isArray(funnelRes.value.data)) {
        setFunnelRows(funnelRes.value.data as FunnelEventRow[]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingCoupon(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/payment?action=admin_create_coupon', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          prefix,
          customDeepPrice: customDeepPrice ? Number(customDeepPrice) : null,
          validDays: Number(validDays) || 30,
          memo,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || '쿠폰 발급에 실패했습니다.');
      }
      alert(`할인코드가 발급되었습니다: ${json.data.code}`);
      setMemo('');
      fetchAll();
    } catch (err: any) {
      alert(err?.message || '쿠폰 발급 중 오류가 발생했습니다.');
    } finally {
      setCreatingCoupon(false);
    }
  };

  const handleToggleLead = async (row: FortuneLeadRow) => {
    const { error } = await supabase
      .from('fortune_alert_subscriptions')
      .update({ is_active: !row.is_active })
      .eq('id', row.id);
    if (error) {
      alert(`상태 변경 실패: ${error.message}`);
      return;
    }
    setLeads((prev) => prev.map((item) => (item.id === row.id ? { ...item, is_active: !item.is_active } : item)));
  };

  const handleExportLeadsCsv = () => {
    const headers = ['이메일', '생년월일', '태어난시간', '성별', 'MBTI', '유입출처', '언어', '활성여부', '마지막발송월', '신청일시'];
    const rows = leads.map((l) => [
      l.email,
      l.birth_date,
      l.birth_time || '',
      l.gender,
      l.mbti || '',
      l.source,
      l.locale,
      l.is_active ? '활성' : '중지',
      l.last_sent_ym || '',
      l.created_at,
    ]);
    const csv =
      '\uFEFF' +
      [headers, ...rows]
        .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mbtiju-fortune-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pathStats = useMemo(() => {
    const map = new Map<string, { cnt: number; users: Set<string> }>();
    funnelRows.forEach((row) => {
      const key = row.path || '/';
      const cur = map.get(key) || { cnt: 0, users: new Set<string>() };
      cur.cnt += 1;
      cur.users.add(row.anon_id);
      map.set(key, cur);
    });
    return Array.from(map.entries())
      .map(([path, v]) => ({ path, cnt: v.cnt, users: v.users.size }))
      .sort((a, b) => b.users - a.users)
      .slice(0, 15);
  }, [funnelRows]);

  const eventStats = useMemo(() => {
    const map = new Map<string, { cnt: number; users: Set<string> }>();
    funnelRows.forEach((row) => {
      const cur = map.get(row.event) || { cnt: 0, users: new Set<string>() };
      cur.cnt += 1;
      cur.users.add(row.anon_id);
      map.set(row.event, cur);
    });
    return Array.from(map.entries())
      .map(([event, v]) => ({ event, cnt: v.cnt, users: v.users.size }))
      .sort((a, b) => b.cnt - a.cnt);
  }, [funnelRows]);

  const activeLeadsCount = leads.filter((l) => l.is_active).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">마케팅 / 쿠폰 / CRM 관리</h2>
          <p className="text-sm text-slate-500 mt-0.5">제휴 할인코드 발급, UTM 추적 링크, 월운 알림 이메일 리드, 퍼널 경로를 관리합니다.</p>
        </div>
        <button
          type="button"
          onClick={fetchAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          새로고침
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {([
          { id: 'coupons', label: `제휴 쿠폰 · UTM (${coupons.length})`, icon: Ticket },
          { id: 'leads', label: `월운 알림 리드 (활성 ${activeLeadsCount})`, icon: Mail },
          { id: 'funnel', label: `인기 경로 · 퍼널 (${funnelRows.length})`, icon: BarChart2 },
        ] as const).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors ${
                tab === t.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon size={15} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="animate-spin text-slate-900" size={28} />
        </div>
      ) : tab === 'coupons' ? (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            {/* 제휴/이벤트 쿠폰 발급 */}
            <form onSubmit={handleCreateCoupon} className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Plus size={18} className="text-violet-600" />
                제휴 크리에이터 · 후기 보상 쿠폰 발급
              </h3>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">접두사</label>
                  <input
                    type="text"
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value.toUpperCase())}
                    maxLength={8}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">1인 리포트 특가(원)</label>
                  <input
                    type="number"
                    min={9900}
                    max={49000}
                    step={100}
                    value={customDeepPrice}
                    onChange={(e) => setCustomDeepPrice(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">유효일수</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={validDays}
                    onChange={(e) => setValidDays(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">메모 (채널/크리에이터명)</label>
                <input
                  type="text"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="예: 인스타 @creator_name 1월 시딩용"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={creatingCoupon}
                className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {creatingCoupon && <Loader2 size={15} className="animate-spin" />}
                <span>할인코드 즉시 발급</span>
              </button>
            </form>

            {/* UTM 추적 링크 생성기 */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Link2 size={18} className="text-violet-600" />
                UTM 추적 링크 생성기
              </h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">랜딩 경로</label>
                  <select
                    value={utmTarget}
                    onChange={(e) => setUtmTarget(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white"
                  >
                    <option value="/">홈 (/)</option>
                    <option value="/mate">말랑 사주 메이트 (/mate)</option>
                    <option value="/premium">3년 심층 리포트 (/premium)</option>
                    <option value="/pricing">요금제·다회권 패스 (/pricing)</option>
                    <option value="/wiki">사주×MBTI 도감 (/wiki)</option>
                    <option value="/relationship?type=couple">연애·궁합 (/relationship)</option>
                    <option value="/gold?type=wealth">재물·이직 (/gold)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">utm_source</label>
                  <input
                    type="text"
                    value={utmSource}
                    onChange={(e) => setUtmSource(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">utm_medium</label>
                  <input
                    type="text"
                    value={utmMedium}
                    onChange={(e) => setUtmMedium(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">utm_campaign</label>
                  <input
                    type="text"
                    value={utmCampaign}
                    onChange={(e) => setUtmCampaign(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-slate-700 truncate">{generatedUtmUrl}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(generatedUtmUrl);
                    setCopiedUtm(true);
                    setTimeout(() => setCopiedUtm(false), 2000);
                  }}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1"
                >
                  {copiedUtm ? <Check size={13} /> : <Copy size={13} />}
                  {copiedUtm ? '복사됨' : '복사'}
                </button>
              </div>
            </div>
          </div>

          {/* 발급 쿠폰 원장 */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-100 text-xs font-bold text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">코드</th>
                    <th className="px-5 py-3.5">유형 / 메모</th>
                    <th className="px-5 py-3.5">적용가</th>
                    <th className="px-5 py-3.5">사용 현황</th>
                    <th className="px-5 py-3.5">만료일</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {coupons.map((c) => {
                    const isExpired = new Date(c.expires_at).getTime() <= Date.now();
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(c.code);
                              setCopiedCode(c.code);
                              setTimeout(() => setCopiedCode(null), 1500);
                            }}
                            className="inline-flex items-center gap-1.5 font-mono font-bold text-xs text-slate-900 hover:text-violet-700"
                          >
                            <span>{c.code}</span>
                            {copiedCode === c.code ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} className="text-slate-400" />}
                          </button>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="text-xs font-bold text-slate-700">
                            {c.event_id.startsWith('admin_') ? '관리자 발급' : '990원+ 자동패스'}
                          </span>
                          <p className="text-[11px] text-slate-400">{c.memo || c.customer_name || c.source_service_type}</p>
                        </td>
                        <td className="px-5 py-3.5 text-xs font-bold text-slate-900">
                          {c.custom_deep_price ? `${c.custom_deep_price.toLocaleString()}원` : '기본 특가 (19,000원)'}
                        </td>
                        <td className="px-5 py-3.5 text-xs">
                          <span className={`px-2 py-0.5 rounded font-bold mr-1 ${c.deep_report_used_at ? 'bg-slate-100 text-slate-500' : 'bg-emerald-50 text-emerald-700'}`}>
                            리포트 {c.deep_report_used_at ? '사용됨' : '미사용'}
                          </span>
                          <span className={`px-2 py-0.5 rounded font-bold ${c.kakao_consult_used_at ? 'bg-slate-100 text-slate-500' : 'bg-amber-50 text-amber-700'}`}>
                            카톡 {c.kakao_consult_used_at ? '사용됨' : '미사용'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs">
                          <span className={isExpired ? 'text-rose-500 font-bold' : 'text-slate-600'}>
                            {new Date(c.expires_at).toLocaleDateString('ko-KR')} {isExpired ? '(만료)' : ''}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {coupons.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-xs text-slate-400">
                        아직 발급된 할인코드가 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === 'leads' ? (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-500">
              총 {leads.length}건 · 활성 구독 {activeLeadsCount}건 (매월 1일 오전 8시 10분 자동 발송 대상)
            </p>
            <button
              type="button"
              onClick={handleExportLeadsCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              <Download size={14} />
              CSV 다운로드
            </button>
          </div>
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-100 text-xs font-bold text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">이메일</th>
                    <th className="px-5 py-3.5">생년월일 / 성별</th>
                    <th className="px-5 py-3.5">MBTI</th>
                    <th className="px-5 py-3.5">유입 경로</th>
                    <th className="px-5 py-3.5">마지막 발송</th>
                    <th className="px-5 py-3.5">상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leads.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 text-xs font-bold text-slate-900">{l.email}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        {l.birth_date} ({l.gender === 'female' ? '여' : '남'})
                      </td>
                      <td className="px-5 py-3.5 text-xs font-semibold text-violet-700">{l.mbti || '-'}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-500">{l.source}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-500">{l.last_sent_ym || '미발송'}</td>
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => handleToggleLead(l)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                            l.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {l.is_active ? '활성' : '중지'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {leads.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-400">
                        아직 월운 알림 구독자가 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">최근 30일 인기 경로 (고유 방문 기준)</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-5 py-3">경로</th>
                    <th className="px-5 py-3 text-right">고유 방문</th>
                    <th className="px-5 py-3 text-right">이벤트 수</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pathStats.map((row) => (
                    <tr key={row.path}>
                      <td className="px-5 py-3 font-mono font-semibold text-slate-800">{row.path}</td>
                      <td className="px-5 py-3 text-right font-bold text-slate-900">{row.users.toLocaleString()}</td>
                      <td className="px-5 py-3 text-right text-slate-500">{row.cnt.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">최근 30일 퍼널 이벤트 집계</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-5 py-3">이벤트</th>
                    <th className="px-5 py-3 text-right">고유 유저</th>
                    <th className="px-5 py-3 text-right">발생 수</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {eventStats.map((row) => (
                    <tr key={row.event}>
                      <td className="px-5 py-3 font-mono font-semibold text-slate-800">{row.event}</td>
                      <td className="px-5 py-3 text-right font-bold text-slate-900">{row.users.toLocaleString()}</td>
                      <td className="px-5 py-3 text-right text-slate-500">{row.cnt.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminMarketingPage;
