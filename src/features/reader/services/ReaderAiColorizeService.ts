/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import type { ReaderAiColorizeStrength, ReaderAiUpscaleMode } from '@/features/reader/Reader.types.ts';
import { appendAiColorizeParam, appendAiUpscaleParam } from '@/features/reader/services/ReaderSourceZoom.ts';
import { getAiColorizeForwardBuffer, subscribeAiPreferences } from '@/features/reader/services/ReaderAiPreferences.ts';
import type { AiPageStatus } from '@/features/reader/services/ReaderAiUpscaleService.ts';
import { cancelServerAiJobs, useActiveUpscaleModelId } from '@/features/reader/services/ReaderAiUpscaleService.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';

const MAX_CACHE_ENTRIES = 200;
const MAX_CONCURRENT = 2;
const MAX_BACKWARD_WINDOW = 1;
const CLIENT_PAGE_WATCHDOG_MS = 18_000;

interface CachedColorizeEntry {
    blobUrl: string;
    chapterId: number | undefined;
}

export interface AiColorizeProgressState {
    visible: boolean;
    stage: 'idle' | 'loading_model' | 'processing' | 'done';
    completed: number;
    total: number;
    percent: number;
    elapsedMs: number;
}

interface ColorizeTask {
    url: string;
    pageIndex: number;
    chapterId: number | undefined;
    controller: AbortController;
    listeners: Set<(blobUrl: string | null) => void>;
    started: boolean;
}

const blobCache = new Map<string, CachedColorizeEntry>();
const pendingTasks = new Map<string, ColorizeTask>();
const listenersByActivePage = new Set<() => void>();
const modelIdListeners = new Set<() => void>();
const progressListeners = new Set<() => void>();
const pageStatusListeners = new Set<() => void>();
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

export const useAiColorizePageStatuses = (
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
let activeColorizeModelId: string = 'colorunet-manga-61m';
let runningCount = 0;
let forwardWindowSize = getAiColorizeForwardBuffer();
let lastOverloadNoticeAt = 0;

let progressState: AiColorizeProgressState = {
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

const emitProgress = (next: AiColorizeProgressState) => {
    progressState = next;
    progressListeners.forEach((fn) => fn());
};

const clearHideProgressTimer = () => {
    if (hideProgressTimer !== null) {
        window.clearTimeout(hideProgressTimer);
        hideProgressTimer = null;
    }
};

const updateColorizeProgress = (stage: AiColorizeProgressState['stage']) => {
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
        stage,
        completed,
        total,
        percent,
        elapsedMs,
    });
};

