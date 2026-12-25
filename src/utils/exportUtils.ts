import html2canvas from 'html2canvas';

function escapeHtml(value: string): string {
    return (value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export interface ShareImageOptions {
    title?: string;
    text?: string;
    backgroundColor?: string;
}

export interface ReportImageOptions extends ShareImageOptions {
    reportTitle: string;
    reportSubtitle?: string;
    accentColor?: string;
}

export function isInAppBrowser(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /(KAKAOTALK|Instagram|Threads|FBAN|FBAV|FB_IAB|NAVER|Line|DaumApps|everytimeApp)/i.test(
        navigator.userAgent || ''
    );
}

/**
 * 인스타그램·카카오톡·스레드 등 인앱 WebView에서는 `<a download>`가 무시되는 경우가 많으므로
 * 이미지를 길게 눌러 사진 앱에 직접 저장할 수 있는 최상위 미리보기 모달을 띄운다.
 */
function openInAppImageSaveModal(dataUrl: string, fileName: string, title?: string): void {
    const existing = document.getElementById('mbtiju-share-preview-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'mbtiju-share-preview-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = [
        'position:fixed',
        'inset:0',
        'z-index:99999',
        'background:rgba(2,6,23,0.92)',
        'display:flex',
        'flex-direction:column',
        'align-items:center',
        'justify-content:center',
        'padding:20px 16px',
        'gap:14px',
        "font-family:'Pretendard',-apple-system,BlinkMacSystemFont,sans-serif",
        'box-sizing:border-box',
    ].join(';');

    const closeModal = () => {
        overlay.remove();
        document.removeEventListener('keydown', onKeyDown);
    };
    const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', onKeyDown);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal();
    });

    const header = document.createElement('div');
    header.style.cssText = 'text-align:center;color:#FFFFFF;max-width:340px;';
    header.innerHTML = `
      <p style="margin:0 0 4px;font-size:15px;font-weight:800;line-height:1.35;">이미지를 1초간 길게 눌러 사진 앱에 저장하세요</p>
      <p style="margin:0;font-size:12px;color:#CBD5E1;line-height:1.45;">인스타그램 · 카카오톡 브라우저에서는 길게 누르면 바로 저장됩니다.</p>
    `;

    const img = document.createElement('img');
    img.src = dataUrl;
    img.alt = title || 'MBTIJU 공유 카드';
    img.style.cssText = [
        'max-height:66vh',
        'max-width:88vw',
        'width:auto',
        'height:auto',
        'border-radius:16px',
        'box-shadow:0 20px 50px rgba(0,0,0,0.45)',
        'background:#FFFFFF',
        '-webkit-touch-callout:default',
        'user-select:auto',
        '-webkit-user-select:auto',
        'pointer-events:auto',
    ].join(';');

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;width:100%;max-width:320px;';

    const downloadLink = document.createElement('a');
    downloadLink.href = dataUrl;
    downloadLink.download = `${fileName}.png`;
    downloadLink.textContent = '파일 다운로드 시도';
    downloadLink.style.cssText = [
        'flex:1',
        'text-align:center',
        'padding:12px 14px',
        'border-radius:12px',
        'background:#FFFFFF',
        'color:#0F172A',
        'font-size:13px',
        'font-weight:800',
        'text-decoration:none',
        'box-sizing:border-box',
    ].join(';');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '닫기';
    closeBtn.style.cssText = [
        'padding:12px 20px',
        'border-radius:12px',
        'background:#1E293B',
        'color:#F8FAFC',
        'border:1px solid #334155',
        'font-size:13px',
        'font-weight:700',
        'cursor:pointer',
    ].join(';');
    closeBtn.addEventListener('click', closeModal);

    actions.appendChild(downloadLink);
    actions.appendChild(closeBtn);
    overlay.appendChild(header);
    overlay.appendChild(img);
    overlay.appendChild(actions);
    document.body.appendChild(overlay);
}

async function waitForAssetsReady(element: HTMLElement): Promise<void> {
    if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
        await (document as any).fonts.ready.catch(() => undefined);
    }

    const imgs = Array.from(element.querySelectorAll('img'));
    await Promise.all(
        imgs.map((img) =>
            img.complete && img.naturalWidth > 0
                ? typeof img.decode === 'function'
                    ? img.decode().catch(() => undefined)
                    : Promise.resolve()
                : new Promise<void>((res) => {
                      const done = () => res();
                      img.addEventListener('load', done, { once: true });
                      img.addEventListener('error', done, { once: true });
                      setTimeout(done, 4000);
                  })
        )
    );
}

