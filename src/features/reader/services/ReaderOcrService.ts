/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import { requestManager } from '@/lib/requests/RequestManager.ts';

export interface OcrLine {
    x: number;
    y: number;
    width: number;
    height: number;
    text: string;
}

export interface OcrBubble {
    id: number;
    x: number;
    y: number;
    width: number;
    height: number;
    text: string;
    lines: OcrLine[];
    bgColorHex: string;
    textColorHex: string;
    isDarkBg: boolean;
    angle?: number;
    fontWeight?: number;
    textAlign?: 'left' | 'center' | string;
    lineHeightRatio?: number;
    hasComplexBg?: boolean;
}

export interface OcrPageResult {
    pageIndex: number;
    imageWidth: number;
    imageHeight: number;
    bubbles: OcrBubble[];
    modelUsed?: string | null;
    cached: boolean;
    error?: string | null;
}

export interface OcrBatchResponse {
    chapterId: number;
    ocrLang: string;
    pages: OcrPageResult[];
    modelUsed?: string | null;
}

export interface OcrModelStatus {
    id: string;
    name: string;
    description: string;
    required: boolean;
    installed: boolean;
    downloading: boolean;
    downloadProgress: number;
    sizeBytes: number;
    expectedSizeBytes: number;
    executionProvider: string;
    lastError?: string | null;
}

export interface PageIdentity {
    mangaId: number;
    chapterId?: number;
    chapterIndex?: number;
    pageIndex: number;
}

const PAGE_URL_REGEX = /\/manga\/(\d+)\/chapter\/(\d+)\/page\/(\d+)/;

/**
 * Extracts exact `(mangaId, chapterIndex, pageIndex)` from the page image URL so
 * Infinite Scroll chapters never overlay another chapter's bubbles onto this page.
 */
export const parsePageIdentityFromSrc = (
    src: string | undefined,
    fallbackMangaId: number | undefined,
    fallbackChapterId: number | undefined,
    fallbackPageIndex: number | undefined,
): PageIdentity | null => {
    if (src) {
        const match = PAGE_URL_REGEX.exec(src);
        if (match) {
            return {
                mangaId: Number(match[1]),
                chapterIndex: Number(match[2]),
                pageIndex: Number(match[3]),
            };
        }
    }
    if (fallbackMangaId && fallbackChapterId !== undefined && fallbackPageIndex !== undefined) {
        return {
            mangaId: fallbackMangaId,
            chapterId: fallbackChapterId,
            pageIndex: fallbackPageIndex,
        };
    }
    return null;
};

const buildChapterScopeKey = (identity: PageIdentity): string =>
    identity.chapterIndex !== undefined ? `m${identity.mangaId}:ci${identity.chapterIndex}` : `ch${identity.chapterId}`;

export const OCR_LANGUAGES = [
    { code: 'en', label: 'English (PP-OCRv5)' },
    { code: 'latin', label: 'Latin / EU / TR (PP-OCRv5)' },
    { code: 'ko', label: 'Korean / EN (PP-OCRv5)' },
    { code: 'multi', label: 'Multilingual EN / JA / ZH (PP-OCRv5)' },
    { code: 'auto', label: 'Auto (PP-OCRv5 default)' },
] as const;

const apiUrl = (path: string): string => {
    const base = requestManager.getBaseUrl().replace(/\/+$/, '');
    return `${base}${path}`;
};

const fetchJson = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const res = await fetch(apiUrl(path), {
        credentials: 'include',
        headers: {
            'Content-Type': 'application/json',
            ...(init?.headers ?? {}),
        },
        ...init,
    });
    if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
            const payload = (await res.json()) as { error?: string };
            if (payload.error) {
                msg = payload.error;
            }
        } catch {
            // ignore non-json body
        }
        throw new Error(msg);
    }
    return (await res.json()) as T;
};

const DEFAULT_OCR_LANG_KEY = 'betterSuwayomi.ocrDefaultLang.v1';
let defaultOcrLang = 'en';
try {
    const saved = window.localStorage.getItem(DEFAULT_OCR_LANG_KEY);
    if (saved) {
        defaultOcrLang = saved;
    }
} catch {
    // ignore storage errors
}
const defaultLangListeners = new Set<(v: string) => void>();

