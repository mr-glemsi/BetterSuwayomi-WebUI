/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { memo, useCallback, useEffect, useRef } from 'react';
import Box from '@mui/material/Box';
import { BasePager } from '@/features/reader/viewer/pager/components/BasePager.tsx';
import type { ReaderPagerProps } from '@/features/reader/Reader.types.ts';
import { createReaderPage } from '@/features/reader/viewer/pager/ReaderPager.utils.tsx';
import { getPageGap } from '@/features/reader/settings/ReaderSettings.utils.tsx';
import { useReaderSettingsStore } from '@/features/reader/stores/ReaderStore.ts';

const CURRENT_CHAPTER_KEEP_WINDOW = 30;
const ADJACENT_CHAPTER_EDGE_KEEP = 8;

interface MeasuredPageBox {
    width: number;
    height: number;
}

const BaseReaderVerticalPager = ({
    onLoad,
    onError,
    pageLoadStates,
    retryFailedPagesKeyPrefix,
    isPreloadMode,
    ...props
}: ReaderPagerProps) => {
    const {
        currentPageIndex,
        totalPages,
        readingMode,
        pageGap,
        pages,
        isCurrentChapter,
        isPreviousChapter,
        isNextChapter,
    } = props;
    const shouldVirtualizeVerticalPages = useReaderSettingsStore('shouldVirtualizeVerticalPages');
    const pageZoom = useReaderSettingsStore((state) => state.pageZoom.value);

    const measuredSizesRef = useRef<Map<number, MeasuredPageBox>>(new Map());
    const elementRefsRef = useRef<Map<number, HTMLElement>>(new Map());
    const prevPageZoomRef = useRef<number>(pageZoom);

    useEffect(() => {
        measuredSizesRef.current.clear();
        elementRefsRef.current.clear();
    }, [pages, readingMode]);

    // Synchronously rescale cached virtualized page boxes before rendering JSX so virtualized
    // placeholders above the viewport update in the exact same commit as live images (zero scroll jump).
    if (prevPageZoomRef.current !== pageZoom) {
        const prevZoom = prevPageZoomRef.current;
        prevPageZoomRef.current = pageZoom;
        if (prevZoom > 0 && pageZoom > 0) {
            const ratio = pageZoom / prevZoom;
            measuredSizesRef.current.forEach((box, key) => {
                measuredSizesRef.current.set(key, {
                    width: Math.max(20, Math.round(box.width * ratio)),
                    height: Math.max(20, Math.round(box.height * ratio)),
                });
            });
        }
    }

    useEffect(() => {
        const handleResize = () => {
            measuredSizesRef.current.clear();
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const captureSize = useCallback((pagesIndex: number, element: HTMLElement | null) => {
        if (!element) {
            elementRefsRef.current.delete(pagesIndex);
            return;
        }
        elementRefsRef.current.set(pagesIndex, element);
        const rect = element.getBoundingClientRect();
        if (rect.width > 20 && rect.height > 20) {
            measuredSizesRef.current.set(pagesIndex, {
                width: Math.round(rect.width),
                height: Math.round(rect.height),
            });
        }
    }, []);

    const handleWrappedLoad = useCallback(
        (pagesIndex: number, url: string, isPrimary?: boolean) => {
            const el = elementRefsRef.current.get(pagesIndex) ?? null;
            captureSize(pagesIndex, el);
            onLoad?.(pagesIndex, url, isPrimary);
        },
        [captureSize, onLoad],
    );

    const shouldUnloadPage = (pagesIndex: number, isLoaded: boolean): boolean => {
        if (!shouldVirtualizeVerticalPages || isPreloadMode || !isLoaded) {
            return false;
        }
        if (!measuredSizesRef.current.has(pagesIndex)) {
            return false;
        }
        if (isCurrentChapter) {
            return Math.abs(pagesIndex - currentPageIndex) > CURRENT_CHAPTER_KEEP_WINDOW;
        }
        if (isPreviousChapter) {
            return pagesIndex < pages.length - ADJACENT_CHAPTER_EDGE_KEEP;
        }
        if (isNextChapter) {
            return pagesIndex >= ADJACENT_CHAPTER_EDGE_KEEP;
        }
        return true;
    };

    return (
        <BasePager
            {...props}
            createPage={(page, pagesIndex, shouldLoad, _, setRef, ...baseProps) => {
                const isLoaded = pageLoadStates[page.primary.index]?.loaded ?? false;
                const marginTop = page.primary.index !== 0 ? getPageGap(pageGap, readingMode) : 0;

                const wrappedSetRef = (idx: number, element: HTMLElement | null) => {
                    captureSize(idx, element);
                    setRef(idx, element);
                };

                if (shouldUnloadPage(pagesIndex, isLoaded)) {
                    const locked = measuredSizesRef.current.get(pagesIndex)!;
                    return (
                        <Box
                            key={`${page.primary.url}-virtual`}
                            ref={(el: HTMLElement | null) => setRef(pagesIndex, el)}
                            sx={{
                                width: `${locked.width}px`,
                                height: `${locked.height}px`,
                                minHeight: `${locked.height}px`,
                                marginTop: `${marginTop}px`,
                                backgroundColor: 'background.paper',
                                flexShrink: 0,
                            }}
                        />
                    );
                }

                return createReaderPage(
                    page,
                    pagesIndex,
                    true,
                    isLoaded,
                    isPreloadMode,
                    handleWrappedLoad,
                    onError,
                    shouldLoad || isLoaded,
                    !isPreloadMode,
                    currentPageIndex,
                    totalPages,
                    ...baseProps,
                    pageLoadStates[page.primary.index]?.error ? retryFailedPagesKeyPrefix : undefined,
                    undefined,
                    undefined,
                    marginTop,
                    wrappedSetRef,
                );
            }}
            slots={{ boxProps: { sx: { margin: 'auto' } } }}
        />
    );
};

export const ReaderVerticalPager = memo(BaseReaderVerticalPager);
