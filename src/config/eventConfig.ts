// 연말·새해 990원 이상 사주 이용자 대상 업셀 이벤트 공용 설정 (3년 리포트 특별가 19,000원, 2인 합본 29,000원, 카톡 상담 50% 반값) (프론트엔드 & API 서버 공용)

export const YEAR_END_EVENT = {
  id: 'ny2027_half_off',
  name: '연말·새해 사주 고객 특별 혜택',
  enabled: true,
  startAt: '2026-12-01T00:00:00+09:00',
  endAt: '2027-01-31T23:59:59+09:00',
  eligibleAmount: 990,
  passValidHours: 72,
  deepReportEventPrice: 19000,
  coupleDeepReportEventPrice: 29000,
  kakaoEventPrices: {
    single: 4900,
    triple: 9900,
  },
} as const;

export function isYearEndEventActive(now: Date = new Date()): boolean {
  if (!YEAR_END_EVENT.enabled) return false;
  const t = now.getTime();
  const start = new Date(YEAR_END_EVENT.startAt).getTime();
  const end = new Date(YEAR_END_EVENT.endAt).getTime();
  return t >= start && t <= end;
}

export function computePromoExpiresAt(now: Date = new Date()): string {
  const validMs = YEAR_END_EVENT.passValidHours * 60 * 60 * 1000;
  const endMs = new Date(YEAR_END_EVENT.endAt).getTime();
  const expiresMs = Math.min(now.getTime() + validMs, endMs);
  return new Date(expiresMs).toISOString();
}

export function normalizePromoCode(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}