export const setDefaultOcrLang = (lang: string) => {
    defaultOcrLang = lang;
    try {
        window.localStorage.setItem(DEFAULT_OCR_LANG_KEY, lang);
    } catch {
        // ignore storage errors
    }
    defaultLangListeners.forEach((fn) => fn(lang));
};

export const useDefaultOcrLang = (): string => {
    const [val, setVal] = useState(defaultOcrLang);
    useEffect(() => {
        defaultLangListeners.add(setVal);
        return () => {
            defaultLangListeners.delete(setVal);
        };
    }, []);
    return val;
};

export const buildCleanPageUrl = (identity: PageIdentity | null, ocrLang: string, cacheKey?: string): string | null => {
    if (!identity) {
        return null;
    }
    const params = new URLSearchParams();
    params.set('mangaId', String(identity.mangaId));
    if (identity.chapterId !== undefined) {
        params.set('chapterId', String(identity.chapterId));
    }
    if (identity.chapterIndex !== undefined) {
        params.set('chapterIndex', String(identity.chapterIndex));
    }
    params.set('pageIndex', String(identity.pageIndex));
    params.set('ocrLang', ocrLang || 'en');
    if (cacheKey) {
        params.set('v', cacheKey);
    }
    return apiUrl(`/api/v1/ai/ocr/clean-page?${params.toString()}`);
};

export const fetchOcrModels = (): Promise<OcrModelStatus[]> => fetchJson<OcrModelStatus[]>('/api/v1/ai/ocr/models');

export const downloadOcrModel = (modelId: string): Promise<OcrModelStatus> =>
    fetchJson<OcrModelStatus>(`/api/v1/ai/ocr/models/${encodeURIComponent(modelId)}/download`, {
        method: 'POST',
    });

export const deleteOcrModel = (modelId: string): Promise<OcrModelStatus> =>
    fetchJson<OcrModelStatus>(`/api/v1/ai/ocr/models/${encodeURIComponent(modelId)}`, {
        method: 'DELETE',
    });

export const cancelServerOcrJobs = (): void => {
    void fetch(apiUrl('/api/v1/ai/ocr/cancel'), {
        method: 'POST',
        credentials: 'include',
    }).catch(() => {});
};

export interface AiOcrProgressState {
    visible: boolean;
    stage: 'idle' | 'processing' | 'done';
    completed: number;
    total: number;
    percent: number;
    modelUsed: string | null;
}

const MAX_CONCURRENT_OCR_REQUESTS = 2;
const MAX_OCR_CACHE_ENTRIES = 250;
const pageCache = new Map<string, OcrPageResult>();
const inFlightPages = new Map<string, Promise<OcrPageResult | null>>();
const activeControllers = new Set<AbortController>();
const pendingQueue: Array<{ pageIndex: number; run: () => void; cancel: () => void }> = [];
let activeRequestCount = 0;
let activeReaderPageIndex = 0;
const cacheListeners = new Set<() => void>();
const progressListeners = new Set<() => void>();

const getPageCacheLru = (key: string): OcrPageResult | undefined => {
    const hit = pageCache.get(key);
    if (hit) {
        pageCache.delete(key);
        pageCache.set(key, hit);
    }
    return hit;
};

const putPageCacheLru = (key: string, value: OcrPageResult) => {
    pageCache.delete(key);
    pageCache.set(key, value);
    while (pageCache.size > MAX_OCR_CACHE_ENTRIES) {
        const oldestKey = pageCache.keys().next().value;
        if (!oldestKey) {
            break;
        }
        pageCache.delete(oldestKey);
    }
};

const getOcrTaskPriority = (pageIndex: number): number => {
    const diff = pageIndex - activeReaderPageIndex;
    if (diff === 0) {
        return 0;
    }
    if (diff > 0) {
        return diff;
    }
    return Math.abs(diff) + 20;
};

const drainRequestQueue = () => {
    while (activeRequestCount < MAX_CONCURRENT_OCR_REQUESTS && pendingQueue.length > 0) {
        let bestIdx = 0;
        let bestPrio = getOcrTaskPriority(pendingQueue[0].pageIndex);
        for (let i = 1; i < pendingQueue.length; i += 1) {
            const prio = getOcrTaskPriority(pendingQueue[i].pageIndex);
            if (prio < bestPrio) {
                bestPrio = prio;
                bestIdx = i;
            }
        }
        const [next] = pendingQueue.splice(bestIdx, 1);
        if (next) {
            activeRequestCount += 1;
            next.run();
        }
    }
};

