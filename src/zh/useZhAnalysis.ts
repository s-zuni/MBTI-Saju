import { useCallback, useRef, useState } from 'react';
import { parsePartialJson } from 'ai';
import {
  buildServiceRequestHeaders,
  isUsedReceiptError,
  removePaidServiceTicketByReceipt,
} from '../utils/servicePayCheckout';
import { getZhLocale } from './script';

export type ZhAnalysisStatus = 'idle' | 'loading' | 'done' | 'error';

const RESULT_PREFIX = 'mbtiju_zh_result_';

export function loadSavedZhResult(key: string): { result: any; savedAt: number } | null {
  try {
    const raw = localStorage.getItem(RESULT_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.result) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveZhResult(key: string, result: any) {
  try {
    localStorage.setItem(RESULT_PREFIX + key, JSON.stringify({ result, savedAt: Date.now() }));
  } catch {
    // 저장 실패는 무시
  }
}

/**
 * 기존 한국어 서비스 API(JSON 텍스트 스트림)를 locale=zh-* 로 호출한다.
 * - 영수증(X-Service-Receipt)은 결과 생성 성공 시에만 로컬 티켓에서 제거 (실패 시 재시도 가능)
 * - 이미 사용된 영수증 오류면 티켓을 제거하고 오류 코드 USED_RECEIPT 를 남긴다.
 */
export function useZhAnalysis(serviceKey: string) {
  const [status, setStatus] = useState<ZhAnalysisStatus>('idle');
  const [partial, setPartial] = useState<any>(null);
  const [result, setResult] = useState<any>(() => loadSavedZhResult(serviceKey)?.result ?? null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const runningRef = useRef(false);

  const run = useCallback(
    async (endpoint: string, body: Record<string, unknown>, receiptToken: string | null) => {
      if (runningRef.current) return;
      runningRef.current = true;
      setStatus('loading');
      setPartial(null);
      setErrorCode(null);
      try {
        const headers = await buildServiceRequestHeaders(receiptToken);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ ...body, locale: getZhLocale() }),
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const err = new Error(text || `HTTP ${res.status}`);
          (err as any).status = res.status;
          throw err;
        }
        const reader = res.body?.getReader();
        if (!reader) throw new Error('NO_STREAM');
        const decoder = new TextDecoder();
        let text = '';
        let lastParse = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          text += decoder.decode(value, { stream: true });
          const now = Date.now();
          if (now - lastParse > 250) {
            lastParse = now;
            const p = await parsePartialJson(text);
            if (p.value && typeof p.value === 'object') setPartial(p.value);
          }
        }
        text += decoder.decode();
        let finalObj: any = null;
        try {
          finalObj = JSON.parse(text);
        } catch {
          const p = await parsePartialJson(text);
          finalObj = p.value;
        }
        if (!finalObj || typeof finalObj !== 'object') throw new Error('EMPTY_RESULT');
        setResult(finalObj);
        setPartial(null);
        saveZhResult(serviceKey, finalObj);
        removePaidServiceTicketByReceipt(receiptToken);
        setStatus('done');
      } catch (e: any) {
        if (isUsedReceiptError(e)) {
          removePaidServiceTicketByReceipt(receiptToken);
          setErrorCode('USED_RECEIPT');
        } else if (e?.status === 402) {
          setErrorCode('PAYMENT_REQUIRED');
        } else if (e?.status === 429) {
          setErrorCode('RATE_LIMIT');
        } else {
          setErrorCode('FAILED');
        }
        setStatus('error');
      } finally {
        runningRef.current = false;
      }
    },
    [serviceKey]
  );

  return { status, partial, result, errorCode, run, setResult };
}

export const ZH_ERROR_TEXT: Record<string, string> = {
  USED_RECEIPT: '這張使用券已經使用過了。如果你已付款卻沒有看到結果，請保留訂單編號並聯繫客服。',
  PAYMENT_REQUIRED: '需要先完成付款才能查看此分析。',
  RATE_LIMIT: '請求太頻繁了，請稍等一分鐘後再試。',
  FAILED: '分析暫時失敗了。使用券仍然保留，請按「重新分析」再試一次。',
};
