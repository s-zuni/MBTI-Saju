import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { initZhScript, loadZhConverter, setZhScript, zt, type ZhScript } from './script';

interface ZhScriptContextValue {
  script: ZhScript;
  switchScript: (next: ZhScript) => void;
}

const ZhScriptContext = createContext<ZhScriptContextValue>({
  script: 'cn',
  switchScript: () => {},
});

export const useZhScript = () => useContext(ZhScriptContext);

const ATTRS = ['placeholder', 'title', 'alt', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);

function convertNode(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement;
    if (parent && (SKIP_TAGS.has(parent.tagName) || parent.closest('[data-zt-skip]'))) return;
    const v = node.nodeValue;
    if (v && /[\u4e00-\u9fff]/.test(v)) {
      const c = zt(v);
      if (c !== v) node.nodeValue = c;
    }
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  if (SKIP_TAGS.has(el.tagName) && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return;
  if (el.hasAttribute('data-zt-skip')) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && /[\u4e00-\u9fff]/.test(v)) {
      const c = zt(v);
      if (c !== v) el.setAttribute(a, c);
    }
  }
  if (SKIP_TAGS.has(el.tagName)) return;
  el.childNodes.forEach(convertNode);
}

/**
 * 중국어 라우트 공통 껍데기.
 * - 간체 모드: 번체로 작성된 화면 문구를 DOM 텍스트 노드 단위로 간체 변환한다.
 *   (React가 추적하는 텍스트 노드의 nodeValue만 제자리에서 바꾸므로 노드 구조는 건드리지 않는다.)
 * - html lang, 문서 제목을 중국어로 맞춘다.
 */
const ZhShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [script] = useState<ZhScript>(() => initZhScript());
  const [ready, setReady] = useState(script === 'tw');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (script !== 'cn') return;
    let alive = true;
    loadZhConverter()
      .catch(() => {
        // 변환기 로드 실패 시 번체로라도 표시
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [script]);

  useEffect(() => {
    const prevLang = document.documentElement.lang;
    document.documentElement.lang = script === 'tw' ? 'zh-Hant' : 'zh-Hans';
    return () => {
      document.documentElement.lang = prevLang || 'ko';
    };
  }, [script]);

  useLayoutEffect(() => {
    if (!ready || script !== 'cn' || !rootRef.current) return;
    const root = rootRef.current;
    convertNode(root);
    const observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        if (m.type === 'characterData') convertNode(m.target);
        else if (m.type === 'attributes') convertNode(m.target);
        else m.addedNodes.forEach(convertNode);
      }
    });
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
    // 모달 등 portal 로 body 에 붙는 요소가 없도록 중국어 화면은 root 안에서만 렌더링한다.
    return () => observer.disconnect();
  }, [ready, script]);

  const switchScript = (next: ZhScript) => {
    if (next === script) return;
    setZhScript(next);
    const url = new URL(window.location.href);
    url.searchParams.delete('lang');
    window.location.replace(url.toString());
  };

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <Loader2 className="w-8 h-8 text-violet-600 animate-spin" />
      </div>
    );
  }

  return (
    <ZhScriptContext.Provider value={{ script, switchScript }}>
      <div ref={rootRef} className="selection:bg-violet-100 selection:text-violet-900 overflow-x-hidden min-h-screen">
        {children}
      </div>
    </ZhScriptContext.Provider>
  );
};

/** 문서 제목 설정 (간체 변환 포함) */
export function useZhTitle(title: string) {
  useEffect(() => {
    const prev = document.title;
    document.title = zt(title);
    return () => {
      document.title = prev;
    };
  }, [title]);
}

export default ZhShell;
