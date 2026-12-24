/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import { requestManager } from '@/lib/requests/RequestManager.ts';

export interface NormalizedRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface TranslatedBubble {
    id: number;
    x: number;
    y: number;
    width: number;
    height: number;
    originalText: string;
    translatedText: string;
    speaker?: string | null;
    tone: string;
    fontStyle?: string;
    isUppercase?: boolean;
    bgColorHex: string;
    bgGradientEndHex?: string | null;
    textColorHex: string;
    bgVariance: number;
    isDarkBg: boolean;
    eraseRects?: NormalizedRect[];
    maskDataUrl?: string | null;
    userEdited?: boolean;
}

export interface PageTranslationResult {
    pageIndex: number;
    imageWidth: number;
    imageHeight: number;
    bubbles: TranslatedBubble[];
    providerUsed?: string | null;
    cached: boolean;
    error?: string | null;
}

export interface TranslateBatchResponse {
    chapterId: number;
    targetLang: string;
    pages: PageTranslationResult[];
    providerUsed?: string | null;
}

export type TranslationProviderKind = 'GEMINI' | 'OPENAI_COMPAT' | 'DEEPL';
export type TranslationProviderHealthState = 'HEALTHY' | 'COOLDOWN_MINUTE' | 'EXHAUSTED_DAY' | 'AUTH_ERROR';

export interface TranslationProviderPublicView {
    id: string;
    name: string;
    preset: string;
    kind: TranslationProviderKind;
    baseUrl: string;
    model: string;
    maskedApiKey: string;
    hasApiKey: boolean;
    supportsVision: boolean;
    enabled: boolean;
    priority: number;
    healthState: TranslationProviderHealthState;
    cooldownRemainingSec: number;
    lastError?: string | null;
}

export interface SaveProviderItem {
    id: string;
    name: string;
    preset: string;
    kind: TranslationProviderKind;
    baseUrl: string;
    model: string;
    apiKey?: string;
    clearApiKey?: boolean;
    supportsVision: boolean;
    enabled: boolean;
    priority: number;
}

export interface ProviderTestResult {
    ok: boolean;
    latencyMs: number;
    message: string;
    healthState: TranslationProviderHealthState;
}

