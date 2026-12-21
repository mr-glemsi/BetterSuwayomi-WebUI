/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import { ReaderAiUpscaleMode } from '@/features/reader/Reader.types.ts';
import { appendAiUpscaleParam } from '@/features/reader/services/ReaderSourceZoom.ts';
import { getAiUpscaleForwardBuffer, subscribeAiPreferences } from '@/features/reader/services/ReaderAiPreferences.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { Notifications } from '@/base/notification/Notifications.ts';

const MAX_CACHE_ENTRIES = 200;
const MAX_CONCURRENT_2X = 1;
const MAX_BACKWARD_WINDOW = 1;
const CLIENT_PAGE_WATCHDOG_MS = 38_000;
const PAGE_URL_REGEX = /^(.*\/api\/v1\/manga\/\d+\/chapter\/\d+)\/page\/(\d+)/;

interface CachedUpscaleEntry {
    blobUrl: string;
    chapterId: number | undefined;
}

export type AiPageStatus = 'idle' | 'processing' | 'done';

export interface AiUpscaleProgressState {
    visible: boolean;
    stage: 'idle' | 'processing' | 'done';
    completed: number;
    total: number;
    percent: number;
    elapsedMs: number;
}

interface QueueTask {
    url: string;
    pageIndex: number;
    chapterId: number | undefined;
    mode: ReaderAiUpscaleMode;
    modelId: string | null;
    controller: AbortController;
    listeners: Set<(blobUrl: string | null) => void>;
    started: boolean;
}

const blobCache = new Map<string, CachedUpscaleEntry>();
const pendingTasks = new Map<string, QueueTask>();
const listenersByActivePage = new Set<() => void>();
const modelIdListeners = new Set<() => void>();
const progressListeners = new Set<() => void>();
const pageStatusListeners = new Set<() => void>();
const triggeredBatches = new Set<string>();
const pageStatuses = new Map<string, AiPageStatus>();

let pageStatusVersion = 0;

const notifyPageStatusChange = () => {
    pageStatusVersion += 1;
    pageStatusListeners.forEach((fn) => fn());
};

const setPageStatus = (chapterId: number | undefined, pageIndex: number, status: AiPageStatus) => {
    if (chapterId === undefined) {
        return;
    }
    const key = `${chapterId}:${pageIndex}`;
    if (status === 'idle') {
        if (pageStatuses.delete(key)) {
            notifyPageStatusChange();
        }
        return;
    }
    if (pageStatuses.get(key) !== status) {
        pageStatuses.set(key, status);
        notifyPageStatusChange();
    }
};

export const useAiUpscalePageStatuses = (
    chapterId: number | undefined,
    enabled: boolean,
): ReadonlyMap<number, AiPageStatus> => {
    const [, setVersion] = useState(pageStatusVersion);
    useEffect(() => {
        if (!enabled || chapterId === undefined) {
            return undefined;
        }
        const sync = () => setVersion(pageStatusVersion);
        pageStatusListeners.add(sync);
        sync();
        return () => {
            pageStatusListeners.delete(sync);
        };
    }, [chapterId, enabled]);

    const result = new Map<number, AiPageStatus>();
    if (!enabled || chapterId === undefined) {
        return result;
    }
    const prefix = `${chapterId}:`;
    pageStatuses.forEach((status, key) => {
        if (key.startsWith(prefix)) {
            const idx = Number(key.slice(prefix.length));
            if (Number.isFinite(idx)) {
                result.set(idx, status);
            }
        }
    });
    return result;
};

let activeReaderPageIndex = 0;
let activeUpscaleModelId: string | null = null;
let runningCount = 0;
let forwardWindowSize = getAiUpscaleForwardBuffer();
let batchTimer: number | null = null;
let lastOverloadNoticeAt = 0;

let progressState: AiUpscaleProgressState = {
    visible: false,
    stage: 'idle',
    completed: 0,
    total: 0,
    percent: 0,
    elapsedMs: 0,
};
let sessionCompletedCount = 0;
let sessionTotalCount = 0;
let activeBatchStartedAt = 0;
let hideProgressTimer: number | null = null;

const emitProgress = (next: AiUpscaleProgressState) => {
    progressState = next;
    progressListeners.forEach((fn) => fn());
};

