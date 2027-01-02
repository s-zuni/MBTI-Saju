import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { applyLocaleToPrompts, applyLocaleToMessages, type OutputLocale } from './locale';
import { createOpenAI } from '@ai-sdk/openai';
import { streamObject, streamText } from 'ai';
import type { z } from 'zod';

/**
 * AI Provider Factory & Fallback Logic
 * 
 * SECURITY: This file runs ONLY on the server/edge runtime.
 * API keys are fetched from environment variables WITHOUT prefixes like VITE_ or REACT_APP_
 * to ensure they are never bundled into the frontend.
 */

// Model Constants
// 일반 서비스 모델은 환경변수로 교체 가능(문제 시 Vercel 에서 즉시 롤백). 심층 리포트는 REPORT_OPENAI_MODEL 로 별도 관리.
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-6-luna';
export const MODELS = {
    GPT_PRIMARY: OPENAI_MODEL,
    GPT_FALLBACK: process.env.OPENAI_FALLBACK_MODEL || OPENAI_MODEL,
    GEMINI_PRIMARY: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
    GEMINI_FALLBACK: process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.5-flash',
};

/** 추론형 OpenAI 모델(gpt-5·6 계열, o-시리즈)은 temperature 를 받지 않는다(보내면 400). */
export function isOpenAIReasoningModel(modelId: string): boolean {
    return /^(gpt-[5-9]|o\d)/.test(modelId);
}

/**
 * 모델별 호출 옵션.
 * - 추론형 모델: temperature 제외
 * - OpenAI: 프롬프트 캐시(같은 기능의 공통 시스템 프롬프트를 24시간 캐시 → 입력 토큰 비용 절감)
 * - OPENAI_REASONING_EFFORT 지정 시 추론 강도 조정(미지정 시 모델 기본값)
 */
export function getModelCallOptions(
    provider: { provider: 'openai' | 'google'; modelId: string },
    temperature: number | undefined,
    label: string
): { temperature?: number; providerOptions?: { openai: Record<string, string> } } {
    if (provider.provider !== 'openai') {
        return temperature === undefined ? {} : { temperature };
    }
    const openaiOptions: Record<string, string> = {
        promptCacheKey: `mbtiju:${label}`,
        promptCacheRetention: '24h',
    };
    const effort = process.env.OPENAI_REASONING_EFFORT;
    if (effort && isOpenAIReasoningModel(provider.modelId)) openaiOptions.reasoningEffort = effort;
    return {
        ...(temperature !== undefined && !isOpenAIReasoningModel(provider.modelId) ? { temperature } : {}),
        providerOptions: { openai: openaiOptions },
    };
}

/**
 * Gets the best available AI provider and model based on failure history.
 * @param attempt - The attempt number (0-indexed)
 * @returns { model: any, providerName: string }
 */
export function getAIProvider(attempt: number = 0): { model: any; name: string; provider: 'openai' | 'google'; modelId: string } {
    // 1. Fetch Keys (Server-side ONLY)
    const GEMINI_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    const OPENAI_KEY = process.env.OPENAI_API_KEY;

    const google = createGoogleGenerativeAI({ apiKey: GEMINI_KEY || '' });
    const openai = createOpenAI({ apiKey: OPENAI_KEY || '' });

    // Fallback Sequence: OpenAI(OPENAI_MODEL) → Gemini → OpenAI → Gemini
    switch (attempt) {
        case 0:
            if (OPENAI_KEY) {
                return { model: openai(MODELS.GPT_PRIMARY), name: `${MODELS.GPT_PRIMARY} Primary`, provider: 'openai', modelId: MODELS.GPT_PRIMARY };
            }
            if (GEMINI_KEY) {
                return { model: google(MODELS.GEMINI_PRIMARY), name: 'Gemini Primary', provider: 'google', modelId: MODELS.GEMINI_PRIMARY };
            }
            return { model: openai(MODELS.GPT_PRIMARY), name: `${MODELS.GPT_PRIMARY} Primary`, provider: 'openai', modelId: MODELS.GPT_PRIMARY };
        case 1:
            if (GEMINI_KEY) {
                return { model: google(MODELS.GEMINI_PRIMARY), name: 'Gemini Fallback', provider: 'google', modelId: MODELS.GEMINI_PRIMARY };
            }
            return { model: openai(MODELS.GPT_PRIMARY), name: `${MODELS.GPT_PRIMARY} Primary`, provider: 'openai', modelId: MODELS.GPT_PRIMARY };
        case 2:
            return { model: openai(MODELS.GPT_FALLBACK), name: `${MODELS.GPT_FALLBACK} Fallback`, provider: 'openai', modelId: MODELS.GPT_FALLBACK };
        case 3:
        default:
            if (GEMINI_KEY) {
                return { model: google(MODELS.GEMINI_FALLBACK), name: 'Gemini Final Fallback', provider: 'google', modelId: MODELS.GEMINI_FALLBACK };
            }
            return { model: openai(MODELS.GPT_FALLBACK), name: `${MODELS.GPT_FALLBACK} Final Fallback`, provider: 'openai', modelId: MODELS.GPT_FALLBACK };
    }
}