export interface TranslationModelStatus {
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

export interface LanguageOption {
    code: string;
    label: string;
}

export const TRANSLATION_SOURCE_LANGUAGES: LanguageOption[] = [
    { code: 'auto', label: 'Auto-detect' },
    { code: 'ko', label: 'Korean (한국어)' },
    { code: 'ja', label: 'Japanese (日本語)' },
    { code: 'en', label: 'English' },
    { code: 'es', label: 'Spanish (Español)' },
    { code: 'zh', label: 'Chinese (中文)' },
];

export const TRANSLATION_TARGET_LANGUAGES: LanguageOption[] = [
    { code: 'tr', label: 'Türkçe (Turkish)' },
    { code: 'en', label: 'English' },
    { code: 'es', label: 'Español (Spanish)' },
    { code: 'pt-BR', label: 'Português (Brasil)' },
    { code: 'fr', label: 'Français (French)' },
    { code: 'de', label: 'Deutsch (German)' },
    { code: 'it', label: 'Italiano (Italian)' },
    { code: 'ru', label: 'Русский (Russian)' },
    { code: 'ar', label: 'العربية (Arabic)' },
    { code: 'id', label: 'Bahasa Indonesia' },
    { code: 'vi', label: 'Tiếng Việt (Vietnamese)' },
    { code: 'th', label: 'ไทย (Thai)' },
    { code: 'pl', label: 'Polski (Polish)' },
    { code: 'uk', label: 'Українська (Ukrainian)' },
    { code: 'zh-Hans', label: '简体中文 (Simplified Chinese)' },
    { code: 'zh-Hant', label: '繁體中文 (Traditional Chinese)' },
    { code: 'ja', label: '日本語 (Japanese)' },
    { code: 'ko', label: '한국어 (Korean)' },
    { code: 'nl', label: 'Nederlands (Dutch)' },
    { code: 'hi', label: 'हिन्दी (Hindi)' },
];

export type TranslationFontChoice =
    | 'modern-comic'
    | 'comic-scanlation'
    | 'comic-neue'
    | 'shantell-sans'
    | 'balsamiq-sans'
    | 'system';

export const TRANSLATION_FONT_STACKS: Record<
    TranslationFontChoice,
    { label: string; css: string; uppercase?: boolean }
> = {
    'modern-comic': {
        label: 'Modern Manhwa Bold (Clean Rounded, Recommended)',
        css: '"Trebuchet MS", "Segoe UI", "Arial Rounded MT Bold", system-ui, sans-serif',
        uppercase: false,
    },
    'comic-scanlation': {
        label: 'Manga Scanlation (ALL CAPS Bold)',
        css: '"Anime Ace", "CC Wild Words", "Trebuchet MS", "Segoe UI", sans-serif',
        uppercase: true,
    },
    'comic-neue': {
        label: 'Comic Neue (Comic Clean)',
        css: '"Comic Neue", "Trebuchet MS", "Segoe UI", sans-serif',
        uppercase: false,
    },
    'shantell-sans': {
        label: 'Shantell Sans (Hand-lettered, TR/Cyrillic)',
        css: '"Shantell Sans", "Trebuchet MS", "Segoe UI", sans-serif',
        uppercase: false,
    },
    'balsamiq-sans': {
        label: 'Balsamiq Sans (Rounded Comic, TR/Cyrillic)',
        css: '"Balsamiq Sans", "Trebuchet MS", "Segoe UI", sans-serif',
        uppercase: false,
    },
    system: {
        label: 'System Sans-Serif (Mixed Case)',
        css: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        uppercase: false,
    },
};

const FONT_CHOICE_KEY = 'betterSuwayomi.aiTranslateFont.v3';
const FONT_SCALE_KEY = 'betterSuwayomi.aiTranslateFontScale.v1';
const DEFAULT_TARGET_LANG_KEY = 'betterSuwayomi.aiTranslateDefaultTargetLang.v1';
const DEFAULT_SOURCE_LANG_KEY = 'betterSuwayomi.aiTranslateDefaultSourceLang.v1';
const prefListeners = new Set<() => void>();

const notifyPrefListeners = () => {
    prefListeners.forEach((fn) => fn());
};

export const getDefaultTranslationTargetLang = (): string => {
    try {
        const raw = localStorage.getItem(DEFAULT_TARGET_LANG_KEY);
        if (raw && TRANSLATION_TARGET_LANGUAGES.some((l) => l.code === raw)) {
            return raw;
        }
    } catch {
        // ignore
    }
    return 'tr';
};

export const setDefaultTranslationTargetLang = (lang: string) => {
    try {
        localStorage.setItem(DEFAULT_TARGET_LANG_KEY, lang);
    } catch {
        // ignore
    }
    notifyPrefListeners();
};

export const useDefaultTranslationTargetLang = (): string => {
    const [val, setVal] = useState<string>(() => getDefaultTranslationTargetLang());
    useEffect(() => {
        const sync = () => setVal(getDefaultTranslationTargetLang());
        prefListeners.add(sync);
        return () => {
            prefListeners.delete(sync);
        };
    }, []);
    return val;
};

export const getDefaultTranslationSourceLang = (): string => {
    try {
        const raw = localStorage.getItem(DEFAULT_SOURCE_LANG_KEY);
        if (raw && TRANSLATION_SOURCE_LANGUAGES.some((l) => l.code === raw)) {
            return raw;
        }
    } catch {
        // ignore
    }
    return 'auto';
};

export const setDefaultTranslationSourceLang = (lang: string) => {
    try {
        localStorage.setItem(DEFAULT_SOURCE_LANG_KEY, lang);
    } catch {
        // ignore
    }
    notifyPrefListeners();
};

export const useDefaultTranslationSourceLang = (): string => {
    const [val, setVal] = useState<string>(() => getDefaultTranslationSourceLang());
    useEffect(() => {
        const sync = () => setVal(getDefaultTranslationSourceLang());
        prefListeners.add(sync);
        return () => {
            prefListeners.delete(sync);
        };
    }, []);
    return val;
};

export const getTranslationFontChoice = (): TranslationFontChoice => {
    try {
        const raw = localStorage.getItem(FONT_CHOICE_KEY);
        if (
            raw === 'modern-comic' ||
            raw === 'comic-scanlation' ||
            raw === 'comic-neue' ||
            raw === 'shantell-sans' ||
            raw === 'balsamiq-sans' ||
            raw === 'system'
        ) {
            return raw;
        }
    } catch {
        // ignore
    }
    return 'modern-comic';
};

export const setTranslationFontChoice = (choice: TranslationFontChoice) => {
    try {
        localStorage.setItem(FONT_CHOICE_KEY, choice);
    } catch {
        // ignore
    }
    notifyPrefListeners();
};

export const useTranslationFontChoice = (): TranslationFontChoice => {
    const [val, setVal] = useState<TranslationFontChoice>(() => getTranslationFontChoice());
    useEffect(() => {
        const sync = () => setVal(getTranslationFontChoice());
        prefListeners.add(sync);
        return () => {
            prefListeners.delete(sync);
        };
    }, []);
    return val;
};

export const getTranslationFontScale = (): number => {
    try {
        const raw = Number(localStorage.getItem(FONT_SCALE_KEY));
        if (Number.isFinite(raw) && raw >= 80 && raw <= 130) {
            return raw;
        }
    } catch {
        // ignore
    }
    return 100;
};

export const setTranslationFontScale = (scale: number) => {
    const clamped = Math.max(80, Math.min(130, Math.round(scale)));
    try {
        localStorage.setItem(FONT_SCALE_KEY, String(clamped));
    } catch {
        // ignore
    }
    notifyPrefListeners();
};

export const useTranslationFontScale = (): number => {
    const [val, setVal] = useState<number>(() => getTranslationFontScale());
    useEffect(() => {
        const sync = () => setVal(getTranslationFontScale());
        prefListeners.add(sync);
        return () => {
            prefListeners.delete(sync);
        };
    }, []);
    return val;
};

const apiUrl = (path: string): string => requestManager.getValidImgUrlFor(path);

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
    const resp = await fetch(apiUrl(path), {
        credentials: 'include',
        headers: {
            'Content-Type': 'application/json',
            ...(init?.headers ?? {}),
        },
        ...init,
    });
    if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(text || `HTTP ${resp.status}`);
    }
    return (await resp.json()) as T;
}