export const useAiColorizeProgress = (): AiColorizeProgressState => {
    const [state, setState] = useState<AiColorizeProgressState>(() => progressState);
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

const notifyActivePageListeners = () => {
    listenersByActivePage.forEach((fn) => fn());
};

const isWithinColorizeWindow = (pageIndex: number): boolean => {
    const diff = pageIndex - activeReaderPageIndex;
    return diff >= -MAX_BACKWARD_WINDOW && diff <= forwardWindowSize;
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

const pruneFarPendingTasks = () => {
    pendingTasks.forEach((task, url) => {
        if (!task.started && !isWithinColorizeWindow(task.pageIndex)) {
            task.controller.abort();
            pendingTasks.delete(url);
        }
    });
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

export const cancelAllAiColorizeJobs = (notifyServer: boolean = true) => {
    const hadActiveWork = runningCount > 0 || pendingTasks.size > 0;
    pendingTasks.forEach((task) => {
        task.controller.abort();
        if (task.chapterId !== undefined && pageStatuses.get(`${task.chapterId}:${task.pageIndex}`) === 'processing') {
            pageStatuses.delete(`${task.chapterId}:${task.pageIndex}`);
        }
    });
    pendingTasks.clear();
    notifyPageStatusChange();
    updateColorizeProgress('idle');
    if (notifyServer && hadActiveWork) {
        cancelServerAiJobs('colorize');
    }
};

const handleColorizeOverload = (elapsedMs?: number) => {
    cancelAllAiColorizeJobs(true);
    ReaderService.updateSetting('aiColorizeEnabled', false, true);
    const now = Date.now();
    if (now - lastOverloadNoticeAt > 5000) {
        lastOverloadNoticeAt = now;
        const secSuffix = elapsedMs ? ` (${(elapsedMs / 1000).toFixed(1)}s)` : '';
        Notifications.show(
            `PC/GPU renklendirme modeli için yetersiz kaldı${secSuffix} — kasmayı önlemek için AI Renklendirme otomatik kapatıldı. Daha hafif bir model seçin.`,
            { variant: 'warning' },
        );
    }
};

export const getActiveColorizeModelId = (): string => activeColorizeModelId;

export const setActiveColorizeModelId = (modelId: string, cancelRunning: boolean = true) => {
    if (!modelId || activeColorizeModelId === modelId) {
        return;
    }
    if (cancelRunning) {
        cancelAllAiColorizeJobs(true);
        pageStatuses.clear();
        notifyPageStatusChange();
    }
    activeColorizeModelId = modelId;
    modelIdListeners.forEach((fn) => fn());
};

const useActiveColorizeModelId = (): string => {
    const [modelId, setModelId] = useState<string>(() => activeColorizeModelId);
    useEffect(() => {
        const sync = () => setModelId(activeColorizeModelId);
        modelIdListeners.add(sync);
        sync();
        return () => {
            modelIdListeners.delete(sync);
        };
    }, []);
    return modelId;
};

const pickNextTask = (): ColorizeTask | null => {
    let best: ColorizeTask | null = null;
    let bestPriority = Number.POSITIVE_INFINITY;
    pendingTasks.forEach((task) => {
        if (task.started) {
            return;
        }
        const priority = getTaskPriority(task.pageIndex);
        if (priority < bestPriority) {
            bestPriority = priority;
            best = task;
        }
    });
    return best;
};

const runTask = async (task: ColorizeTask) => {
    runningCount += 1;
    if (activeBatchStartedAt === 0) {
        activeBatchStartedAt = performance.now();
    }
    setPageStatus(task.chapterId, task.pageIndex, 'processing');
    updateColorizeProgress('processing');

    let resultBlobUrl: string | null = null;
    let timedOutByWatchdog = false;
    let serverOverloadMs: number | null = null;
    const watchdogTimer = window.setTimeout(() => {
        timedOutByWatchdog = true;
        task.controller.abort();
    }, CLIENT_PAGE_WATCHDOG_MS);

    try {
        const response = await fetch(task.url, {
            signal: task.controller.signal,
            credentials: 'include',
        });
        if (response.status === 503 && response.headers.get('X-AI-Overload') === 'true') {
            serverOverloadMs = Number(response.headers.get('X-AI-Overload-Ms')) || CLIENT_PAGE_WATCHDOG_MS;
        } else if (response.ok) {
            const blob = await response.blob();
            if (blob.size > 0 && !task.controller.signal.aborted) {
                const objectUrl = URL.createObjectURL(blob);
                await decodeBlobImage(objectUrl);
                if (!task.controller.signal.aborted) {
                    putBlobCache(task.url, objectUrl, task.chapterId);
                    resultBlobUrl = objectUrl;
                } else {
                    URL.revokeObjectURL(objectUrl);
                }
            }
        }
    } catch {
        // aborted or network error
    } finally {
        window.clearTimeout(watchdogTimer);
        runningCount = Math.max(0, runningCount - 1);
        pendingTasks.delete(task.url);
    }

    if (serverOverloadMs !== null || timedOutByWatchdog) {
        handleColorizeOverload(serverOverloadMs ?? CLIENT_PAGE_WATCHDOG_MS);
        return;
    }

    if (resultBlobUrl) {
        sessionCompletedCount += 1;
        setPageStatus(task.chapterId, task.pageIndex, 'done');
        task.listeners.forEach((fn) => fn(resultBlobUrl));
    } else {
        setPageStatus(task.chapterId, task.pageIndex, 'idle');
    }
    if (runningCount === 0 && pendingTasks.size === 0) {
        if (sessionCompletedCount > 0) {
            updateColorizeProgress('done');
        } else {
            updateColorizeProgress('idle');
        }
    } else {
        updateColorizeProgress('processing');
    }
    pumpQueue();
};

function pumpQueue() {
    pruneFarPendingTasks();
    while (runningCount < MAX_CONCURRENT) {
        const next = pickNextTask();
        if (!next) {
            break;
        }
        next.started = true;
        void runTask(next);
    }
}

subscribeAiPreferences(() => {
    forwardWindowSize = getAiColorizeForwardBuffer();
    notifyActivePageListeners();
    pumpQueue();
});

export const setActiveReaderPageIndexForColorize = (pageIndex: number) => {
    if (pageIndex === activeReaderPageIndex) {
        return;
    }
    activeReaderPageIndex = pageIndex;
    pruneFarPendingTasks();
    notifyActivePageListeners();
    pumpQueue();
};

export const evictAiColorizeChapterCache = (chapterId: number) => {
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

export const clearAiColorizeClientCache = () => {
    cancelAllAiColorizeJobs(true);
    blobCache.forEach((entry) => {
        URL.revokeObjectURL(entry.blobUrl);
    });
    blobCache.clear();
    pageStatuses.clear();
    notifyPageStatusChange();
};

export const useReaderAiColorize = (
    rawSrc: string,
    enabled: boolean,
    strength: ReaderAiColorizeStrength,
    pageIndex: number,
    isBaseLoaded: boolean,
    chapterId?: number,
    upscaleEnabled: boolean = false,
    upscaleMode?: ReaderAiUpscaleMode,
): string | null => {
    const selectedColorizeModelId = useActiveColorizeModelId();
    const selectedUpscaleModelId = useActiveUpscaleModelId();

    const baseWithUpscale =
        upscaleEnabled && upscaleMode
            ? appendAiUpscaleParam(rawSrc, true, upscaleMode, selectedUpscaleModelId)
            : rawSrc;
    const targetUrl = enabled ? appendAiColorizeParam(baseWithUpscale, true, strength, selectedColorizeModelId) : null;

    const [colorizedBlobUrl, setColorizedBlobUrl] = useState<string | null>(() => {
        if (!enabled || !targetUrl) {
            return null;
        }
        return blobCache.get(targetUrl)?.blobUrl ?? null;
    });

    useEffect(() => {
        if (!enabled || !targetUrl || !isBaseLoaded) {
            setColorizedBlobUrl(null);
            return undefined;
        }

        const cached = blobCache.get(targetUrl)?.blobUrl;
        if (cached) {
            setColorizedBlobUrl(cached);
            return undefined;
        }

        setColorizedBlobUrl(null);

        const onComplete = (blobUrl: string | null) => {
            if (blobUrl) {
                setColorizedBlobUrl(blobUrl);
            }
        };

        const ensureQueuedIfNear = () => {
            const hit = blobCache.get(targetUrl)?.blobUrl;
            if (hit) {
                setColorizedBlobUrl(hit);
                return;
            }
            if (!isWithinColorizeWindow(pageIndex)) {
                return;
            }
            let task = pendingTasks.get(targetUrl);
            if (!task) {
                task = {
                    url: targetUrl,
                    pageIndex,
                    chapterId,
                    controller: new AbortController(),
                    listeners: new Set(),
                    started: false,
                };
                pendingTasks.set(targetUrl, task);
                sessionTotalCount = Math.max(sessionTotalCount + 1, sessionCompletedCount + pendingTasks.size);
                updateColorizeProgress('processing');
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
    }, [enabled, targetUrl, pageIndex, isBaseLoaded, chapterId]);

    return enabled ? colorizedBlobUrl : null;
};