/**
 * Checks if OpenAI is properly configured in the environment.
 */
export function isOpenAIConfigured(): boolean {
    return !!process.env.OPENAI_API_KEY;
}

/**
 * Helper to determine if an error should trigger a provider fallback.
 */
export function isRetryableAIError(error: any): boolean {
    if (!error) return false;

    // 1. Check SDK's own retryable flag
    if (error.isRetryable === true) return true;

    // 2. Extract underlying error if this is an AI_RetryError
    const lastError = error.lastError || (error.errors ? error.errors[error.errors.length - 1] : null);
    const targetError = lastError || error;

    // 3. Check status codes (404 포함: 특정 모델 미지원 시 반대 프로바이더로 폴백 허용)
    const statusCode = targetError.statusCode || targetError.status;
    if (statusCode === 503 || statusCode === 429 || statusCode === 500 || statusCode === 502 || statusCode === 504 || statusCode === 404) {
        return true;
    }

    // 4. Check error message strings
    const msg = (targetError.message || String(targetError)).toLowerCase();
    return (
        msg.includes('503') ||
        msg.includes('502') ||
        msg.includes('504') ||
        msg.includes('404') ||
        msg.includes('unavailable') ||
        msg.includes('429') ||
        msg.includes('requests') ||
        msg.includes('overloaded') ||
        msg.includes('high demand') ||
        msg.includes('rate limit') ||
        msg.includes('deadline exceeded') ||
        msg.includes('timeout') ||
        msg.includes('timed out') ||
        msg.includes('aborted') ||
        msg.includes('fetch failed') ||
        msg.includes('network') ||
        msg.includes('econnreset') ||
        msg.includes('etimedout') ||
        msg.includes('socket') ||
        msg.includes('empty ai stream') ||
        msg.includes('not found') ||
        msg.includes('does not exist') ||
        // 모델 교체 후 파라미터 비호환(400 Unsupported parameter) 시에도 결제 고객이 실패하지 않도록 반대 프로바이더로 폴백
        msg.includes('unsupported parameter') ||
        msg.includes('is not supported with this model')
    );
}

/**
 * streamObject 호출 시 실제 첫 청크가 도착할 때까지 대기해
 * 429/500/503/타임아웃/모델 오류 발생 시 다음 AI 프로바이더(OpenAI ↔ Gemini)로 실질적으로 폴백한다.
 */
