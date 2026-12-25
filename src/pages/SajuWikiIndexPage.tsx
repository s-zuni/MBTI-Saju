import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Search, ArrowRight, BookOpen } from 'lucide-react';
import { WikiCategory, getAllWikiArticles } from '../config/seoWikiData';

const CATEGORY_TABS: Array<{ id: 'all' | WikiCategory; label: string }> = [
  { id: 'all', label: '전체' },
  { id: 'year2027_stem', label: '2027 일간 운세' },
  { id: 'year2027_zodiac', label: '2027 띠별 운세' },
  { id: 'mbti_stem', label: 'MBTI × 일간' },
  { id: 'compat_stem', label: '일간 궁합' },
];

const SajuWikiIndexPage: React.FC = () => {
  const [category, setCategory] = useState<'all' | WikiCategory>('all');
  const [query, setQuery] = useState('');
  const allArticles = useMemo(() => getAllWikiArticles(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allArticles.filter((a) => {
      if (category !== 'all' && a.category !== category) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.badge.toLowerCase().includes(q)
      );
    });
  }, [allArticles, category, query]);

  const visibleItems = filtered.slice(0, 60);

  return (
    <div className="min-h-screen bg-slate-50 pt-24 pb-24 px-4">
      <Helmet>
        <title>2027 정미년 사주 · MBTI · 궁합 도감 | MBTIJU</title>
        <meta
          name="description"
          content="2027년 정미년 10일간·12띠 운세부터 16 MBTI × 사주 일간 성향, 55가지 천간 궁합까지 만세력 원리로 정리한 MBTIJU 무료 도감입니다."
        />
        <link rel="canonical" href="https://www.mbtiju.com/wiki" />
      </Helmet>

      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-10 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-violet-600">
            <BookOpen className="w-4 h-4" />
            <span>만세력 · MBTI 명리 도감 ({allArticles.length}편)</span>
          </div>
          <h1
            className="text-2xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-snug break-keep"
            style={{ fontFamily: "'NanumMyungjo', 'Noto Serif KR', serif" }}
          >
            2027 정미년 운세와 MBTI × 사주 조합 사전
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl break-keep">
            회원가입 없이 10일간·12띠 신년 흐름, 16가지 MBTI와 일간 조합, 두 일간의 천간 합·충 궁합을 무료로 찾아보세요.
          </p>

          <div className="relative max-w-md pt-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 mt-1" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="예: INFP, 을목, 쥐띠, 갑경충"
              className="w-full pl-11 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-[16px] text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-colors ${
                  category === tab.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleItems.map((article) => (
            <Link
              key={article.slug}
              to={`/wiki/${article.slug}`}
              className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-slate-400 transition-colors flex flex-col justify-between gap-4 group"
            >
              <div className="space-y-2">
                <span className="inline-block text-[11px] font-bold text-violet-700 bg-violet-50 border border-violet-100 px-2.5 py-0.5 rounded-md">
                  {article.badge}
                </span>
                <h2 className="text-base font-bold text-slate-900 leading-snug break-keep group-hover:text-violet-700 transition-colors">
                  {article.title}
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                  {article.summary}
                </p>
              </div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 pt-2 border-t border-slate-100">
                <span>{article.categoryLabel}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-violet-600" />
              </div>
            </Link>
          ))}
        </div>

        {filtered.length > visibleItems.length && (
          <p className="text-center text-xs text-slate-500">
            검색 결과 {filtered.length}편 중 상위 {visibleItems.length}편을 표시하고 있습니다. 키워드로 더 좁혀보세요.
          </p>
        )}

        {filtered.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
            <p className="text-sm font-bold text-slate-900">일치하는 도감 항목이 없습니다.</p>
            <p className="text-xs text-slate-500">‘INFP’, ‘을목’, ‘병화’, ‘소띠’ 같은 키워드로 다시 검색해 주세요.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default SajuWikiIndexPage;
