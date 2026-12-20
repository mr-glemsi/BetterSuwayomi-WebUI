/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useRef } from 'react';
import { requestManager } from '@/lib/requests/RequestManager.ts';

const PREFETCH_TRIGGER_RATIO = 0.8;
const PREFETCH_PAGE_COUNT = 3;

export const useReaderNextChapterPrefetch = (
    enabled: boolean,
    currentChapterId: number | undefined,
    nextChapterId: number | undefined,
    currentPageIndex: number,
    totalPages: number,
) => {
    const prefetchedChapterIdsRef = useRef<Set<number>>(new Set());

    useEffect(() => {
        if (!enabled || !currentChapterId || !nextChapterId || totalPages <= 0) {
            return undefined;
        }

        const progressRatio = (currentPageIndex + 1) / totalPages;
        if (progressRatio < PREFETCH_TRIGGER_RATIO) {
            return undefined;
        }

        if (prefetchedChapterIdsRef.current.has(nextChapterId)) {
            return undefined;
        }

        prefetchedChapterIdsRef.current.add(nextChapterId);
        const abortController = new AbortController();

        const run = async () => {
            try {
                const pagesReq = requestManager.getChapterPagesFetch(nextChapterId);
                const result = await pagesReq.response;
                if (abortController.signal.aborted) {
                    return;
                }

                const pageUrls = result.data?.fetchChapterPages?.pages ?? [];
                const slice = pageUrls.slice(0, PREFETCH_PAGE_COUNT);

                for (const pageUrl of slice) {
                    if (abortController.signal.aborted) {
                        return;
                    }
                    const fullUrl = requestManager.getValidImgUrlFor(pageUrl);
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
                        return;
                    }
                }
            } catch {
                // Silent best-effort prefetch: never interrupt active reading.
            }
        };

        void run();

        return () => {
            abortController.abort();
        };
    }, [enabled, currentChapterId, nextChapterId, currentPageIndex, totalPages]);
};