const clearHideProgressTimer = () => {
    if (hideProgressTimer !== null) {
        window.clearTimeout(hideProgressTimer);
        hideProgressTimer = null;
    }
};

const updateUpscaleProgress = (stage: AiUpscaleProgressState['stage']) => {
    clearHideProgressTimer();
    const total = Math.max(sessionTotalCount, sessionCompletedCount + pendingTasks.size);
    const completed = Math.min(sessionCompletedCount, total);
    const elapsedMs = activeBatchStartedAt > 0 ? Math.max(0, Math.round(performance.now() - activeBatchStartedAt)) : 0;

    if (stage === 'idle') {
        sessionCompletedCount = 0;
        sessionTotalCount = 0;
        activeBatchStartedAt = 0;
        emitProgress({ visible: false, stage: 'idle', completed: 0, total: 0, percent: 0, elapsedMs: 0 });
        return;
    }

    if (stage === 'done') {
        emitProgress({
            visible: total > 0,
            stage: 'done',
            completed: total,
            total,
            percent: 100,
            elapsedMs,
        });
        hideProgressTimer = window.setTimeout(() => {
            hideProgressTimer = null;
            if (runningCount === 0 && pendingTasks.size === 0) {
                sessionCompletedCount = 0;
                sessionTotalCount = 0;
                activeBatchStartedAt = 0;
                emitProgress({ visible: false, stage: 'idle', completed: 0, total: 0, percent: 0, elapsedMs: 0 });
            }
        }, 1200);
        return;
    }

    const percent = total > 0 ? Math.min(99, Math.round((completed / total) * 100)) : 0;
    emitProgress({
        visible: true,
        stage: 'processing',
        completed,
        total,
        percent,
        elapsedMs,
    });
};

