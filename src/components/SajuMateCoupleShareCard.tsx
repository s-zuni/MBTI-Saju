import React from 'react';
import { SajuMateCharacter } from '../config/sajuMateConfig';

interface SajuMateCoupleShareCardProps {
  myName: string;
  myChar: SajuMateCharacter;
  friendName: string;
  friendChar: SajuMateCharacter;
  chemistryScore: number;
  chemistryTitle: string;
  chemistrySummary: string;
}

function truncateText(text: string, maxLen: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

const SajuMateCoupleShareCard = React.forwardRef<HTMLDivElement, SajuMateCoupleShareCardProps>(
  (
    {
      myName,
      myChar,
      friendName,
      friendChar,
      chemistryScore,
      chemistryTitle,
      chemistrySummary,
    },
    ref
  ) => {
    const safeMyName = truncateText(myName || '나', 8) || '나';
    const safeFriendName = truncateText(friendName || '친구', 8) || '친구';
    const safeTitle = truncateText(chemistryTitle, 28);
    const safeSummary = truncateText(chemistrySummary, 110);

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
            paddingBottom: '42px',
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
              marginBottom: '26px',
            }}
          >
            말랑 사주 메이트 2인 케미
          </div>
          <h2
            style={{
              margin: '0 0 14px 0',
              fontSize: '62px',
              fontWeight: 700,
              color: '#0F172A',
              fontFamily: "'NanumMyungjo', 'Noto Serif KR', serif",
              lineHeight: 1.32,
              paddingBottom: '6px',
              wordBreak: 'keep-all',
            }}
          >
            {safeMyName} × {safeFriendName}
          </h2>
          <p
            style={{
              margin: 0,
              fontSize: '28px',
              color: '#475569',
              fontWeight: 700,
              lineHeight: 1.35,
            }}
          >
            두 사람의 만세력 오행 기운 궁합 리포트
          </p>
        </div>

        {/* Center Character Card */}
        <div
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '48px',
            border: '3px solid #E6DFD1',
            padding: '58px 46px',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '20px',
            }}
          >
            {/* My Character */}
            <div style={{ flex: 1, textAlign: 'center' }}>
              <div
                style={{
                  width: '320px',
                  height: '320px',
                  borderRadius: '44px',
                  border: '3px solid #E2E8F0',
                  overflow: 'hidden',
                  margin: '0 auto 22px',
                  backgroundColor: '#FFFFFF',
                  padding: '18px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <img
                  src={myChar.imagePath}
                  alt={myChar.name}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
              <div style={{ fontSize: '24px', color: '#64748B', fontWeight: 700, marginBottom: '6px' }}>
                {safeMyName}
              </div>
              <div style={{ fontSize: '42px', color: '#0F172A', fontWeight: 900, lineHeight: 1.25 }}>
                {myChar.name}
              </div>
              <div style={{ fontSize: '20px', color: '#6D28D9', fontWeight: 700, marginTop: '6px' }}>
                {myChar.elementBadge}
              </div>
            </div>

            {/* Center X Badge (inline SVG) */}
            <div style={{ width: '88px', flexShrink: 0, display: 'flex', justifyContent: 'center' }}>
              <svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true">
                <circle cx="44" cy="44" r="42" fill="#0F172A" />
                <text
                  x="44"
                  y="45"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#FFFFFF"
                  fontSize="40"
                  fontWeight="800"
                  fontFamily="'Pretendard', sans-serif"
                >
                  ×
                </text>
              </svg>
            </div>

            {/* Friend Character */}
            <div style={{ flex: 1, textAlign: 'center' }}>
              <div
                style={{
                  width: '320px',
                  height: '320px',
                  borderRadius: '44px',
                  border: '3px solid #E2E8F0',
                  overflow: 'hidden',
                  margin: '0 auto 22px',
                  backgroundColor: '#FFFFFF',
                  padding: '18px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <img
                  src={friendChar.imagePath}
                  alt={friendChar.name}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
              <div style={{ fontSize: '24px', color: '#64748B', fontWeight: 700, marginBottom: '6px' }}>
                {safeFriendName}
              </div>
              <div style={{ fontSize: '42px', color: '#0F172A', fontWeight: 900, lineHeight: 1.25 }}>
                {friendChar.name}
              </div>
              <div style={{ fontSize: '20px', color: '#6D28D9', fontWeight: 700, marginTop: '6px' }}>
                {friendChar.elementBadge}
              </div>
            </div>
          </div>

          <div
            style={{
              borderTop: '2px solid #F1F5F9',
              marginTop: '48px',
              paddingTop: '44px',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '26px', color: '#64748B', fontWeight: 700, marginBottom: '8px' }}>
              기운 조화 점수
            </div>
            <div style={{ lineHeight: 1.15 }}>
              <span style={{ fontSize: '116px', fontWeight: 900, color: '#0F172A' }}>
                {chemistryScore}
              </span>
              <span style={{ fontSize: '46px', fontWeight: 800, color: '#7C3AED', marginLeft: '8px' }}>
                점
              </span>
            </div>
            <div
              style={{
                fontSize: '36px',
                fontWeight: 800,
                color: '#6D28D9',
                marginTop: '18px',
                lineHeight: 1.35,
                paddingBottom: '4px',
                wordBreak: 'keep-all',
              }}
            >
              {safeTitle}
            </div>
          </div>
        </div>

        {/* Summary Box */}
        <div
          style={{
            backgroundColor: '#0F172A',
            color: '#F8FAFC',
            borderRadius: '36px',
            padding: '44px 48px',
            textAlign: 'center',
            boxSizing: 'border-box',
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: '30px',
              lineHeight: 1.62,
              color: '#E2E8F0',
              fontWeight: 500,
              wordBreak: 'keep-all',
            }}
          >
            {safeSummary}
          </p>
        </div>

        {/* Footer */}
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
            친구·연인과 2인 말랑 케미 무료 확인
          </span>
          <span style={{ fontSize: '28px', fontWeight: 900, color: '#0F172A', lineHeight: 1.3 }}>
            www.mbtiju.com/mate
          </span>
        </div>
      </div>
    );
  }
);

SajuMateCoupleShareCard.displayName = 'SajuMateCoupleShareCard';

export default SajuMateCoupleShareCard;