export const fetchTranslationProviders = (): Promise<TranslationProviderPublicView[]> =>
    fetchJson<TranslationProviderPublicView[]>('/api/v1/ai/translate/providers');

export const saveTranslationProviders = (providers: SaveProviderItem[]): Promise<TranslationProviderPublicView[]> =>
    fetchJson<TranslationProviderPublicView[]>('/api/v1/ai/translate/providers', {
        method: 'PUT',
        body: JSON.stringify({ providers }),
    });

export const testTranslationProvider = (providerId: string): Promise<ProviderTestResult> =>
    fetchJson<ProviderTestResult>(`/api/v1/ai/translate/providers/${encodeURIComponent(providerId)}/test`, {
        method: 'POST',
    });

export const fetchTranslationModels = (): Promise<TranslationModelStatus[]> =>
    fetchJson<TranslationModelStatus[]>('/api/v1/ai/translate/models');

export const downloadTranslationModel = (modelId: string): Promise<TranslationModelStatus> =>
    fetchJson<TranslationModelStatus>(`/api/v1/ai/translate/models/${encodeURIComponent(modelId)}/download`, {
        method: 'POST',
    });

export const deleteTranslationModel = (modelId: string): Promise<TranslationModelStatus> =>
    fetchJson<TranslationModelStatus>(`/api/v1/ai/translate/models/${encodeURIComponent(modelId)}`, {
        method: 'DELETE',
    });

