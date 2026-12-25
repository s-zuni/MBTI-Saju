import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ArrowLeft, ArrowRight, Sparkles, Compass } from 'lucide-react';
import {
  getWikiArticleBySlug,
  getWikiSlugByDayMasterKorean,
} from '../config/seoWikiData';
import { safeCalculateSaju } from '../utils/sajuUtils';
import { track } from '../utils/analytics';
import FortuneAlertLeadBox from '../components/FortuneAlertLeadBox';

const SajuWikiDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const article = useMemo(() => getWikiArticleBySlug(slug), [slug]);

  const [birthDate, setBirthDate] = useState('');
  const [birthTime, setBirthTime] = useState('');
  const [gender, setGender] = useState<'female' | 'male'>('female');
  const [checked, setChecked] = useState(false);

  const sajuResult = useMemo(() => {
    if (!checked || !birthDate) return null;
    return safeCalculateSaju(birthDate, birthTime || null, gender);
  }, [checked, birthDate, birthTime, gender]);

  const myWikiSlug = sajuResult ? getWikiSlugByDayMasterKorean(sajuResult.dayMaster.korean) : null;

  useEffect(() => {
    window.scrollTo(0, 0);
    if (article) {
      track('wiki_page_view', { slug: article.slug, category: article.category });
    }
  }, [article]);

  if (!article) {
    return (
      <div className="min-h-screen bg-slate-50 pt-28 pb-24 px-4">
        <div className="max-w-xl mx-auto bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-slate-900">도감 문서를 찾을 수 없습니다</h1>
          <p className="text-sm text-slate-500">주소가 변경되었거나 존재하지 않는 조합입니다.</p>
          <Link
            to="/wiki"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            도감 목록으로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  const canonicalUrl = `https://www.mbtiju.com/wiki/${article.slug}`;
  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.metaDescription,
    author: { '@type': 'Organization', name: 'MBTIJU' },
    publisher: { '@type': 'Organization', name: 'MBTIJU', url: 'https://www.mbtiju.com' },
    mainEntityOfPage: canonicalUrl,
  };
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: article.faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };

  return (
    <div className="min-h-screen bg-slate-50 pt-24 pb-24 px-4">
      <Helmet>
        <title>{article.title} | MBTIJU</title>
        <meta name="description" content={article.metaDescription} />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:title" content={article.title} />
        <meta property="og:description" content={article.metaDescription} />
        <meta property="og:url" content={canonicalUrl} />
        <script type="application/ld+json">{JSON.stringify(articleLd)}</script>
        <script type="application/ld+json">{JSON.stringify(faqLd)}</script>
      </Helmet>

      <article className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/wiki"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>도감 목록</span>
          </Link>
          <span className="text-xs font-bold text-violet-700 bg-violet-50 border border-violet-100 px-3 py-1 rounded-full">
            {article.badge}
          </span>
        </div>

        {/* Hero Card */}
        <header className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 space-y-4">
          <p className="text-xs font-semibold text-slate-500">{article.categoryLabel}</p>
          <h1
            className="text-2xl sm:text-3xl font-bold text-slate-900 leading-snug break-keep"
            style={{ fontFamily: "'NanumMyungjo', 'Noto Serif KR', serif" }}
          >
            {article.title}
          </h1>
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed bg-[#FAF7F0] border border-[#E6DFD1] rounded-2xl p-4 break-keep">
            {article.summary}
          </p>
        </header>

        {/* Inline Free Day Master Checker */}
        <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-violet-600" />
            <h2 className="text-base font-bold text-slate-900">내 실제 일간 무료로 확인하기</h2>
          </div>
          <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2.5">
            <input
              type="date"
              value={birthDate}
              max="2050-12-31"
              onChange={(e) => {
                setBirthDate(e.target.value);
                setChecked(false);
              }}
              className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[16px] text-slate-900 outline-none focus:border-slate-900"
              aria-label="생년월일"
            />
            <select
              value={birthTime}
              onChange={(e) => {
                setBirthTime(e.target.value);
                setChecked(false);
              }}
              className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[16px] text-slate-900 outline-none focus:border-slate-900"
              aria-label="태어난 시간"
            >
              <option value="">태어난 시간 (선택)</option>
              <option value="23:00-01:00">자시 (23:00~01:00)</option>
              <option value="01:00-03:00">축시 (01:00~03:00)</option>
              <option value="03:00-05:00">인시 (03:00~05:00)</option>
              <option value="05:00-07:00">묘시 (05:00~07:00)</option>
              <option value="07:00-09:00">진시 (07:00~09:00)</option>
              <option value="09:00-11:00">사시 (09:00~11:00)</option>
              <option value="11:00-13:00">오시 (11:00~13:00)</option>
              <option value="13:00-15:00">미시 (13:00~15:00)</option>
              <option value="15:00-17:00">신시 (15:00~17:00)</option>
              <option value="17:00-19:00">유시 (17:00~19:00)</option>
              <option value="19:00-21:00">술시 (19:00~21:00)</option>
              <option value="21:00-23:00">해시 (21:00~23:00)</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!birthDate) return alert('생년월일을 입력해 주세요.');
                setChecked(true);
              }}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold whitespace-nowrap"
            >
              일간 확인
            </button>
          </div>
          <div className="flex gap-2">
            {([
              { v: 'female', l: '여성' },
              { v: 'male', l: '남성' },
            ] as const).map((g) => (
              <button
                key={g.v}
                type="button"
                onClick={() => setGender(g.v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  gender === g.v
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {g.l}
              </button>
            ))}
          </div>

          {sajuResult && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-500">만세력 계산 결과</p>
                <p className="text-base font-bold text-slate-900">
                  {sajuResult.ganZhi.day}일주 · 일간{' '}
                  <span className="text-violet-700">
                    {sajuResult.dayMaster.korean}({sajuResult.dayMaster.chinese})
                  </span>
                </p>
              </div>
              {myWikiSlug && (
                <button
                  type="button"
                  onClick={() => navigate(`/wiki/${myWikiSlug}`)}
                  className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <span>내 일간 2027 운세 보기</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </section>

        {/* Article Sections */}
        <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 space-y-8">
          {article.sections.map((sec) => (
            <section key={sec.heading} className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                {sec.heading}
              </h2>
              <div className="space-y-3 text-sm sm:text-[15px] text-slate-700 leading-[1.85] whitespace-pre-wrap break-keep">
                {sec.body}
              </div>
            </section>
          ))}
        </div>

        {/* Conversion CTA */}
        <section className="rounded-3xl bg-slate-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300">
              <Sparkles className="w-3.5 h-3.5" />
              회원가입 없이 바로 확인
            </p>
            <h3 className="text-lg font-bold break-keep">{article.recommendedService.label}</h3>
            <p className="text-xs text-slate-300">{article.recommendedService.priceLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              track('wiki_cta_click', { slug: article.slug, path: article.recommendedService.path });
              navigate(article.recommendedService.path);
            }}
            className="px-6 py-3.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 shrink-0"
          >
            <span>바로 시작하기</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>

        {/* FAQs */}
        <section className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">자주 묻는 질문</h2>
          <div className="divide-y divide-slate-100">
            {article.faqs.map((faq) => (
              <div key={faq.q} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                <h3 className="text-sm sm:text-base font-bold text-slate-900">{faq.q}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CRM Lead Box */}
        <FortuneAlertLeadBox source={`wiki_${article.category}`} compact />

        {/* Related Articles */}
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-700 px-1">함께 보기 좋은 도감</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {article.relatedSlugs
              .map((s) => getWikiArticleBySlug(s))
              .filter((x): x is NonNullable<typeof x> => Boolean(x))
              .slice(0, 4)
              .map((rel) => (
                <Link
                  key={rel.slug}
                  to={`/wiki/${rel.slug}`}
                  className="bg-white rounded-2xl border border-slate-200 p-4 hover:border-slate-400 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="text-sm font-bold text-slate-900 truncate">{rel.shortTitle}</span>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </Link>
              ))}
          </div>
        </section>
      </article>
    </div>
  );
};

export default SajuWikiDetailPage;
