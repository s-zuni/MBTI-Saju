// 연말·새해 990원 사주 이용자 대상 50% 반값 업셀 이벤트 공용 설정 (프론트엔드 & API 서버 공용)

export const YEAR_END_EVENT = {
  id: 'ny2027_half_off',
  name: '연말·새해 990원 사주 고객 50% 반값 특별전',
  enabled: true,
  startAt: '2026-12-01T00:00:00+09:00',
  endAt: '2027-01-31T23:59:59+09:00',
  eligibleAmount: 990,
  passValidHours: 72,
  deepReportEventPrice: 14500,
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
