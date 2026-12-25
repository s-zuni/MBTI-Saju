import { useState, useEffect, useCallback } from 'react';
import { YEAR_END_EVENT, isYearEndEventActive, normalizePromoCode } from '../config/eventConfig';

const STORAGE_KEY = 'mbtiju_ny_event_pass';
const PENDING_DEEP_PROMO_KEY = 'mbtiju_pending_deep_promo';
const SYNC_EVENT = 'mbtiju_promo_pass_change';

export interface PromoPass {
  code: string;
  expiresAt: string;
  eventId: string;
  deepReportUsed: boolean;
  kakaoConsultUsed: boolean;
  deepReportPrice?: number | undefined;
  coupleDeepReportPrice?: number | undefined;
}

function isLocallyValid(pass: PromoPass | null): pass is PromoPass {
  if (!pass || !pass.code || !pass.expiresAt) return false;
  if (!isYearEndEventActive()) return false;
  return new Date(pass.expiresAt).getTime() > Date.now();
}

export function readPromoPass(): PromoPass | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PromoPass;
    if (!isLocallyValid(parsed)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function savePromoPass(pass: PromoPass): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pass));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<PromoPass | null>(SYNC_EVENT, { detail: pass }));
}

export function clearPromoPass(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<PromoPass | null>(SYNC_EVENT, { detail: null }));
}

export function markPromoDeepReportUsed(): void {
  const current = readPromoPass();
  if (!current) return;
  savePromoPass({
    ...current,
    deepReportUsed: true,
  });
}

export function savePendingDeepPromo(code?: string | null): void {
  try {
    const normalized = normalizePromoCode(code);
    if (normalized) {
      localStorage.setItem(PENDING_DEEP_PROMO_KEY, normalized);
    } else {
      localStorage.removeItem(PENDING_DEEP_PROMO_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function consumePendingDeepPromo(): string | null {
  try {
    const raw = localStorage.getItem(PENDING_DEEP_PROMO_KEY);
    localStorage.removeItem(PENDING_DEEP_PROMO_KEY);
    const normalized = normalizePromoCode(raw);
    return normalized || null;
  } catch {
    return null;
  }
}

export interface ValidatePromoResponse {
  valid: boolean;
  message?: string;
  data?: {
    code: string;
    expiresAt: string;
    eventId: string;
    deepReportUsed: boolean;
    kakaoConsultUsed: boolean;
    deepReportPrice: number;
    coupleDeepReportPrice?: number | undefined;
    kakaoPrices: { single: number; triple: number };
    sourceServiceType?: string;
    customerName?: string | null;
  };
}

export async function validatePromoCodeApi(
  code: string,
  target: 'deep_report' | 'kakao_consult' | 'any' = 'any'
): Promise<ValidatePromoResponse> {
  const cleanCode = normalizePromoCode(code);
  if (!cleanCode) {
    return { valid: false, message: '유효한 할인코드를 입력해 주세요.' };
  }

  try {
    const res = await fetch('/api/payment?action=validate_promo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: cleanCode, target }),
    });
    const json = await res.json();
    if (!res.ok) {
      return { valid: false, message: json?.message || '할인코드 검증에 실패했습니다.' };
    }
    return {
      valid: Boolean(json?.valid),
      message: json?.message,
      data: json?.data,
    };
  } catch {
    return { valid: false, message: '네트워크 오류로 할인코드를 확인하지 못했습니다.' };
  }
}

export function formatRemainingPassTime(expiresAt?: string | null): string {
  if (!expiresAt) return '';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return '만료됨';
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return `${days}일 ${hours}시간 남음`;
  const mins = Math.max(1, Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60)));
  return totalHours > 0 ? `${totalHours}시간 ${mins}분 남음` : `${mins}분 남음`;
}

/**
 * 실제 990원 결제 완료자만 서버(/api/payment?action=validate_promo) 검증을 거쳐
 * 3년 심층 리포트·카톡 1:1 상담 50% 반값 혜택을 열도록 관리하는 훅
 */
export const usePromoPass = () => {
  const [pass, setPass] = useState<PromoPass | null>(() => readPromoPass());
  const [verified, setVerified] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(() => Boolean(readPromoPass()?.code));

  const verifyWithServer = useCallback(async (targetCode?: string) => {
    if (!isYearEndEventActive()) {
      setPass(null);
      setVerified(false);
      setLoading(false);
      return { valid: false, message: '이벤트 기간이 종료되었습니다.' };
    }

    const codeToCheck = normalizePromoCode(targetCode || readPromoPass()?.code);
    if (!codeToCheck) {
      setVerified(false);
      setLoading(false);
      return { valid: false, message: '보유 중인 할인코드가 없습니다.' };
    }

    setLoading(true);
    const result = await validatePromoCodeApi(codeToCheck, 'any');
    setLoading(false);

    if (result.valid && result.data) {
      const nextPass: PromoPass = {
        code: result.data.code,
        expiresAt: result.data.expiresAt,
        eventId: result.data.eventId || YEAR_END_EVENT.id,
        deepReportUsed: Boolean(result.data.deepReportUsed),
        kakaoConsultUsed: Boolean(result.data.kakaoConsultUsed),
        ...(typeof result.data.deepReportPrice === 'number'
          ? { deepReportPrice: result.data.deepReportPrice }
          : {}),
        ...(typeof result.data.coupleDeepReportPrice === 'number'
          ? { coupleDeepReportPrice: result.data.coupleDeepReportPrice }
          : {}),
      };
      savePromoPass(nextPass);
      setPass(nextPass);
      setVerified(true);
      return { valid: true, pass: nextPass };
    }

    clearPromoPass();
    setPass(null);
    setVerified(false);
    return { valid: false, message: result.message || '유효하지 않은 할인코드입니다.' };
  }, []);

  useEffect(() => {
    const syncHandler = (e: Event) => {
      const custom = e as CustomEvent<PromoPass | null>;
      const next = e.type === SYNC_EVENT ? (custom.detail ?? null) : readPromoPass();
      setPass(next);
      if (!next) setVerified(false);
    };
    window.addEventListener(SYNC_EVENT, syncHandler);
    window.addEventListener('storage', syncHandler);

    const local = readPromoPass();
    if (local?.code && isYearEndEventActive()) {
      verifyWithServer(local.code);
    } else {
      setLoading(false);
    }

    return () => {
      window.removeEventListener(SYNC_EVENT, syncHandler);
      window.removeEventListener('storage', syncHandler);
    };
  }, [verifyWithServer]);

  const applyManualCode = useCallback(
    async (rawCode: string) => {
      return await verifyWithServer(rawCode);
    },
    [verifyWithServer]
  );

  const canUseDeepReport = Boolean(verified && pass && !pass.deepReportUsed);
  const canUseKakaoConsult = Boolean(verified && pass && !pass.kakaoConsultUsed);

  return {
    pass,
    verified,
    loading,
    canUseDeepReport,
    canUseKakaoConsult,
    applyManualCode,
    refresh: () => verifyWithServer(),
  };
};