export interface OllamaModelInfo {
    name: string;
    sizeBytes: number;
}

export const fetchOllamaModels = (baseUrl?: string): Promise<OllamaModelInfo[]> =>
    fetchJson<OllamaModelInfo[]>(
        `/api/v1/ai/translate/ollama/models${baseUrl ? `?baseUrl=${encodeURIComponent(baseUrl)}` : ''}`,
    );

export interface GlossaryEntry {
    id: number;
    mangaId: number;
    targetLang: string;
    sourceTerm: string;
    translatedTerm: string;
    termType: string;
    notes: string;
    isLocked: boolean;
    usageCount: number;
    lastChapterNum: number;
}

export interface CharacterVoiceEntry {
    mangaId: number;
    targetLang: string;
    speakerName: string;
    gender: string;
    speechStyle: string;
    relations: Record<string, string>;
    isLocked: boolean;
}

export interface ChapterSummaryEntry {
    id: number;
    mangaId: number;
    chapterId: number;
    chapterNumber: number;
    summaryText: string;
    isArcCompressed: boolean;
    updatedAt: number;
}

export interface SeriesMemoryPayload {
    mangaId: number;
    targetLang: string;
    glossary: GlossaryEntry[];
    characters: CharacterVoiceEntry[];
    summaries: ChapterSummaryEntry[];
}

export interface UpsertGlossaryRequest {
    targetLang: string;
    sourceTerm: string;
    translatedTerm: string;
    termType: string;
    notes?: string;
    isLocked: boolean;
}

export const fetchSeriesMemory = (mangaId: number, targetLang: string): Promise<SeriesMemoryPayload> =>
    fetchJson<SeriesMemoryPayload>(
        `/api/v1/ai/translate/memory/${mangaId}?targetLang=${encodeURIComponent(targetLang)}`,
    );

export const upsertGlossaryTerm = (mangaId: number, req: UpsertGlossaryRequest): Promise<GlossaryEntry> =>
    fetchJson<GlossaryEntry>(`/api/v1/ai/translate/memory/${mangaId}/glossary`, {
        method: 'PUT',
        body: JSON.stringify(req),
    });

export const deleteGlossaryTerm = (mangaId: number, entryId: number): Promise<{ deleted: boolean }> =>
    fetchJson<{ deleted: boolean }>(`/api/v1/ai/translate/memory/${mangaId}/glossary/${entryId}`, {
        method: 'DELETE',
    });

export const importSeriesMemory = (
    mangaId: number,
    req: { targetLang: string; glossary: GlossaryEntry[]; characters: CharacterVoiceEntry[] },
): Promise<SeriesMemoryPayload> =>
    fetchJson<SeriesMemoryPayload>(`/api/v1/ai/translate/memory/${mangaId}/import`, {
        method: 'POST',
        body: JSON.stringify(req),
    });

let bubbleEditMode = false;
const editModeListeners = new Set<(v: boolean) => void>();

export const setTranslationEditMode = (next: boolean) => {
    if (bubbleEditMode === next) {
        return;
    }
    bubbleEditMode = next;
    editModeListeners.forEach((fn) => fn(next));
};

export const useTranslationEditMode = (): boolean => {
    const [val, setVal] = useState(bubbleEditMode);
    useEffect(() => {
        editModeListeners.add(setVal);
        return () => {
            editModeListeners.delete(setVal);
        };
    }, []);
    return val;
};

export const cancelServerTranslationJobs = (): void => {
    void fetch(apiUrl('/api/v1/ai/translate/cancel'), {
        method: 'POST',
        credentials: 'include',
    }).catch(() => {});
};

