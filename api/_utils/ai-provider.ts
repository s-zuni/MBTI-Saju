import { createGoogleGenerativeAI } from '@ai-sdk/google';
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
export const MODELS = {
    GPT_PRIMARY: 'gpt-4o-mini',
    GPT_FALLBACK: 'gpt-4o-mini',
    GEMINI_PRIMARY: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
    GEMINI_FALLBACK: process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.5-flash',
};

/**
 * Gets the best available AI provider and model based on failure history.
 * @param attempt - The attempt number (0-indexed)
 * @returns { model: any, providerName: string }
 */
export function getAIProvider(attempt: number = 0) {
    // 1. Fetch Keys (Server-side ONLY)
    const GEMINI_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    const OPENAI_KEY = process.env.OPENAI_API_KEY;

    const google = createGoogleGenerativeAI({ apiKey: GEMINI_KEY || '' });
    const openai = createOpenAI({ apiKey: OPENAI_KEY || '' });

    // Fallback Sequence (Prioritize OpenAI GPT-4o-mini, fall back to Gemini 3.1 Flash Lite)
    switch (attempt) {
        case 0:
            if (OPENAI_KEY) {
                return { model: openai(MODELS.GPT_PRIMARY), name: 'GPT-4o-mini Primary' };
            }
            if (GEMINI_KEY) {
                return { model: google(MODELS.GEMINI_PRIMARY), name: 'Gemini Primary' };
            }
            return { model: openai(MODELS.GPT_PRIMARY), name: 'GPT-4o-mini Primary' };
        case 1:
            if (GEMINI_KEY) {
                return { model: google(MODELS.GEMINI_PRIMARY), name: 'Gemini Fallback' };
            }
            return { model: openai(MODELS.GPT_PRIMARY), name: 'GPT-4o-mini Primary' };
        case 2:
            return { model: openai(MODELS.GPT_FALLBACK), name: 'GPT-4o-mini Fallback' };
        case 3:
        default:
            if (GEMINI_KEY) {
                return { model: google(MODELS.GEMINI_FALLBACK), name: 'Gemini Final Fallback' };
            }
            return { model: openai(MODELS.GPT_FALLBACK), name: 'GPT-4o-mini Final Fallback' };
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
        msg.includes('does not exist')
    );
}

/**
 * streamObject 호출 시 실제 첫 청크가 도착할 때까지 대기해
 * 429/500/503/타임아웃/모델 오류 발생 시 다음 AI 프로바이더(OpenAI ↔ Gemini)로 실질적으로 폴백한다.
 */
export async function startStreamObjectWithFallback<T extends z.ZodType<any>>({
    schema,
    system,
    prompt,
    temperature = 0.4,
    maxOutputTokens = 16384,
    firstChunkTimeoutMs = 25000,
    label = 'ai-stream',
}: {
    schema: T;
    system: string;
    prompt: string;
    temperature?: number;
    maxOutputTokens?: number;
    firstChunkTimeoutMs?: number;
    label?: string;
}): Promise<{ textStream: AsyncIterable<string>; object: Promise<z.infer<T>>; providerName: string }> {
    let lastError: any;

    for (let attempt = 0; attempt < 4; attempt++) {
        const { model, name: providerName } = getAIProvider(attempt);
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
                temperature,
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
}: {
    schema: T;
    system: string;
    prompt: string;
    temperature?: number;
    maxOutputTokens?: number;
    firstChunkTimeoutMs?: number;
    label?: string;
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
    });

    const encoder = new TextEncoder();
    const objPromise = started.object.then(
        (value) => ({ ok: true as const, value }),
        (error) => ({ ok: false as const, error })
    );

    // 클라이언트 이탈(모바일 앱 전환·탭 닫기 등)과 AI 실패를 구분한다.
    // - AI 생성이 끝나기 전에 클라이언트가 끊으면: 결과를 못 받았으므로 영수증을 복구(재시도 가능).
    // - AI 생성이 이미 끝난 뒤에 끊으면: 결과를 전달받았을 수 있으므로 복구하지 않는다(무료 재사용 방지).
    let clientCancelled = false;
    let aiCompleted = false;

    return new ReadableStream<Uint8Array>({
        async start(streamController) {
            try {
                for await (const chunk of started.textStream) {
                    if (clientCancelled) {
                        throw new Error(`[${label}] client disconnected mid-stream`);
                    }
                    if (chunk) {
                        streamController.enqueue(encoder.encode(chunk));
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
                    console.warn(`[${label}] client disconnected (aiCompleted=${aiCompleted})`);
                    if (!aiCompleted && onFailure) {
                        await onFailure();
                    }
                    return;
                }
                console.error(`[${label}] mid-stream error (${started.providerName}):`, err);
                if (onFailure) {
                    await onFailure();
                }
                streamController.error(err);
            }
        },
        cancel() {
            clientCancelled = true;
        },
    });
}

export async function streamTextWithFallback({
    system,
    messages,
    temperature = 0.7,
    maxOutputTokens = 4096,
    firstChunkTimeoutMs = 25000,
    label = 'ai-chat',
    onFailure,
}: {
    system: string;
    messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
    temperature?: number;
    maxOutputTokens?: number;
    firstChunkTimeoutMs?: number;
    label?: string;
    onFailure?: () => Promise<void>;
}): Promise<ReadableStream<Uint8Array>> {
    let lastError: any;

    for (let attempt = 0; attempt < 4; attempt++) {
        const { model, name: providerName } = getAIProvider(attempt);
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
                temperature,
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

            // 클라이언트 이탈과 AI 실패 구분: 생성 완료 전 이탈만 영수증 복구, 완료 후 이탈은 복구하지 않음
            let clientCancelled = false;
            let aiCompleted = false;

            return new ReadableStream<Uint8Array>({
                async start(streamController) {
                    try {
                        streamController.enqueue(encoder.encode(first.value));
                        while (true) {
                            if (clientCancelled) {
                                throw new Error(`[${label}] client disconnected mid-stream`);
                            }
                            const next = await iterator.next();
                            if (next.done) break;
                            if (next.value) {
                                streamController.enqueue(encoder.encode(next.value));
                            }
                        }
                        aiCompleted = true;
                        streamController.close();
                    } catch (err) {
                        if (clientCancelled) {
                            console.warn(`[${label}] client disconnected (aiCompleted=${aiCompleted})`);
                            if (!aiCompleted && onFailure) {
                                await onFailure();
                            }
                            return;
                        }
                        console.error(`[${label}] mid-stream error (${providerName}):`, err);
                        if (onFailure) {
                            await onFailure();
                        }
                        streamController.error(err);
                    }
                },
                cancel() {
                    clientCancelled = true;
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

