/**
 * 중국어(간체/번체) 표기 전환 유틸.
 *
 * - 화면 문구는 번체(대만식)로 작성하고, 간체 모드에서는 opencc-js(t2cn, 약 109KB)로 변환한다.
 *   번체→간체 변환은 다대일이라 간체→번체보다 오변환이 적다.
 * - AI 결과물은 서버에 locale(zh-CN / zh-TW)을 넘겨 해당 글자로 직접 생성한다.
 */
export type ZhScript = 'cn' | 'tw';

const STORAGE_KEY = 'mbtiju_zh_script';

let converter: ((s: string) => string) | null = null;
let currentScript: ZhScript = 'cn';
let initialized = false;

export function detectZhScript(): ZhScript {
  if (typeof window === 'undefined') return 'cn';
  try {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q) {
      const v = q.toLowerCase();
      if (v === 'tw' || v === 'hk' || v === 'zh-tw' || v === 'zh-hk' || v === 'zh-hant') return 'tw';
      if (v === 'cn' || v === 'zh-cn' || v === 'zh-hans') return 'cn';
    }
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'cn' || saved === 'tw') return saved;
  } catch {
    // localStorage 차단 환경은 브라우저 언어로 판단
  }
  const host = window.location.hostname;
  if (host.startsWith('tw.')) return 'tw';
  const langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']).map(l => l.toLowerCase());
  const firstZh = langs.find(l => l.startsWith('zh'));
  if (firstZh && (firstZh.includes('tw') || firstZh.includes('hk') || firstZh.includes('mo') || firstZh.includes('hant'))) return 'tw';
  return 'cn';
}

export function initZhScript(): ZhScript {
  if (!initialized) {
    currentScript = detectZhScript();
    initialized = true;
  }
  return currentScript;
}

export function getZhScript(): ZhScript {
  return initialized ? currentScript : initZhScript();
}

export function setZhScript(script: ZhScript) {
  currentScript = script;
  initialized = true;
  try {
    window.localStorage.setItem(STORAGE_KEY, script);
  } catch {
    // 저장 실패는 무시 (이번 세션에만 적용)
  }
}

/** API에 넘길 locale 값 */
export function getZhLocale(): 'zh-CN' | 'zh-TW' {
  return getZhScript() === 'tw' ? 'zh-TW' : 'zh-CN';
}

export async function loadZhConverter(): Promise<void> {
  if (converter) return;
  const OpenCC = await import('opencc-js/t2cn');
  converter = OpenCC.Converter({ from: 'twp', to: 'cn' });
}

export function isZhConverterReady() {
  return converter !== null;
}

/** 번체로 작성한 문구를 현재 표기(간체/번체)로 변환 */
export function zt(text: string): string {
  if (!text) return text;
  if (getZhScript() !== 'cn' || !converter) return text;
  return converter(text);
}

/** "병오(丙午)" 같은 한글+한자 간지 문자열에서 한자만 남긴다. 한자가 없으면 원문 유지. */
export function hanjaOnly(ganji: string): string {
  if (!ganji) return ganji;
  const inParen = /\(([\u4e00-\u9fff]+)\)/.exec(ganji);
  if (inParen && inParen[1]) return inParen[1];
  const hanja = ganji.replace(/[^\u4e00-\u9fff]/g, '');
  return hanja || ganji;
}