export const setActiveReaderPageIndexForOcr = (pageIndex: number) => {
    activeReaderPageIndex = pageIndex;
};

let progressState: AiOcrProgressState = {
    visible: false,
    stage: 'idle',
    completed: 0,
    total: 0,
    percent: 0,
    modelUsed: null,
};
let sessionCompleted = 0;
let sessionTotal = 0;
let hideProgressTimer: number | null = null;

const notifyCacheChange = () => {
    cacheListeners.forEach((fn) => fn());
};

const emitProgress = (next: AiOcrProgressState) => {
    progressState = next;
    progressListeners.forEach((fn) => fn());
};

const updateProgressCounters = (deltaCompleted: number, deltaTotal: number, modelUsed?: string | null) => {
    if (hideProgressTimer !== null) {
        window.clearTimeout(hideProgressTimer);
        hideProgressTimer = null;
    }
    sessionCompleted += deltaCompleted;
    sessionTotal += deltaTotal;
    const total = Math.max(sessionTotal, sessionCompleted, 1);
    const completed = Math.min(sessionCompleted, total);
    const percent = Math.round((completed / total) * 100);
    const done = completed >= total && inFlightPages.size === 0;

    emitProgress({
        visible: true,
        stage: done ? 'done' : 'processing',
        completed,
        total,
        percent: done ? 100 : percent,
        modelUsed: modelUsed ?? progressState.modelUsed,
    });

    if (done) {
        hideProgressTimer = window.setTimeout(() => {
            sessionCompleted = 0;
            sessionTotal = 0;
            emitProgress({
                visible: false,
                stage: 'idle',
                completed: 0,
                total: 0,
                percent: 0,
                modelUsed: null,
            });
            hideProgressTimer = null;
        }, 2000);
    }
};

export const useAiOcrProgress = (): AiOcrProgressState => {
    const [state, setState] = useState(progressState);
    useEffect(() => {
        const listener = () => setState(progressState);
        progressListeners.add(listener);
        return () => {
            progressListeners.delete(listener);
        };
    }, []);
    return state;
};

export const cancelAllClientOcrJobs = () => {
    const queued = pendingQueue.splice(0, pendingQueue.length);
    queued.forEach((item) => item.cancel());
    activeControllers.forEach((c) => c.abort());
    activeControllers.clear();
    inFlightPages.clear();
    cancelServerOcrJobs();
    if (hideProgressTimer !== null) {
        window.clearTimeout(hideProgressTimer);
        hideProgressTimer = null;
    }
    sessionCompleted = 0;
    sessionTotal = 0;
    emitProgress({
        visible: false,
        stage: 'idle',
        completed: 0,
        total: 0,
        percent: 0,
        modelUsed: null,
    });
};

export const clearChapterOcrCache = async (chapterId: number): Promise<void> => {
    pageCache.clear();
    notifyCacheChange();
    await fetchJson(`/api/v1/ai/ocr/cache/${chapterId}`, { method: 'DELETE' });
};

export const clearAllOcrCache = async (): Promise<void> => {
    pageCache.clear();
    notifyCacheChange();
    await fetchJson('/api/v1/ai/ocr/cache', { method: 'DELETE' });
};