export interface AiTranslateProgressState {
    visible: boolean;
    stage: 'idle' | 'processing' | 'done';
    completed: number;
    total: number;
    percent: number;
    providerUsed: string | null;
    elapsedMs: number;
}

const MINI_BATCH_SIZE = 4;

// Client-side page cache keyed by `${chapterId}:${targetLang}:${pageIndex}`
const pageCache = new Map<string, PageTranslationResult>();
const inFlightPages = new Map<string, Promise<PageTranslationResult | null>>();
const activeControllers = new Set<AbortController>();
const cacheListeners = new Set<() => void>();
const progressListeners = new Set<() => void>();
let cacheVersion = 0;

let progressState: AiTranslateProgressState = {
    visible: false,
    stage: 'idle',
    completed: 0,
    total: 0,
    percent: 0,
    providerUsed: null,
    elapsedMs: 0,
};
let sessionCompleted = 0;
let sessionTotal = 0;
let batchStartedAt = 0;
let hideProgressTimer: number | null = null;

const notifyCacheChange = () => {
    cacheVersion += 1;
    cacheListeners.forEach((fn) => fn());
};

export const patchCachedBubbleTranslation = async (
    chapterId: number,
    pageIndex: number,
    bubbleId: number,
    targetLang: string,
    translatedText: string,
): Promise<PageTranslationResult> => {
    const updated = await fetchJson<PageTranslationResult>(
        `/api/v1/ai/translate/cache/${chapterId}/${pageIndex}/${bubbleId}`,
        {
            method: 'PATCH',
            body: JSON.stringify({ translatedText, targetLang }),
        },
    );
    pageCache.set(`${chapterId}:${targetLang}:${pageIndex}`, updated);
    notifyCacheChange();
    return updated;
};

const emitProgress = (next: AiTranslateProgressState) => {
    progressState = next;
    progressListeners.forEach((fn) => fn());
};

const clearHideProgressTimer = () => {
    if (hideProgressTimer !== null) {
        window.clearTimeout(hideProgressTimer);
        hideProgressTimer = null;
    }
};

const updateTranslateProgress = (stage: AiTranslateProgressState['stage'], providerUsed?: string | null) => {
    clearHideProgressTimer();
    const effectiveProvider = providerUsed !== undefined ? providerUsed : progressState.providerUsed;
    const total = Math.max(sessionTotal, sessionCompleted + inFlightPages.size);
    const completed = Math.min(sessionCompleted, total);
    const elapsedMs = batchStartedAt > 0 ? Math.max(0, Math.round(performance.now() - batchStartedAt)) : 0;

    if (stage === 'idle') {
        sessionCompleted = 0;
        sessionTotal = 0;
        batchStartedAt = 0;
        emitProgress({
            visible: false,
            stage: 'idle',
            completed: 0,
            total: 0,
            percent: 0,
            providerUsed: null,
            elapsedMs: 0,
        });
        return;
    }

    if (stage === 'done') {
        emitProgress({
            visible: total > 0,
            stage: 'done',
            completed: total,
            total,
            percent: 100,
            providerUsed: effectiveProvider,
            elapsedMs,
        });
        hideProgressTimer = window.setTimeout(() => {
            updateTranslateProgress('idle');
        }, 2500);
        return;
    }

    const percent = total > 0 ? Math.min(99, Math.round((completed / total) * 100)) : 0;
    emitProgress({
        visible: true,
        stage: 'processing',
        completed,
        total,
        percent,
        providerUsed: effectiveProvider,
        elapsedMs,
    });
};

export const useAiTranslateProgress = (): AiTranslateProgressState => {
    const [state, setState] = useState<AiTranslateProgressState>(progressState);
    useEffect(() => {
        const sync = () => setState(progressState);
        progressListeners.add(sync);
        sync();
        return () => {
            progressListeners.delete(sync);
        };
    }, []);
    return state;
};