export async function startStreamObjectWithFallback<T extends z.ZodType<any>>({
    schema,
    system: rawSystem,
    prompt: rawPrompt,
    temperature = 0.4,
    maxOutputTokens = 16384,
    firstChunkTimeoutMs = 25000,
    label = 'ai-stream',
    locale,
}: {
    schema: T;
    system: string;
    prompt: string;
    temperature?: number;
    maxOutputTokens?: number;
    firstChunkTimeoutMs?: number;
    label?: string;
    /** 'zh-CN' | 'zh-TW' 이면 결과 텍스트를 중국어로 생성 (기본: 한국어) */
    locale?: OutputLocale;
}): Promise<{ textStream: AsyncIterable<string>; object: Promise<z.infer<T>>; providerName: string; abort: () => void }> {
    const { system, prompt } = applyLocaleToPrompts(rawSystem, rawPrompt, locale);
    let lastError: any;

    for (let attempt = 0; attempt < 4; attempt++) {
        const providerInfo = getAIProvider(attempt);
        const { model, name: providerName } = providerInfo;
        const controller = new AbortController();
        const timer = setTimeout(() => {
            controller.abort(new Error(`[${label}] First-chunk timeout after ${firstChunkTimeoutMs}ms (${providerName})`));
        }, firstChunkTimeoutMs);

        let capturedStreamError: any = null;
        try {
            const result = streamObject({
                model,
                schema,
                system,
                prompt,
                ...getModelCallOptions(providerInfo, temperature, label),
                maxOutputTokens,
                maxRetries: 0,
                abortSignal: controller.signal,
                onError: ({ error }) => {
                    capturedStreamError = error;
                    console.warn(`[${label}] attempt ${attempt + 1} (${providerName}) stream error:`, error);
                },
            });

            const iterator = result.textStream[Symbol.asyncIterator]();
            let first: IteratorResult<string>;
            try {
                first = await iterator.next();
            } catch (iterErr) {
                throw capturedStreamError || iterErr;
            }

            if (first.done) {
                throw capturedStreamError || new Error(`Empty AI stream from ${providerName}`);
            }

            clearTimeout(timer);

            const replayableStream: AsyncIterable<string> = {
                async *[Symbol.asyncIterator]() {
                    yield first.value;
                    while (true) {
                        const next = await iterator.next();
                        if (next.done) break;
                        yield next.value;
                    }
                },
            };

            return {
                textStream: replayableStream,
                object: result.object as Promise<z.infer<T>>,
                providerName,
                abort: () => controller.abort(),
            };
        } catch (error) {
            clearTimeout(timer);
            lastError = capturedStreamError || error;
            console.warn(`[${label}] attempt ${attempt + 1} (${providerName}) failed before first chunk:`, lastError);
            if (!isRetryableAIError(lastError)) break;
        }
    }

    throw lastError || new Error(`[${label}] All AI providers failed`);
}

export async function streamObjectWithFallback<T extends z.ZodType<any>>({
    schema,
    system,
    prompt,
    temperature = 0.4,
    maxOutputTokens = 16384,
    firstChunkTimeoutMs = 25000,
    label = 'ai-stream',
    onFailure,
    onFinishValid,
    locale,
}: {
    schema: T;
    system: string;
    prompt: string;
    temperature?: number;
    maxOutputTokens?: number;
    firstChunkTimeoutMs?: number;
    label?: string;
    locale?: OutputLocale;
    onFailure?: () => Promise<void>;
    onFinishValid?: (obj: z.infer<T>) => Promise<void>;
}): Promise<ReadableStream<Uint8Array>> {
    const started = await startStreamObjectWithFallback({
        schema,
        system,
        prompt,
        temperature,
        maxOutputTokens,
        firstChunkTimeoutMs,
        label,
        ...(locale ? { locale } : {}),
    });

    const encoder = new TextEncoder();
    const objPromise = started.object.then(
        (value) => ({ ok: true as const, value }),
        (error) => ({ ok: false as const, error })
    );

    // 클라이언트 이탈(중간 abort) 악용 방지:
    // - 실제 스트림 본문 청크가 클라이언트로 전송되기 전 서버/AI 오류가 난 경우에만 영수증을 복구한다.
    // - 클라이언트 이탈(clientCancelled) 또는 청크 전송 이후 중단 시에는 영수증을 복구하지 않고 상위 스트림도 abort한다.
    let clientCancelled = false;
    let aiCompleted = false;
    let chunksSent = 0;

    return new ReadableStream<Uint8Array>({
        async start(streamController) {
            try {
                for await (const chunk of started.textStream) {
                    if (clientCancelled) {
                        throw new Error(`[${label}] client disconnected mid-stream`);
                    }
                    if (chunk) {
                        streamController.enqueue(encoder.encode(chunk));
                        chunksSent += 1;
                    }
                }
                const objRes = await objPromise;
                if (!objRes.ok || !objRes.value) {
                    throw (objRes.ok ? new Error(`[${label}] Schema validation returned empty object`) : objRes.error);
                }
                aiCompleted = true;
                if (onFinishValid) {
                    await onFinishValid(objRes.value);
                }
                streamController.close();
            } catch (err) {
                if (clientCancelled) {
                    console.warn(`[${label}] client disconnected (aiCompleted=${aiCompleted}, chunksSent=${chunksSent})`);
                    started.abort();
                    return;
                }
                console.error(`[${label}] mid-stream error (${started.providerName}):`, err);
                if (onFailure && chunksSent === 0) {
                    await onFailure();
                }
                streamController.error(err);
            }
        },
        cancel() {
            clientCancelled = true;
            started.abort();
        },
    });
}

