import React from 'react';

export interface PreviewScoreRow {
  year: number;
  ganji: string;
  partial: boolean;
  scores: { wealth: number; career: number; love: number; health: number };
  total: number;
}

export interface PreviewMetaInfo {
  dayMasterKo: string;
  dayMasterHanja: string;
  yongshinKo: '목' | '화' | '토' | '금' | '수';
  yongshinKey: 'wood' | 'fire' | 'earth' | 'metal' | 'water';
  bestYear: number;
  peakCategory: 'wealth' | 'career' | 'love' | 'health';
}

interface Fortune2027ShareCardProps {
  userName?: string | undefined;
  mbti?: string | undefined;
  rows: PreviewScoreRow[];
  meta?: PreviewMetaInfo | undefined;
}

function truncateText(text: string, maxLen: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

const YONGSHIN_THEME: Record<
  'wood' | 'fire' | 'earth' | 'metal' | 'water',
  {
    hanja: string;
    label: string;
    accent: string;
    softBg: string;
    border: string;
    keyword: string;
    colorTip: string;
  }
> = {
  wood: {
    hanja: '木',
    label: '목(木) · 성장의 기운',
    accent: '#047857',
    softBg: '#ECFDF5',
    border: '#A7F3D0',
    keyword: '새 출발과 확장',
    colorTip: '세이지 그린 · 올리브',
  },
  fire: {
    hanja: '火',
    label: '화(火) · 온기와 표현',
    accent: '#BE123C',
    softBg: '#FFF1F2',
    border: '#FECDD3',
    keyword: '주목과 추진력',
    colorTip: '코랄 · 버건디',
  },
  earth: {
    hanja: '土',
    label: '토(土) · 중심과 안정',
    accent: '#B45309',
    softBg: '#FFFBEB',
    border: '#FDE68A',
    keyword: '신뢰와 기반 구축',
    colorTip: '샌드 베이지 · 테라코타',
  },
  metal: {
    hanja: '金',
    label: '금(金) · 결단과 정돈',
    accent: '#334155',
    softBg: '#F1F5F9',
    border: '#CBD5E1',
    keyword: '선택과 집중',
    colorTip: '실버 · 아이보리',
  },
  water: {
    hanja: '水',
    label: '수(水) · 지혜와 유연함',
    accent: '#0369A1',
    softBg: '#F0F9FF',
    border: '#BAE6FD',
    keyword: '흐름과 회복',
    colorTip: '미드나잇 네이비 · 스카이',
  },
};

const CATEGORY_LABELS: Record<'wealth' | 'career' | 'love' | 'health', string> = {
  wealth: '재물',
  career: '커리어',
  love: '인연',
  health: '건강',
};

const Fortune2027ShareCard = React.forwardRef<HTMLDivElement, Fortune2027ShareCardProps>(
  ({ userName, mbti, rows, meta }, ref) => {
    const rawName = (userName || '').trim();
    const isSelfDefault = !rawName || rawName === '나';
    const titlePrefix = isSelfDefault ? '나의 수호 오행과' : `${truncateText(rawName, 10)}님의 수호 오행과`;
    const cleanMbti = mbti && mbti !== '미입력' ? mbti.toUpperCase() : '';
    const yongshinKey = meta?.yongshinKey || 'water';
    const theme = YONGSHIN_THEME[yongshinKey];
    const futureRows = rows.filter((r) => !r.partial).slice(0, 3);
    const chartRows = futureRows.length > 0 ? futureRows : rows.slice(0, 3);
    const bestYear = meta?.bestYear || chartRows[0]?.year || 2027;
    const peakCategoryLabel = CATEGORY_LABELS[meta?.peakCategory || 'wealth'];
    const row2027 = chartRows.find((r) => r.year === 2027) || chartRows[0];

    return (
      <div
        ref={ref}
        style={{
          width: '1080px',
          height: '1920px',
          backgroundColor: '#FAF7F0',
          color: '#0F172A',
          fontFamily: "'Pretendard', -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '128px 68px 138px 68px',
          overflow: 'hidden',
          userSelect: 'none',
        }}
      >
        {/* Top Header */}
        <div
          style={{
            textAlign: 'center',
            borderBottom: '2px solid #E6DFD1',
            paddingBottom: '44px',
          }}
        >
          <div
            style={{
              display: 'inline-block',
              fontSize: '24px',
              fontWeight: 700,
              color: '#6D28D9',
              backgroundColor: '#F5F3FF',
              border: '2px solid #DDD6FE',
              borderRadius: '9999px',
              padding: '6px 28px 14px',
              lineHeight: 1.25,
              marginBottom: '28px',
            }}
          >
            2027 정미년 운의 지도
          </div>
          <h2
            style={{
              margin: '0 0 18px 0',
              fontSize: '64px',
              fontWeight: 700,
              color: '#0F172A',
              fontFamily: "'NanumMyungjo', 'Noto Serif KR', serif",
              lineHeight: 1.32,
              paddingBottom: '6px',
              wordBreak: 'keep-all',
            }}
          >
            {titlePrefix}
            <br />
            3년 운세 흐름
          </h2>
          <div
            style={{
              fontSize: '28px',
              color: '#475569',
              fontWeight: 700,
              lineHeight: 1.35,
              paddingBottom: '4px',
            }}
          >
            {meta ? `${meta.dayMasterKo}(${meta.dayMasterHanja})` : '만세력 기준'}
            {cleanMbti ? ` · ${cleanMbti}` : ''}
          </div>
        </div>

        {/* Center 1: Guardian Five Element Emblem (SVG centered to avoid html2canvas flex offset) */}
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: `3px solid ${theme.border}`,
            borderRadius: '44px',
            padding: '44px 48px 46px',
            textAlign: 'center',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              fontSize: '26px',
              fontWeight: 700,
              color: '#64748B',
              lineHeight: 1.35,
              marginBottom: '32px',
            }}
          >
            부족한 기운을 채워주는 2027 보완 오행
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '28px' }}>
            <svg width="210" height="210" viewBox="0 0 210 210" aria-hidden="true">
              <circle
                cx="105"
                cy="105"
                r="99"
                fill={theme.softBg}
                stroke={theme.border}
                strokeWidth="6"
              />
              <text
                x="105"
                y="107"
                textAnchor="middle"
                dominantBaseline="central"
                fill={theme.accent}
                fontSize="104"
                fontWeight="700"
                fontFamily="'NanumMyungjo', 'Noto Serif KR', serif"
              >
                {theme.hanja}
              </text>
            </svg>
          </div>

          <div
            style={{
              fontSize: '46px',
              fontWeight: 800,
              color: '#0F172A',
              lineHeight: 1.3,
              paddingBottom: '4px',
              marginBottom: '12px',
            }}
          >
            {theme.label}
          </div>
          <div
            style={{
              fontSize: '30px',
              fontWeight: 700,
              color: theme.accent,
              lineHeight: 1.35,
              marginBottom: '30px',
            }}
          >
            핵심 키워드: {theme.keyword}
          </div>

          <div
            style={{
              display: 'inline-block',
              fontSize: '26px',
              color: '#334155',
              backgroundColor: '#F8FAFC',
              borderRadius: '20px',
              padding: '13px 34px 21px',
              border: '2px solid #E2E8F0',
              fontWeight: 700,
              lineHeight: 1.25,
            }}
          >
            행운 컬러: {theme.colorTip}
          </div>
        </div>

        {/* Center 2: 3-Year Deterministic Score Bars + 2027 4-Category Breakdown */}
        <div
          style={{
            backgroundColor: '#0F172A',
            color: '#FFFFFF',
            borderRadius: '44px',
            padding: '48px 50px',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '32px',
              paddingBottom: '20px',
              borderBottom: '1px solid #1E293B',
            }}
          >
            <span style={{ fontSize: '28px', fontWeight: 700, color: '#E2E8F0', lineHeight: 1.3 }}>
              향후 3개년 종합 점수
            </span>
            <span
              style={{
                fontSize: '24px',
                fontWeight: 800,
                color: '#FDE68A',
                lineHeight: 1.3,
              }}
            >
              상승기 {bestYear}년 · {peakCategoryLabel}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '26px' }}>
            {chartRows.map((row) => {
              const pct = Math.max(12, Math.min(100, Math.round((row.total / 20) * 100)));
              const isPeak = row.year === bestYear;
              return (
                <div key={row.year}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                      fontSize: '26px',
                      lineHeight: 1.35,
                      marginBottom: '12px',
                    }}
                  >
                    <span style={{ fontWeight: 700, color: isPeak ? '#FDE68A' : '#E2E8F0' }}>
                      {row.year}년 {row.ganji.split('(')[0]}
                    </span>
                    <span style={{ fontWeight: 800, color: isPeak ? '#FDE68A' : '#CBD5E1' }}>
                      {row.total} / 20
                    </span>
                  </div>
                  <div
                    style={{
                      width: '100%',
                      height: '22px',
                      backgroundColor: '#1E293B',
                      borderRadius: '9999px',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        borderRadius: '9999px',
                        backgroundColor: isPeak ? '#7C3AED' : '#64748B',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {row2027 && (
            <div
              style={{
                marginTop: '36px',
                paddingTop: '28px',
                borderTop: '1px solid #1E293B',
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '16px',
              }}
            >
              {(['wealth', 'career', 'love', 'health'] as const).map((key) => (
                <div
                  key={key}
                  style={{
                    backgroundColor: '#1E293B',
                    borderRadius: '20px',
                    padding: '18px 12px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '20px', color: '#94A3B8', fontWeight: 600, marginBottom: '6px' }}>
                    {CATEGORY_LABELS[key]}
                  </div>
                  <div style={{ fontSize: '30px', color: '#FFFFFF', fontWeight: 800, lineHeight: 1.2 }}>
                    {row2027.scores[key]}/5
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Watermark */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid #E6DFD1',
            paddingTop: '28px',
          }}
        >
          <span style={{ fontSize: '24px', color: '#64748B', fontWeight: 700, lineHeight: 1.3 }}>
            정통 만세력 계산 기반 · MBTIJU
          </span>
          <span style={{ fontSize: '28px', fontWeight: 900, color: '#0F172A', lineHeight: 1.3 }}>
            www.mbtiju.com
          </span>
        </div>
      </div>
    );
  }
);

Fortune2027ShareCard.displayName = 'Fortune2027ShareCard';

export default Fortune2027ShareCard;