export const clearLocalTranslationCacheForChapter = (chapterId: number | undefined) => {
    if (chapterId === undefined) {
        return;
    }
    const prefix = `${chapterId}:`;
    Array.from(pageCache.keys()).forEach((k) => {
        if (k.startsWith(prefix)) {
            pageCache.delete(k);
        }
    });
    notifyCacheChange();
};

export const clearChapterTranslationCache = async (chapterId: number): Promise<void> => {
    await fetchJson(`/api/v1/ai/translate/cache/${chapterId}`, { method: 'DELETE' });
    clearLocalTranslationCacheForChapter(chapterId);
};

export const cancelAllClientTranslationJobs = () => {
    activeControllers.forEach((ctrl) => ctrl.abort());
    activeControllers.clear();
    inFlightPages.clear();
    updateTranslateProgress('idle');
    cancelServerTranslationJobs();
};

const enqueueMiniBatch = (
    mangaId: number,
    chapterId: number,
    startPageIndex: number,
    totalPages: number,
    targetLang: string,
    sourceLang: string,
    readingMode: string,
): void => {
    const maxPage = totalPages > 0 ? totalPages - 1 : startPageIndex + MINI_BATCH_SIZE - 1;
    const batchStart = Math.floor(startPageIndex / MINI_BATCH_SIZE) * MINI_BATCH_SIZE;
    const candidateIndices: number[] = [];
    for (let p = batchStart; p < batchStart + MINI_BATCH_SIZE && p <= maxPage; p += 1) {
        const key = `${chapterId}:${targetLang}:${p}`;
        if (!pageCache.has(key) && !inFlightPages.has(key)) {
            candidateIndices.push(p);
        }
    }
    if (candidateIndices.length === 0) {
        return;
    }

    if (batchStartedAt === 0) {
        batchStartedAt = performance.now();
    }
    sessionTotal += candidateIndices.length;
    updateTranslateProgress('processing');

    const controller = new AbortController();
    activeControllers.add(controller);

    const batchPromise = fetchJson<TranslateBatchResponse>('/api/v1/ai/translate/batch', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
            mangaId,
            chapterId,
            pageIndices: candidateIndices,
            targetLang,
            sourceLang,
            readingMode,
            forceRetranslate: false,
        }),
    })
        .then((resp) => {
            const byPage = new Map<number, PageTranslationResult>();
            resp.pages.forEach((p) => {
                byPage.set(p.pageIndex, p);
                if (!p.error) {
                    pageCache.set(`${chapterId}:${targetLang}:${p.pageIndex}`, p);
                }
            });
            sessionCompleted += candidateIndices.length;
            notifyCacheChange();
            return { byPage, providerUsed: resp.providerUsed ?? null };
        })
        .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === 'AbortError') {
                return null;
            }
            throw err;
        })
        .finally(() => {
            activeControllers.delete(controller);
            candidateIndices.forEach((p) => {
                inFlightPages.delete(`${chapterId}:${targetLang}:${p}`);
            });
            if (inFlightPages.size === 0) {
                if (sessionCompleted > 0) {
                    updateTranslateProgress('done');
                } else {
                    updateTranslateProgress('idle');
                }
            } else {
                updateTranslateProgress('processing');
            }
        });

    void batchPromise
        .then((res) => {
            if (res?.providerUsed) {
                updateTranslateProgress(inFlightPages.size === 0 ? 'done' : 'processing', res.providerUsed);
            }
        })
        .catch(() => {});

    candidateIndices.forEach((p) => {
        const key = `${chapterId}:${targetLang}:${p}`;
        inFlightPages.set(
            key,
            batchPromise.then((res) => res?.byPage.get(p) ?? null),
        );
    });
};

export interface PageTranslationHookState {
    result: PageTranslationResult | null;
    loading: boolean;
    error: string | null;
}