export async function streamTextWithFallback({
    system: rawSystem,
    messages: rawMessages,
    temperature = 0.7,
    maxOutputTokens = 4096,
    firstChunkTimeoutMs = 25000,
    label = 'ai-chat',
    onFailure,
    locale,
}: {
    system: string;
    messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
    locale?: OutputLocale;
    temperature?: number;
    maxOutputTokens?: number;
    firstChunkTimeoutMs?: number;
    label?: string;
    onFailure?: () => Promise<void>;
}): Promise<ReadableStream<Uint8Array>> {
    const { system, messages } = applyLocaleToMessages(rawSystem, rawMessages, locale);
    let lastError: any;

    for (let attempt = 0; attempt < 4; attempt++) {
        const providerInfo = getAIProvider(attempt);
        const { model, name: providerName } = providerInfo;
        const controller = new AbortController();
        const timer = setTimeout(() => {
            controller.abort(new Error(`[${label}] First-chunk timeout after ${firstChunkTimeoutMs}ms (${providerName})`));
        }, firstChunkTimeoutMs);

        let capturedStreamError: any = null;
        try {
            const result = streamText({
                model,
                system,
                messages,
                ...getModelCallOptions(providerInfo, temperature, label),
                maxOutputTokens,
                maxRetries: 0,
                abortSignal: controller.signal,
                onError: ({ error }) => {
                    capturedStreamError = error;
                    console.warn(`[${label}] attempt ${attempt + 1} (${providerName}) stream error:`, error);
                },
            });

            const iterator = result.textStream[Symbol.asyncIterator]();
            let first: IteratorResult<string>;
            try {
                first = await iterator.next();
            } catch (iterErr) {
                throw capturedStreamError || iterErr;
            }

            if (first.done) {
                throw capturedStreamError || new Error(`Empty AI stream from ${providerName}`);
            }

            clearTimeout(timer);
            const encoder = new TextEncoder();

            // 클라이언트 이탈(중간 abort) 악용 방지: 청크가 전송된 뒤 clientCancelled면 영수증을 복구하지 않고 상위 스트림도 abort한다.
            let clientCancelled = false;
            let aiCompleted = false;
            let chunksSent = 0;

            return new ReadableStream<Uint8Array>({
                async start(streamController) {
                    try {
                        streamController.enqueue(encoder.encode(first.value));
                        chunksSent += 1;
                        while (true) {
                            if (clientCancelled) {
                                throw new Error(`[${label}] client disconnected mid-stream`);
                            }
                            const next = await iterator.next();
                            if (next.done) break;
                            if (next.value) {
                                streamController.enqueue(encoder.encode(next.value));
                                chunksSent += 1;
                            }
                        }
                        aiCompleted = true;
                        streamController.close();
                    } catch (err) {
                        if (clientCancelled) {
                            console.warn(`[${label}] client disconnected (aiCompleted=${aiCompleted}, chunksSent=${chunksSent})`);
                            controller.abort();
                            return;
                        }
                        console.error(`[${label}] mid-stream error (${providerName}):`, err);
                        if (onFailure && chunksSent === 0) {
                            await onFailure();
                        }
                        streamController.error(err);
                    }
                },
                cancel() {
                    clientCancelled = true;
                    controller.abort();
                },
            });
        } catch (error) {
            clearTimeout(timer);
            lastError = capturedStreamError || error;
            console.warn(`[${label}] attempt ${attempt + 1} (${providerName}) failed before first chunk:`, lastError);
            if (!isRetryableAIError(lastError)) break;
        }
    }

    throw lastError || new Error(`[${label}] All AI providers failed`);
}

export * from './prompts';
export * from './factual-guard';
export * from './locale';