export const useAiUpscaleProgress = (): AiUpscaleProgressState => {
    const [state, setState] = useState<AiUpscaleProgressState>(() => progressState);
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

export const cancelServerAiJobs = (scope?: 'upscale' | 'colorize') => {
    try {
        const suffix = scope ? `?scope=${scope}` : '';
        const cancelUrl = requestManager.getValidImgUrlFor(`/api/v1/ai/cancel${suffix}`);
        void fetch(cancelUrl, {
            method: 'POST',
            credentials: 'include',
            keepalive: true,
        }).catch(() => {});
    } catch {
        // ignore network errors on unload
    }
};

export const cancelAllAiUpscaleJobs = (notifyServer: boolean = true) => {
    const hadActiveWork = runningCount > 0 || pendingTasks.size > 0 || batchTimer !== null;
    if (batchTimer !== null) {
        window.clearTimeout(batchTimer);
        batchTimer = null;
    }
    pendingTasks.forEach((task) => {
        task.controller.abort();
        if (task.chapterId !== undefined && pageStatuses.get(`${task.chapterId}:${task.pageIndex}`) === 'processing') {
            pageStatuses.delete(`${task.chapterId}:${task.pageIndex}`);
        }
    });
    pendingTasks.clear();
    triggeredBatches.clear();
    notifyPageStatusChange();
    updateUpscaleProgress('idle');
    if (notifyServer && hadActiveWork) {
        cancelServerAiJobs('upscale');
    }
};

const handleGpuOverload = (elapsedMs?: number) => {
    cancelAllAiUpscaleJobs(true);
    ReaderService.updateSetting('aiUpscaleEnabled', false, true);
    const now = Date.now();
    if (now - lastOverloadNoticeAt > 5000) {
        lastOverloadNoticeAt = now;
        const secSuffix = elapsedMs ? ` (${(elapsedMs / 1000).toFixed(1)}s)` : '';
        Notifications.show(
            `PC/GPU bu model için yetersiz kaldı${secSuffix} — kasmayı önlemek için AI Upscale otomatik kapatıldı. Daha hafif bir model seçin.`,
            { variant: 'warning' },
        );
    }
};

export const getActiveUpscaleModelId = (): string | null => activeUpscaleModelId;

export const setActiveUpscaleModelId = (modelId: string | null, cancelRunning: boolean = true) => {
    if (activeUpscaleModelId === modelId) {
        return;
    }
    if (cancelRunning) {
        cancelAllAiUpscaleJobs(true);
    }
    if (activeUpscaleModelId !== null) {
        pageStatuses.clear();
        notifyPageStatusChange();
    }
    activeUpscaleModelId = modelId;
    modelIdListeners.forEach((fn) => fn());
};

export const useActiveUpscaleModelId = (): string | null => {
    const [modelId, setModelId] = useState<string | null>(() => activeUpscaleModelId);
    useEffect(() => {
        const sync = () => setModelId(activeUpscaleModelId);
        modelIdListeners.add(sync);
        sync();
        return () => {
            modelIdListeners.delete(sync);
        };
    }, []);
    return modelId;
};

subscribeAiPreferences(() => {
    forwardWindowSize = getAiUpscaleForwardBuffer();
    listenersByActivePage.forEach((fn) => fn());
    pumpQueue();
});

const notifyActivePageListeners = () => {
    listenersByActivePage.forEach((fn) => fn());
};

const isWithinUpscaleWindow = (pageIndex: number): boolean => {
    const diff = pageIndex - activeReaderPageIndex;
    return diff >= -MAX_BACKWARD_WINDOW && diff <= forwardWindowSize;
};

const pruneFarPendingTasks = () => {
    pendingTasks.forEach((task, url) => {
        if (!task.started && !isWithinUpscaleWindow(task.pageIndex)) {
            task.controller.abort();
            pendingTasks.delete(url);
        }
    });
};

const getTaskPriority = (pageIndex: number): number => {
    const diff = pageIndex - activeReaderPageIndex;
    if (diff === 0) {
        return 0;
    }
    if (diff > 0) {
        return diff;
    }
    return Math.abs(diff) + 20;
};

const putBlobCache = (url: string, blobUrl: string, chapterId: number | undefined) => {
    const existing = blobCache.get(url);
    if (existing) {
        blobCache.delete(url);
        if (existing.blobUrl !== blobUrl) {
            URL.revokeObjectURL(existing.blobUrl);
        }
    }
    blobCache.set(url, { blobUrl, chapterId });
    while (blobCache.size > MAX_CACHE_ENTRIES) {
        const oldestKey = blobCache.keys().next().value;
        if (!oldestKey) {
            break;
        }
        const oldestEntry = blobCache.get(oldestKey);
        blobCache.delete(oldestKey);
        if (oldestEntry) {
            URL.revokeObjectURL(oldestEntry.blobUrl);
        }
    }
};

export const evictAiUpscaleChapterCache = (chapterId: number) => {
    blobCache.forEach((entry, key) => {
        if (entry.chapterId === chapterId) {
            URL.revokeObjectURL(entry.blobUrl);
            blobCache.delete(key);
        }
    });
    const prefix = `${chapterId}:`;
    let statusChanged = false;
    pageStatuses.forEach((_, key) => {
        if (key.startsWith(prefix)) {
            pageStatuses.delete(key);
            statusChanged = true;
        }
    });
    if (statusChanged) {
        notifyPageStatusChange();
    }
    triggeredBatches.clear();
    try {
        const evictUrl = requestManager.getValidImgUrlFor(`/api/v1/ai/evict-chapter/${chapterId}`);
        void fetch(evictUrl, {
            method: 'POST',
            credentials: 'include',
            keepalive: true,
        }).catch(() => {});
    } catch {
        // ignore network errors
    }
};

export const clearAiUpscaleClientCache = () => {
    cancelAllAiUpscaleJobs(true);
    blobCache.forEach((entry) => {
        URL.revokeObjectURL(entry.blobUrl);
    });
    blobCache.clear();
    pageStatuses.clear();
    notifyPageStatusChange();
};

const decodeBlobImage = (blobUrl: string): Promise<void> =>
    new Promise((resolve) => {
        const img = new Image();
        img.src = blobUrl;
        if (typeof img.decode === 'function') {
            img.decode().then(resolve).catch(resolve);
        } else {
            img.onload = () => resolve();
            img.onerror = () => resolve();
        }
    });

export const triggerServerUpscaleBatch = async (
    pageUrls: string[],
    mode: ReaderAiUpscaleMode,
    signal?: AbortSignal,
    modelId?: string | null,
): Promise<void> => {
    const effectiveModelId = modelId ?? activeUpscaleModelId;
    const byChapter = new Map<string, number[]>();
    pageUrls.forEach((url) => {
        const match = PAGE_URL_REGEX.exec(url);
        if (!match) {
            return;
        }
        const [, chapterBase, idxRaw] = match;
        const idx = Number(idxRaw);
        if (!Number.isFinite(idx)) {
            return;
        }
        const list = byChapter.get(chapterBase) ?? [];
        if (!list.includes(idx)) {
            list.push(idx);
        }
        byChapter.set(chapterBase, list);
    });

    const requests: Promise<void>[] = [];
    byChapter.forEach((indices, chapterBase) => {
        const sorted = indices.toSorted((a, b) => a - b).slice(0, 10);
        if (sorted.length < 2) {
            return;
        }
        const batchKey = `${chapterBase}:${effectiveModelId ?? 'active'}:${mode}:${sorted.join(',')}`;
        if (triggeredBatches.has(batchKey)) {
            return;
        }
        triggeredBatches.add(batchKey);
        if (triggeredBatches.size > 120) {
            triggeredBatches.clear();
        }
        const modelPart = effectiveModelId ? `&model=${encodeURIComponent(effectiveModelId)}` : '';
        const batchUrl = `${chapterBase}/upscale-batch?pages=${sorted.join(',')}&mode=${encodeURIComponent(mode)}${modelPart}`;
        requests.push(
            fetch(batchUrl, {
                method: 'POST',
                credentials: 'include',
                signal,
            })
                .then(() => undefined)
                .catch(() => undefined),
        );
    });

    if (requests.length > 0) {
        await Promise.all(requests);
    }
};

const scheduleUpcomingBatchPrewarm = () => {
    if (batchTimer !== null) {
        return;
    }
    batchTimer = window.setTimeout(() => {
        batchTimer = null;
        const candidates: QueueTask[] = [];
        pendingTasks.forEach((task) => {
            if (!task.started && task.pageIndex > activeReaderPageIndex && isWithinUpscaleWindow(task.pageIndex)) {
                candidates.push(task);
            }
        });
        if (candidates.length < 2) {
            return;
        }
        candidates.sort((a, b) => getTaskPriority(a.pageIndex) - getTaskPriority(b.pageIndex));
        const [{ mode, modelId }] = candidates;
        const urls = candidates
            .filter((t) => t.mode === mode && t.modelId === modelId)
            .slice(0, 10)
            .map((t) => t.url);
        void triggerServerUpscaleBatch(urls, mode, undefined, modelId);
    }, 20);
};

const runTask = async (task: QueueTask) => {
    const activeTask = task;
    activeTask.started = true;
    runningCount += 1;
    if (activeBatchStartedAt === 0) {
        activeBatchStartedAt = performance.now();
    }
    setPageStatus(activeTask.chapterId, activeTask.pageIndex, 'processing');
    updateUpscaleProgress('processing');

    let succeeded = false;
    let timedOutLocally = false;
    const startedAt = performance.now();
    const watchdogTimer = window.setTimeout(() => {
        timedOutLocally = true;
        activeTask.controller.abort();
    }, CLIENT_PAGE_WATCHDOG_MS);

    try {
        const response = await fetch(activeTask.url, {
            credentials: 'include',
            signal: activeTask.controller.signal,
        });
        window.clearTimeout(watchdogTimer);

        if (response.status === 503 && response.headers.get('X-AI-Overload') === 'true') {
            const elapsedHeader = Number(response.headers.get('X-AI-Overload-Ms')) || performance.now() - startedAt;
            handleGpuOverload(elapsedHeader);
            return;
        }
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const upscaleStatus = response.headers.get('X-AI-Upscale');
        if (upscaleStatus === 'failed') {
            return;
        }
        const blob = await response.blob();
        if (activeTask.controller.signal.aborted) {
            return;
        }
        const blobUrl = URL.createObjectURL(blob);
        await decodeBlobImage(blobUrl);
        if (activeTask.controller.signal.aborted) {
            URL.revokeObjectURL(blobUrl);
            return;
        }
        putBlobCache(activeTask.url, blobUrl, activeTask.chapterId);
        succeeded = true;
        setPageStatus(activeTask.chapterId, activeTask.pageIndex, 'done');
        activeTask.listeners.forEach((cb) => cb(blobUrl));
        sessionCompletedCount += 1;
    } catch {
        window.clearTimeout(watchdogTimer);
        if (timedOutLocally) {
            handleGpuOverload(performance.now() - startedAt);
        }
    } finally {
        window.clearTimeout(watchdogTimer);
        if (!succeeded) {
            setPageStatus(activeTask.chapterId, activeTask.pageIndex, 'idle');
        }
        pendingTasks.delete(activeTask.url);
        runningCount -= 1;
        if (runningCount > 0 || pendingTasks.size > 0) {
            updateUpscaleProgress('processing');
            pumpQueue();
        } else if (sessionTotalCount > 0) {
            updateUpscaleProgress('done');
        } else {
            updateUpscaleProgress('idle');
        }
    }
};

function pumpQueue() {
    scheduleUpcomingBatchPrewarm();
    while (runningCount < MAX_CONCURRENT_2X) {
        let bestTask: QueueTask | null = null;
        let bestPriority = Number.POSITIVE_INFINITY;

        pendingTasks.forEach((task) => {
            if (task.started) {
                return;
            }
            if (!isWithinUpscaleWindow(task.pageIndex)) {
                return;
            }
            const prio = getTaskPriority(task.pageIndex);
            if (prio < bestPriority) {
                bestPriority = prio;
                bestTask = task;
            }
        });

        if (!bestTask) {
            return;
        }
        void runTask(bestTask);
    }
}

export const setActiveReaderPageIndexForUpscale = (pageIndex: number) => {
    if (activeReaderPageIndex === pageIndex) {
        return;
    }
    activeReaderPageIndex = pageIndex;
    pruneFarPendingTasks();
    notifyActivePageListeners();
    pumpQueue();
};

export const useReaderAiUpscale = (
    rawSrc: string,
    enabled: boolean,
    mode: ReaderAiUpscaleMode,
    pageIndex: number,
    isBaseLoaded: boolean,
    chapterId?: number,
): string | null => {
    const selectedModelId = useActiveUpscaleModelId();
    const effectiveMode = ReaderAiUpscaleMode.BALANCED;
    const targetUrl = enabled ? appendAiUpscaleParam(rawSrc, true, effectiveMode, selectedModelId) : '';

    const [upscaledBlobUrl, setUpscaledBlobUrl] = useState<string | null>(() => {
        if (!enabled || !targetUrl) {
            return null;
        }
        return blobCache.get(targetUrl)?.blobUrl ?? null;
    });

    useEffect(() => {
        if (!enabled || !targetUrl || !isBaseLoaded) {
            setUpscaledBlobUrl(null);
            return undefined;
        }

        const cached = blobCache.get(targetUrl)?.blobUrl;
        if (cached) {
            setUpscaledBlobUrl(cached);
            return undefined;
        }

        setUpscaledBlobUrl(null);

        const onComplete = (blobUrl: string | null) => {
            if (blobUrl) {
                setUpscaledBlobUrl(blobUrl);
            }
        };

        const ensureQueuedIfNear = () => {
            const hit = blobCache.get(targetUrl)?.blobUrl;
            if (hit) {
                setUpscaledBlobUrl(hit);
                return;
            }
            if (!isWithinUpscaleWindow(pageIndex)) {
                return;
            }
            let task = pendingTasks.get(targetUrl);
            if (!task) {
                task = {
                    url: targetUrl,
                    pageIndex,
                    chapterId,
                    mode: effectiveMode,
                    modelId: selectedModelId,
                    controller: new AbortController(),
                    listeners: new Set(),
                    started: false,
                };
                pendingTasks.set(targetUrl, task);
                sessionTotalCount = Math.max(sessionTotalCount + 1, sessionCompletedCount + pendingTasks.size);
                updateUpscaleProgress('processing');
            } else {
                task.pageIndex = pageIndex;
            }
            task.listeners.add(onComplete);
            pumpQueue();
        };

        ensureQueuedIfNear();
        listenersByActivePage.add(ensureQueuedIfNear);

        return () => {
            listenersByActivePage.delete(ensureQueuedIfNear);
            const task = pendingTasks.get(targetUrl);
            if (task) {
                task.listeners.delete(onComplete);
                if (task.listeners.size === 0 && !task.started) {
                    task.controller.abort();
                    pendingTasks.delete(targetUrl);
                }
            }
        };
    }, [enabled, targetUrl, mode, effectiveMode, selectedModelId, pageIndex, isBaseLoaded, chapterId]);

    return enabled ? upscaledBlobUrl : null;
};