/**
 * html2canvas 1.4.1은 CSS object-fit(contain/cover)을 무시하고 이미지를 강제로 늘리므로,
 * 캡처 전 오프스크린 캔버스에 비율을 유지해 2배 해상도 PNG data URL로 프리베이킹한다.
 */
async function prepareFittedImageDataUrls(element: HTMLElement): Promise<string[]> {
    const imgs = Array.from(element.querySelectorAll('img'));
    return imgs.map((img) => {
        try {
            if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) {
                return '';
            }
            const computed = window.getComputedStyle(img);
            const objectFit = computed.objectFit || 'fill';
            if (objectFit !== 'contain' && objectFit !== 'cover') {
                return '';
            }
            const rect = img.getBoundingClientRect();
            const targetW = Math.round(rect.width || img.offsetWidth || img.naturalWidth);
            const targetH = Math.round(rect.height || img.offsetHeight || img.naturalHeight);
            if (targetW <= 0 || targetH <= 0) return '';

            const canvas = document.createElement('canvas');
            const bakeScale = 2;
            canvas.width = targetW * bakeScale;
            canvas.height = targetH * bakeScale;
            const ctx = canvas.getContext('2d');
            if (!ctx) return '';

            const natRatio = img.naturalWidth / img.naturalHeight;
            const boxRatio = targetW / targetH;

            if (objectFit === 'contain') {
                let drawW = canvas.width;
                let drawH = canvas.height;
                let offsetX = 0;
                let offsetY = 0;
                if (natRatio > boxRatio) {
                    drawH = canvas.width / natRatio;
                    offsetY = (canvas.height - drawH) / 2;
                } else {
                    drawW = canvas.height * natRatio;
                    offsetX = (canvas.width - drawW) / 2;
                }
                ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
            } else {
                // cover
                let sx = 0;
                let sy = 0;
                let sw = img.naturalWidth;
                let sh = img.naturalHeight;
                if (natRatio > boxRatio) {
                    sw = img.naturalHeight * boxRatio;
                    sx = (img.naturalWidth - sw) / 2;
                } else {
                    sh = img.naturalWidth / boxRatio;
                    sy = (img.naturalHeight - sh) / 2;
                }
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
            }

            return canvas.toDataURL('image/png');
        } catch {
            return '';
        }
    });
}

function normalizeClonedOffscreenAncestors(
    clonedDoc: Document,
    clonedEl: HTMLElement,
    fittedDataUrls?: string[]
): void {
    clonedDoc.documentElement.scrollTop = 0;
    clonedDoc.body.scrollTop = 0;

    // off-screen 래퍼(fixed left-[-9999px] 등)가 뷰포트 밖/스크롤 영향으로 잘리지 않도록 복제 DOM만 원점 고정
    let parent: HTMLElement | null = clonedEl.parentElement;
    while (parent && parent !== clonedDoc.body) {
        const cls = typeof parent.className === 'string' ? parent.className : '';
        const inlineLeft = parent.style.left || '';
        if (cls.includes('-9999') || inlineLeft.startsWith('-')) {
            parent.style.position = 'fixed';
            parent.style.left = '0px';
            parent.style.top = '0px';
            parent.style.margin = '0px';
            parent.style.transform = 'none';
            parent.style.zIndex = '99999';
        }
        parent = parent.parentElement;
    }

    if (fittedDataUrls && fittedDataUrls.length > 0) {
        const clonedImgs = Array.from(clonedEl.querySelectorAll('img'));
        clonedImgs.forEach((clonedImg, idx) => {
            const fitted = fittedDataUrls[idx];
            if (fitted) {
                clonedImg.removeAttribute('crossorigin');
                clonedImg.src = fitted;
                clonedImg.style.objectFit = 'fill';
            }
        });
    }

    clonedEl.setAttribute('data-export-root', 'true');
    const style = clonedDoc.createElement('style');
    style.textContent = `
      [data-export-root="true"], [data-export-root="true"] * {
        animation: none !important;
        transition: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      [data-export-root="true"] [data-pdf-ignore="true"] {
        display: none !important;
      }
    `;
    clonedDoc.head.appendChild(style);
}

