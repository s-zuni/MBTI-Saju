export type InAppBrowserType =
    | 'instagram'
    | 'kakaotalk'
    | 'naver'
    | 'facebook'
    | 'threads'
    | 'android_webview'
    | 'none'
    | 'unknown';

export type MobileOSType = 'android' | 'ios' | 'other';

export interface OpenExternalBrowserResult {
    mode: 'android_intent' | 'ios_guide';
    url: string;
    copied: boolean;
    inAppBrowser: InAppBrowserType;
}

export const detectInAppBrowser = (userAgent?: string): InAppBrowserType => {
    try {
        const ua =
            userAgent !== undefined
                ? userAgent
                : typeof navigator !== 'undefined'
                ? navigator.userAgent || ''
                : null;
        if (ua === null) return 'unknown';
        if (/Instagram/i.test(ua)) return 'instagram';
        if (/KAKAOTALK/i.test(ua)) return 'kakaotalk';
        if (/NAVER\(inapp/i.test(ua)) return 'naver';
        if (/FBAN|FBAV/i.test(ua)) return 'facebook';
        if (/Threads/i.test(ua)) return 'threads';
        if (/; wv\)/i.test(ua)) return 'android_webview';
        return 'none';
    } catch {
        return 'unknown';
    }
};

export const isInAppBrowser = (userAgent?: string): boolean => {
    const type = detectInAppBrowser(userAgent);
    return type !== 'none' && type !== 'unknown';
};

export const detectMobileOS = (userAgent?: string): MobileOSType => {
    try {
        const ua =
            userAgent !== undefined
                ? userAgent
                : typeof navigator !== 'undefined'
                ? navigator.userAgent || ''
                : '';
        if (/Android/i.test(ua)) return 'android';
        if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
        return 'other';
    } catch {
        return 'other';
    }
};

export const getInAppBrowserLabel = (type: InAppBrowserType): string => {
    switch (type) {
        case 'instagram':
            return '인스타그램';
        case 'threads':
            return '스레드';
        case 'kakaotalk':
            return '카카오톡';
        case 'naver':
            return '네이버 앱';
        case 'facebook':
            return '페이스북';
        default:
            return '인앱 브라우저';
    }
};

export const buildAndroidChromeIntentUrl = (url: string): string | null => {
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            return null;
        }
        const scheme = parsed.protocol.slice(0, -1);
        return `intent://${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}#Intent;scheme=${scheme};package=com.android.chrome;end`;
    } catch {
        return null;
    }
};

export const copyTextToClipboard = async (text: string): Promise<boolean> => {
    if (!text) return false;
    try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // Fallback below for WebViews where Clipboard API is restricted
    }

    try {
        if (typeof document === 'undefined') return false;
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.left = '-9999px';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const success = document.execCommand('copy');
        document.body.removeChild(textarea);
        return success;
    } catch {
        return false;
    }
};

export const openInExternalBrowser = async (
    targetUrl?: string
): Promise<OpenExternalBrowserResult> => {
    const resolvedUrl =
        targetUrl || (typeof window !== 'undefined' ? window.location.href : '');
    const inAppBrowser = detectInAppBrowser();
    const os = detectMobileOS();
    const copied = resolvedUrl ? await copyTextToClipboard(resolvedUrl) : false;

    if (os === 'android' && resolvedUrl) {
        const intentUrl = buildAndroidChromeIntentUrl(resolvedUrl);
        if (intentUrl && typeof window !== 'undefined') {
            try {
                window.location.href = intentUrl;
            } catch {
                // Keep copied URL fallback for the caller
            }
            return {
                mode: 'android_intent',
                url: resolvedUrl,
                copied,
                inAppBrowser,
            };
        }
    }

    return {
        mode: 'ios_guide',
        url: resolvedUrl,
        copied,
        inAppBrowser,
    };
};
