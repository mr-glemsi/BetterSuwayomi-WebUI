/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useRef } from 'react';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { ReaderAiUpscaleMode } from '@/features/reader/Reader.types.ts';
import { appendAiUpscaleParam } from '@/features/reader/services/ReaderSourceZoom.ts';
import {
    getActiveUpscaleModelId,
    triggerServerUpscaleBatch,
} from '@/features/reader/services/ReaderAiUpscaleService.ts';

const PREFETCH_TRIGGER_RATIO = 0.6;
const PREFETCH_PAGE_COUNT = 6;

export const useReaderNextChapterPrefetch = (
    enabled: boolean,
    currentChapterId: number | undefined,
    nextChapterId: number | undefined,
    currentPageIndex: number,
    totalPages: number,
    aiUpscaleEnabled: boolean = false,
    aiUpscaleMode?: ReaderAiUpscaleMode,
) => {
    const prefetchedChapterIdsRef = useRef<Set<number>>(new Set());
    const activeAbortRef = useRef<AbortController | null>(null);

    useEffect(
        () => () => {
            activeAbortRef.current?.abort();
            activeAbortRef.current = null;
        },
        [currentChapterId, nextChapterId],
    );

    useEffect(() => {
        if (!enabled || !currentChapterId || !nextChapterId || totalPages <= 0) {
            return;
        }

        const progressRatio = (currentPageIndex + 1) / totalPages;
        if (progressRatio < PREFETCH_TRIGGER_RATIO) {
            return;
        }

        if (prefetchedChapterIdsRef.current.has(nextChapterId)) {
            return;
        }

        prefetchedChapterIdsRef.current.add(nextChapterId);
        activeAbortRef.current?.abort();
        const abortController = new AbortController();
        activeAbortRef.current = abortController;

        const run = async () => {
            try {
                const pagesReq = requestManager.getChapterPagesFetch(nextChapterId);
                const result = await pagesReq.response;
                if (abortController.signal.aborted) {
                    prefetchedChapterIdsRef.current.delete(nextChapterId);
                    return;
                }

                const pageUrls = result.data?.fetchChapterPages?.pages ?? [];
                const slice = pageUrls.slice(0, PREFETCH_PAGE_COUNT);
                const resolvedBaseUrls = slice.map((u) => requestManager.getValidImgUrlFor(u));

                const activeModelId = getActiveUpscaleModelId();
                if (aiUpscaleEnabled && aiUpscaleMode && resolvedBaseUrls.length >= 2) {
                    // Single server-side Vulkan folder batch for all 6 next-chapter pages (~2.5x faster).
                    await triggerServerUpscaleBatch(
                        resolvedBaseUrls,
                        aiUpscaleMode,
                        abortController.signal,
                        activeModelId,
                    );
                }

                for (const baseUrl of resolvedBaseUrls) {
                    if (abortController.signal.aborted) {
                        prefetchedChapterIdsRef.current.delete(nextChapterId);
                        return;
                    }
                    const fullUrl =
                        aiUpscaleEnabled && aiUpscaleMode
                            ? appendAiUpscaleParam(baseUrl, true, aiUpscaleMode, activeModelId)
                            : baseUrl;
                    try {
                        // oxlint-disable-next-line no-await-in-loop
                        const resp = await fetch(fullUrl, {
                            credentials: 'include',
                            signal: abortController.signal,
                        });
                        if (!resp.ok) {
                            return;
                        }
                        // Consume body so the browser HTTP cache stores the full image response.
                        // oxlint-disable-next-line no-await-in-loop
                        await resp.arrayBuffer();
                    } catch {
                        // Silently abort prefetch on rate limit, Cloudflare, or cancellation.
                        if (abortController.signal.aborted) {
                            prefetchedChapterIdsRef.current.delete(nextChapterId);
                        }
                        return;
                    }
                }
            } catch {
                // Silent best-effort prefetch: never interrupt active reading.
            }
        };

        void run();
    }, [enabled, currentChapterId, nextChapterId, currentPageIndex, totalPages, aiUpscaleEnabled, aiUpscaleMode]);
};
