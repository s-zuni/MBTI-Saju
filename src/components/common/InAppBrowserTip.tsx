import React, { useMemo, useState } from 'react';
import { ExternalLink, Copy, Check, X } from 'lucide-react';
import {
    detectInAppBrowser,
    detectMobileOS,
    openInExternalBrowser,
    copyTextToClipboard,
    OpenExternalBrowserResult,
} from '../../utils/inAppBrowser';
import { trackOpenExternalBrowserClick } from '../../utils/analytics';

interface InAppBrowserTipProps {
    className?: string;
    targetUrl?: string;
}

const InAppBrowserTip: React.FC<InAppBrowserTipProps> = ({
    className = '',
    targetUrl,
}) => {
    const inAppBrowser = useMemo(() => detectInAppBrowser(), []);
    const mobileOS = useMemo(() => detectMobileOS(), []);
    const [result, setResult] = useState<OpenExternalBrowserResult | null>(null);
    const [recopied, setRecopied] = useState(false);

    if (inAppBrowser === 'none' || inAppBrowser === 'unknown') {
        return null;
    }

    const message =
        inAppBrowser === 'instagram' || inAppBrowser === 'threads'
            ? '인스타/스레드 내 브라우저에서는 결제가 끊길 수 있어요'
            : inAppBrowser === 'kakaotalk'
            ? '카카오톡 내 브라우저에서는 결제가 끊길 수 있어요'
            : '인앱 브라우저에서는 결제가 끊길 수 있어요';

    const buttonLabel =
        mobileOS === 'android' ? 'Chrome으로 열기' : '외부 브라우저로 열기';

    const handleOpen = async (e: React.MouseEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
        trackOpenExternalBrowserClick({ from: 'pre_checkout', inAppBrowser });
        const openResult = await openInExternalBrowser(targetUrl);
        setResult(openResult);
    };

    const handleRecopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
        const url =
            result?.url ||
            targetUrl ||
            (typeof window !== 'undefined' ? window.location.href : '');
        const ok = await copyTextToClipboard(url);
        if (ok) {
            setRecopied(true);
            setTimeout(() => setRecopied(false), 2000);
        }
    };

    const handleDismiss = (e: React.MouseEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setResult(null);
    };

    return (
        <div
            className={`rounded-xl bg-amber-50/90 border border-amber-200/80 px-3 py-2 text-left text-[11px] text-amber-900 ${className}`}
        >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span className="font-medium leading-snug">{message}</span>
                <button
                    type="button"
                    onClick={handleOpen}
                    className="inline-flex items-center gap-1 font-bold text-amber-950 underline underline-offset-2 hover:text-amber-700 shrink-0"
                >
                    <ExternalLink className="w-3 h-3" />
                    <span>{buttonLabel}</span>
                </button>
            </div>

            {result && (
                <div className="mt-2 pt-2 border-t border-amber-200/70 space-y-1.5 text-[11px] text-amber-950">
                    {result.mode === 'ios_guide' ? (
                        <div className="space-y-0.5 leading-relaxed">
                            <p className="font-semibold">
                                {result.copied
                                    ? '1. 현재 페이지 링크가 복사되었습니다.'
                                    : '1. 아래 링크 복사 버튼으로 주소를 복사해 주세요.'}
                            </p>
                            <p>
                                2. 우측 하단/상단 메뉴(⋯) → <strong>&apos;외부 브라우저(Safari)로 열기&apos;</strong>를 눌러주세요.
                            </p>
                        </div>
                    ) : (
                        <p className="leading-relaxed">
                            Chrome으로 열기를 시도했습니다. 자동으로 열리지 않으면 링크를 복사해 Chrome 주소창에 붙여넣어 주세요.
                        </p>
                    )}

                    <div className="flex items-center gap-2 pt-0.5">
                        <button
                            type="button"
                            onClick={handleRecopy}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-amber-300 text-amber-950 font-bold hover:bg-amber-100/60 transition-colors"
                        >
                            {recopied ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                                <Copy className="w-3 h-3" />
                            )}
                            <span>
                                {recopied
                                    ? '복사됨'
                                    : result.mode === 'ios_guide'
                                    ? '링크 다시 복사'
                                    : '링크 복사'}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={handleDismiss}
                            className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-amber-800 hover:bg-amber-100/70 font-medium transition-colors"
                        >
                            <X className="w-3 h-3" />
                            <span>닫기</span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default InAppBrowserTip;