export const useReaderPageTranslation = (
    mangaId: number | undefined,
    chapterId: number | undefined,
    pageIndex: number,
    totalPages: number,
    enabled: boolean,
    targetLang: string,
    sourceLang: string,
    readingMode: string,
    shouldLoad: boolean,
): PageTranslationHookState => {
    const [, setVer] = useState(cacheVersion);
    const cacheKey = chapterId !== undefined ? `${chapterId}:${targetLang}:${pageIndex}` : '';
    const cached = cacheKey ? (pageCache.get(cacheKey) ?? null) : null;
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const sync = () => setVer(cacheVersion);
        cacheListeners.add(sync);
        return () => {
            cacheListeners.delete(sync);
        };
    }, []);

    useEffect(() => {
        if (!enabled || !shouldLoad || !mangaId || !chapterId || !cacheKey) {
            setLoading(false);
            return undefined;
        }

        // Trigger background prefetch for the next 4-page window when user enters the second half of a batch (e.g. N+2)
        const offsetInBatch = pageIndex % MINI_BATCH_SIZE;
        if (offsetInBatch >= 2) {
            const nextBatchStart = (Math.floor(pageIndex / MINI_BATCH_SIZE) + 1) * MINI_BATCH_SIZE;
            if (totalPages <= 0 || nextBatchStart < totalPages) {
                enqueueMiniBatch(mangaId, chapterId, nextBatchStart, totalPages, targetLang, sourceLang, readingMode);
            }
        }

        if (pageCache.has(cacheKey)) {
            setLoading(false);
            setError(pageCache.get(cacheKey)?.error ?? null);
            return undefined;
        }

        let cancelled = false;
        setLoading(true);
        setError(null);

        enqueueMiniBatch(mangaId, chapterId, pageIndex, totalPages, targetLang, sourceLang, readingMode);
        const promise = inFlightPages.get(cacheKey);
        if (!promise) {
            setLoading(false);
            return undefined;
        }

        void promise
            .then((res) => {
                if (cancelled) {
                    return;
                }
                setLoading(false);
                if (res?.error) {
                    setError(res.error);
                }
            })
            .catch((err: unknown) => {
                if (cancelled) {
                    return;
                }
                setLoading(false);
                setError(err instanceof Error ? err.message : 'Translation failed');
            });

        return () => {
            cancelled = true;
        };
    }, [
        enabled,
        shouldLoad,
        mangaId,
        chapterId,
        pageIndex,
        totalPages,
        targetLang,
        sourceLang,
        readingMode,
        cacheKey,
        cached,
    ]);

    return {
        result: cached,
        loading: enabled && !cached && loading,
        error,
    };
};

// Global "Hold T to peek original" hook
const peekListeners = new Set<(peeking: boolean) => void>();
let isPeekingOriginal = false;
let peekKeyListenersAttached = false;

const setPeeking = (next: boolean) => {
    if (isPeekingOriginal === next) {
        return;
    }
    isPeekingOriginal = next;
    peekListeners.forEach((fn) => fn(next));
};

const isEditableTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
};

const attachPeekKeyListeners = () => {
    if (peekKeyListenersAttached || typeof window === 'undefined') {
        return;
    }
    peekKeyListenersAttached = true;

    window.addEventListener('keydown', (e) => {
        if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableTarget(e.target)) {
            setPeeking(true);
        }
    });
    window.addEventListener('keyup', (e) => {
        if (e.key.toLowerCase() === 't') {
            setPeeking(false);
        }
    });
    window.addEventListener('blur', () => setPeeking(false));
};

export const useTranslationOriginalPeek = (enabled: boolean): boolean => {
    const [peeking, setLocalPeeking] = useState(isPeekingOriginal);

    useEffect(() => {
        if (!enabled) {
            setLocalPeeking(false);
            return undefined;
        }
        attachPeekKeyListeners();
        setLocalPeeking(isPeekingOriginal);
        peekListeners.add(setLocalPeeking);
        return () => {
            peekListeners.delete(setLocalPeeking);
        };
    }, [enabled]);

    return enabled && peeking;
};