async function exportCanvasAsPng(
    canvas: HTMLCanvasElement,
    fileName: string,
    shareOptions?: ShareImageOptions
): Promise<boolean> {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            async (blob) => {
                if (!blob) {
                    reject(new Error('Canvas to Blob conversion failed'));
                    return;
                }

                try {
                    const file = new File([blob], `${fileName}.png`, { type: 'image/png' });

                    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                        try {
                            await navigator.share({
                                files: [file],
                                title: shareOptions?.title || 'MBTIJU 분석 결과',
                                text: shareOptions?.text || 'MBTIJU에서 확인한 나만의 사주·성향 분석 결과입니다.',
                            });

                            canvas.width = 0;
                            canvas.height = 0;
                            resolve(true);
                            return;
                        } catch (shareError: any) {
                            if (shareError?.name === 'AbortError') {
                                canvas.width = 0;
                                canvas.height = 0;
                                resolve(false);
                                return;
                            }
                            console.log('Share canceled or failed, falling back:', shareError);
                        }
                    }

                    // 인앱 브라우저(Instagram/Threads/KakaoTalk 등)에서는 길게 눌러 저장 모달을 띄운다
                    if (isInAppBrowser()) {
                        const dataUrl = canvas.toDataURL('image/png');
                        openInAppImageSaveModal(dataUrl, fileName, shareOptions?.title);
                        canvas.width = 0;
                        canvas.height = 0;
                        resolve(true);
                        return;
                    }

                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = `${fileName}.png`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    setTimeout(() => URL.revokeObjectURL(url), 1000);

                    canvas.width = 0;
                    canvas.height = 0;
                    resolve(true);
                } catch (e) {
                    reject(e);
                }
            },
            'image/png',
            1.0
        );
    });
}

/**
 * 특정 HTML 요소를 고화질 PNG 이미지로 캡처하여 디바이스 네이티브 공유, 인앱 길게 눌러 저장 모달, 또는 다운로드를 수행합니다.
 */
export const generateImage = async (
    element: HTMLElement,
    fileName: string,
    scale: number = 2,
    shareOptions?: ShareImageOptions
): Promise<boolean> => {
    try {
        await waitForAssetsReady(element);
        const fittedDataUrls = await prepareFittedImageDataUrls(element);

        const width = element.offsetWidth || 1080;
        const height = element.offsetHeight || 1920;
        const maxPixels = 16_000_000;
        const maxEdge = 4096;
        const safeScale = Math.max(
            1,
            Math.min(
                scale,
                maxEdge / width,
                maxEdge / height,
                Math.sqrt(maxPixels / (width * height))
            )
        );

        const canvas = await html2canvas(element, {
            scale: safeScale,
            useCORS: true,
            logging: false,
            backgroundColor: shareOptions?.backgroundColor || '#FFFFFF',
            width,
            height,
            windowWidth: Math.max(width, 1280),
            windowHeight: Math.max(height, 1080),
            x: 0,
            y: 0,
            scrollX: 0,
            scrollY: 0,
            imageTimeout: 15000,
            onclone: (clonedDoc, clonedEl) => {
                normalizeClonedOffscreenAncestors(clonedDoc, clonedEl, fittedDataUrls);
            },
        });

        return await exportCanvasAsPng(canvas, fileName, shareOptions);
    } catch (error) {
        console.error('Image Generation Error:', error);
        throw error;
    }
};

/**
 * 긴 결과 화면(재물/자미두수/궁합 페이지 등)을 모바일 화면 폭에 구애받지 않는
 * 고정 데스크톱 편집 폭(780px)의 브랜드 에디토리얼 PNG 카드로 깔끔하게 캡처·저장합니다.
 */