const enqueuePageBatch = (
    identity: PageIdentity,
    _totalPages: number,
    ocrLang: string,
    readingMode: string,
): Promise<OcrPageResult | null> => {
    const scope = buildChapterScopeKey(identity);
    const key = `${scope}:${ocrLang}:${identity.pageIndex}`;
    const existing = getPageCacheLru(key);
    if (existing) {
        return Promise.resolve(existing);
    }
    const inFlight = inFlightPages.get(key);
    if (inFlight) {
        return inFlight;
    }

    updateProgressCounters(0, 1);

    const pagePromise = new Promise<OcrPageResult | null>((resolve) => {
        const run = () => {
            const controller = new AbortController();
            activeControllers.add(controller);

            fetchJson<OcrBatchResponse>('/api/v1/ai/ocr/batch', {
                method: 'POST',
                signal: controller.signal,
                body: JSON.stringify({
                    mangaId: identity.mangaId,
                    chapterId: identity.chapterId ?? null,
                    chapterIndex: identity.chapterIndex ?? null,
                    pageIndices: [identity.pageIndex],
                    ocrLang,
                    readingMode,
                }),
            })
                .then((resp) => {
                    const page = resp.pages.find((p) => p.pageIndex === identity.pageIndex) ?? resp.pages[0] ?? null;
                    if (page && !page.error) {
                        putPageCacheLru(key, page);
                    }
                    notifyCacheChange();
                    updateProgressCounters(1, 0, resp.modelUsed ?? null);
                    resolve(page);
                })
                .catch((e: unknown) => {
                    if (controller.signal.aborted) {
                        resolve(null);
                        return;
                    }
                    updateProgressCounters(1, 0);
                    const message = e instanceof Error ? e.message : 'OCR failed';
                    resolve({
                        pageIndex: identity.pageIndex,
                        imageWidth: 0,
                        imageHeight: 0,
                        bubbles: [],
                        cached: false,
                        error: message,
                    } satisfies OcrPageResult);
                })
                .finally(() => {
                    activeControllers.delete(controller);
                    inFlightPages.delete(key);
                    activeRequestCount = Math.max(0, activeRequestCount - 1);
                    drainRequestQueue();
                });
        };

        pendingQueue.push({
            pageIndex: identity.pageIndex,
            run,
            cancel: () => {
                inFlightPages.delete(key);
                resolve(null);
            },
        });
        drainRequestQueue();
    });

    inFlightPages.set(key, pagePromise);
    return pagePromise;
};

export const useReaderPageOcr = (
    identity: PageIdentity | null,
    totalPages: number,
    enabled: boolean,
    ocrLang: string,
    readingMode: string,
    shouldFetch: boolean,
): { result: OcrPageResult | null; loading: boolean; error: string | null } => {
    const scope = identity ? buildChapterScopeKey(identity) : null;
    const cacheKey = identity && scope ? `${scope}:${ocrLang}:${identity.pageIndex}` : null;
    const [result, setResult] = useState<OcrPageResult | null>(() =>
        cacheKey ? (pageCache.get(cacheKey) ?? null) : null,
    );
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [cacheTick, setCacheTick] = useState(0);

    useEffect(() => {
        const listener = () => setCacheTick((v) => v + 1);
        cacheListeners.add(listener);
        return () => {
            cacheListeners.delete(listener);
        };
    }, []);

    useEffect(() => {
        if (!cacheKey) {
            setResult(null);
            return;
        }
        const cached = pageCache.get(cacheKey);
        if (cached) {
            setResult(cached);
            setError(null);
        } else {
            setResult(null);
        }
    }, [cacheKey, cacheTick]);

    const identityMangaId = identity?.mangaId;
    const identityChapterId = identity?.chapterId;
    const identityChapterIndex = identity?.chapterIndex;
    const identityPageIndex = identity?.pageIndex;

    useEffect(() => {
        if (
            !enabled ||
            !shouldFetch ||
            !identityMangaId ||
            identityPageIndex === undefined ||
            (identityChapterId === undefined && identityChapterIndex === undefined) ||
            !cacheKey
        ) {
            setLoading(false);
            return;
        }
        const cached = pageCache.get(cacheKey);
        if (cached) {
            setResult(cached);
            setLoading(false);
            setError(null);
            return;
        }

        let cancelled = false;
        setLoading(true);
        setError(null);

        const stableIdentity: PageIdentity = {
            mangaId: identityMangaId,
            chapterId: identityChapterId,
            chapterIndex: identityChapterIndex,
            pageIndex: identityPageIndex,
        };

        void enqueuePageBatch(stableIdentity, totalPages, ocrLang, readingMode).then((res) => {
            if (cancelled) {
                return;
            }
            setLoading(false);
            if (!res) {
                return;
            }
            if (res.error) {
                setError(res.error);
            } else {
                setResult(res);
                setError(null);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [
        enabled,
        shouldFetch,
        identityMangaId,
        identityChapterId,
        identityChapterIndex,
        identityPageIndex,
        totalPages,
        ocrLang,
        readingMode,
        cacheKey,
        cacheTick,
    ]);

    return { result, loading, error };
};
