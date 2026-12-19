/**
 * AI 출력 언어 전환 (중국어 서비스 /zh 용).
 *
 * 기존 한국어 프롬프트·스키마 설명(.describe)은 그대로 두고, system 프롬프트 끝과 user 프롬프트 끝에
 * "출력 언어 최우선 지시"를 덧붙여 결과 텍스트만 중국어(간체/번체)로 생성한다.
 * - JSON 키, ID, enum 값, 숫자 점수는 바꾸지 않는다 (클라이언트 파서·서버 결정론 로직 보호).
 * - locale 이 없거나 알 수 없으면 'ko' 로 간주해 기존 동작과 완전히 동일하다.
 */
export type OutputLocale = 'ko' | 'zh-CN' | 'zh-TW';

export function normalizeLocale(raw: unknown): OutputLocale {
    if (typeof raw !== 'string') return 'ko';
    const v = raw.trim().toLowerCase();
    if (v === 'zh-cn' || v === 'zh-hans' || v === 'zh' || v === 'cn') return 'zh-CN';
    if (v === 'zh-tw' || v === 'zh-hk' || v === 'zh-hant' || v === 'tw') return 'zh-TW';
    return 'ko';
}

/** req.body.locale 우선, 없으면 ?locale= 쿼리 */
export function getRequestLocale(req: any, body?: any): OutputLocale {
    const b = body ?? req?.body;
    const fromBody = b && typeof b === 'object' ? (b as any).locale : undefined;
    if (fromBody) return normalizeLocale(fromBody);
    let fromQuery: unknown = req?.query?.locale;
    if (!fromQuery && typeof req?.url === 'string') {
        try {
            fromQuery = new URL(req.url, 'http://localhost').searchParams.get('locale');
        } catch {
            fromQuery = undefined;
        }
    }
    return normalizeLocale(fromQuery);
}

export function isZhLocale(locale: OutputLocale | undefined): locale is 'zh-CN' | 'zh-TW' {
    return locale === 'zh-CN' || locale === 'zh-TW';
}

function scriptRule(locale: 'zh-CN' | 'zh-TW'): string {
    return locale === 'zh-CN'
        ? '简体中文（中国大陆用语）。全文只能使用简体字，禁止出现繁体字。'
        : '繁體中文（台灣用語）。全文只能使用繁體字，禁止出現簡體字。';
}

export function buildLocaleOverride(locale: OutputLocale | undefined): string {
    if (!isZhLocale(locale)) return '';
    return `

[OUTPUT LANGUAGE OVERRIDE — HIGHEST PRIORITY / 输出语言最高优先级指令]
- This overrides EVERY earlier instruction that requires Korean (한국어, 순수 한국어, 해요체 etc.), including the JSON schema field descriptions.
- Write every user-facing text value in ${scriptRule(locale)}
- The reader is a Chinese-speaking person (often a student or young adult living in Korea) who is curious about 사주 (八字/四柱命理), the fortune-telling tradition Koreans have loved for generations. A brief, natural mention of the Korean tradition is welcome where it fits, but do not repeat it in every field.
- Do NOT output any Hangul (Korean letters) at all. Translate Korean terms: 사주→八字, 일간/일주→日主/日柱, 오행→五行, 십성→十神, 대운→大运, 세운→流年, 띠→生肖, 용신→用神, 자미두수→紫微斗数, 궁합→合盘. Ganji must be written in Chinese characters only (e.g. 丙午), never in Hangul.
- Korean section headings or labels that appear in the instructions (e.g. "### 1. 타고난 재물 그릇") must ALWAYS be translated into Chinese (e.g. "### 1. 天生的财富格局"), keeping the same numbering and markdown. This applies even where the instructions say to use them "as-is / 그대로" — "as-is" means the same structure, not the Korean words.
- Before finishing, re-check every string value: if any Hangul character remains, rewrite that part in Chinese.
- Keep JSON keys, IDs, enum values, MBTI codes (e.g. INFP) and numeric scores exactly as specified. Only translate human-readable text values.
- Address the reader warmly as "你". Keep the same depth, length and structure that the Korean version would have.`;
}

export function applyLocaleToPrompts(system: string, prompt: string, locale: OutputLocale | undefined): { system: string; prompt: string } {
    const override = buildLocaleOverride(locale);
    if (!override) return { system, prompt };
    return { system: `${system}${override}`, prompt: `${prompt}${override}` };
}

/** 채팅(streamText) 용: system 과 마지막 user 메시지에 덧붙인다. */
export function applyLocaleToMessages<M extends { role: string; content: string }>(
    system: string,
    messages: M[],
    locale: OutputLocale | undefined
): { system: string; messages: M[] } {
    const override = buildLocaleOverride(locale);
    if (!override) return { system, messages };
    const out = messages.map(m => ({ ...m }));
    for (let i = out.length - 1; i >= 0; i--) {
        const m = out[i];
        if (m && m.role === 'user') {
            out[i] = { ...m, content: `${m.content}${override}` };
            break;
        }
    }
    return { system: `${system}${override}`, messages: out };
}