export const generateReportImage = async (
    element: HTMLElement,
    fileName: string,
    options: ReportImageOptions
): Promise<boolean> => {
    try {
        await waitForAssetsReady(element);
        const fittedDataUrls = await prepareFittedImageDataUrls(element);

        const targetWidth = 780;
        const accentColor = options.accentColor || '#0F172A';
        const todayStr = new Date().toLocaleDateString('ko-KR', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
        });

        const canvas = await html2canvas(element, {
            scale: 2,
            useCORS: true,
            logging: false,
            backgroundColor: '#F9F7F2',
            windowWidth: 1024,
            scrollX: 0,
            scrollY: 0,
            imageTimeout: 15000,
            onclone: (clonedDoc, clonedEl) => {
                clonedDoc.documentElement.scrollTop = 0;
                clonedDoc.body.scrollTop = 0;

                if (fittedDataUrls.length > 0) {
                    const clonedImgs = Array.from(clonedEl.querySelectorAll('img'));
                    clonedImgs.forEach((clonedImg, idx) => {
                        const fitted = fittedDataUrls[idx];
                        if (fitted) {
                            clonedImg.removeAttribute('crossorigin');
                            clonedImg.src = fitted;
                            clonedImg.style.objectFit = 'fill';
                        }
                    });
                }

                const wrapper = clonedDoc.createElement('div');
                wrapper.setAttribute('data-export-root', 'true');
                wrapper.style.width = `${targetWidth}px`;
                wrapper.style.padding = '36px 36px 40px 36px';
                wrapper.style.backgroundColor = '#F9F7F2';
                wrapper.style.boxSizing = 'border-box';
                wrapper.style.fontFamily = "'Pretendard', -apple-system, BlinkMacSystemFont, system-ui, sans-serif";

                // 상단 브랜드 헤더
                const header = clonedDoc.createElement('div');
                header.style.display = 'flex';
                header.style.justifyContent = 'space-between';
                header.style.alignItems = 'flex-end';
                header.style.paddingBottom = '18px';
                header.style.marginBottom = '22px';
                header.style.borderBottom = `2px solid ${accentColor}`;
                header.innerHTML = `
                  <div>
                    <div style="font-size:12px;font-weight:800;letter-spacing:0.16em;color:${accentColor};margin-bottom:4px;">MBTIJU ANALYSIS REPORT</div>
                    <div style="font-size:24px;font-weight:900;color:#0F172A;line-height:1.25;">${escapeHtml(options.reportTitle)}</div>
                  </div>
                  <div style="text-align:right;">
                    ${options.reportSubtitle ? `<div style="font-size:12px;font-weight:800;color:#334155;">${escapeHtml(options.reportSubtitle)}</div>` : ''}
                    <div style="font-size:11px;font-weight:600;color:#64748B;margin-top:2px;">${todayStr}</div>
                  </div>
                `;

                const parent = clonedEl.parentElement;
                if (parent) {
                    parent.insertBefore(wrapper, clonedEl);
                }

                // 원본 요소 스타일 정리 (둥근 그림자/모바일 협소 폭 보정)
                clonedEl.style.width = '100%';
                clonedEl.style.maxWidth = 'none';
                clonedEl.style.margin = '0';
                clonedEl.style.boxShadow = 'none';
                clonedEl.style.borderRadius = '24px';
                clonedEl.style.backgroundColor = '#FFFFFF';
                clonedEl.style.border = '1px solid #E2E8F0';
                clonedEl.style.padding = '32px';
                clonedEl.style.boxSizing = 'border-box';

                // 하단 워터마크 푸터
                const footer = clonedDoc.createElement('div');
                footer.style.display = 'flex';
                footer.style.justifyContent = 'space-between';
                footer.style.alignItems = 'center';
                footer.style.marginTop = '22px';
                footer.style.paddingTop = '14px';
                footer.style.borderTop = '1px solid #E2E8F0';
                footer.style.fontSize = '12px';
                footer.style.fontWeight = '700';
                footer.style.color = '#64748B';
                footer.innerHTML = `
                  <span>MBTIJU · 사주 × MBTI 정밀 운명 리포트</span>
                  <span style="color:#0F172A;font-weight:900;">www.mbtiju.com</span>
                `;

                wrapper.appendChild(header);
                wrapper.appendChild(clonedEl);
                wrapper.appendChild(footer);

                const style = clonedDoc.createElement('style');
                style.textContent = `
                  [data-export-root="true"], [data-export-root="true"] * {
                    animation: none !important;
                    transition: none !important;
                    backdrop-filter: none !important;
                    -webkit-backdrop-filter: none !important;
                    box-shadow: none !important;
                  }
                  [data-export-root="true"] [data-pdf-ignore="true"] {
                    display: none !important;
                  }
                `;
                clonedDoc.head.appendChild(style);
            },
        });

        return await exportCanvasAsPng(canvas, fileName, options);
    } catch (error) {
        console.error('Report Image Generation Error:', error);
        throw error;
    }
};
