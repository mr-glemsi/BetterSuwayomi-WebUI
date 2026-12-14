/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { MutableRefObject, RefObject } from 'react';
import { useLayoutEffect, useRef } from 'react';
import type { Direction } from '@mui/material/styles';
import type { ReaderStatePages, ReadingDirection } from '@/features/reader/Reader.types.ts';
import { ReaderResumeMode } from '@/features/reader/Reader.types.ts';
import { getIndexOfPage, getPage } from '@/features/reader/overlay/progress-bar/ReaderProgressBar.utils.tsx';
import { getScrollIntoViewInlineOption } from '@/features/reader/viewer/pager/ReaderPager.utils.tsx';
import type { ReaderControls } from '@/features/reader/services/ReaderControls.ts';
import { getReaderPagesStore } from '@/features/reader/stores/ReaderStore.ts';
import type { TChapterReader } from '@/features/chapter/Chapter.types.ts';
import { coerceIn } from '@/lib/HelperFunctions.ts';

export const useReaderHandlePageSelection = (
    pageToScrollToIndex: ReaderStatePages['pageToScrollToIndex'],
    pages: ReaderStatePages['pages'],
    totalPages: number,
    updateCurrentPageIndex: ReturnType<typeof ReaderControls.useUpdateCurrentPageIndex>,
    isContinuousReadingModeActive: boolean,
    isContinuousVerticalReadingModeActive: boolean,
    imageRefs: MutableRefObject<(HTMLElement | null)[]>,
    scrollElementRef: RefObject<HTMLDivElement | null>,
    themeDirection: Direction,
    readingDirection: ReadingDirection,
    resumeMode: ReaderResumeMode,
    initialChapter: TChapterReader | null | undefined,
    currentChapter: TChapterReader | null | undefined,
) => {
    const restoredChapterIdRef = useRef<number | undefined>(undefined);
    const hasRestoredOffsetRef = useRef(false);

    if (initialChapter?.id !== restoredChapterIdRef.current) {
        restoredChapterIdRef.current = initialChapter?.id;
        hasRestoredOffsetRef.current = false;
    }

    useLayoutEffect(() => {
        if (pageToScrollToIndex == null) {
            return () => {};
        }

        const pageToScrollTo = getPage(pageToScrollToIndex, pages);
        const imageRef = isContinuousReadingModeActive ? imageRefs.current[pageToScrollTo.pagesIndex] : null;

        if (isContinuousReadingModeActive) {
            imageRef?.scrollIntoView({
                block: 'start',
                inline: getScrollIntoViewInlineOption(themeDirection, readingDirection),
            });
        }

        const savedOffset = initialChapter?.lastPageOffset ?? 0;
        const expectedInitialPage = initialChapter
            ? coerceIn(initialChapter.lastPageRead, 0, Math.max(0, totalPages - 1))
            : -1;
        const shouldRestoreOffset =
            !hasRestoredOffsetRef.current &&
            isContinuousVerticalReadingModeActive &&
            resumeMode === ReaderResumeMode.LAST_READ &&
            !!initialChapter &&
            currentChapter?.id === initialChapter.id &&
            pageToScrollToIndex === expectedInitialPage &&
            savedOffset > 0.01 &&
            !!imageRef &&
            !!scrollElementRef.current;

        const newPageIndex = getIndexOfPage(pageToScrollTo);
        const isLastPage = newPageIndex === totalPages - 1;

        getReaderPagesStore().setPageToScrollToIndex(null);
        updateCurrentPageIndex(newPageIndex, !isLastPage, isLastPage, shouldRestoreOffset ? savedOffset : undefined);

        if (!shouldRestoreOffset || !imageRef || !scrollElementRef.current) {
            return () => {};
        }

        const scrollEl = scrollElementRef.current;
        const targetImg = imageRef.tagName === 'IMG' ? (imageRef as HTMLImageElement) : imageRef.querySelector('img');
        const cleanups: (() => void)[] = [];
        let cleanedUp = false;

        const cleanup = () => {
            if (cleanedUp) {
                return;
            }
            cleanedUp = true;
            cleanups.forEach((fn) => fn());
        };

        const isImageReady = () => {
            if (targetImg) {
                return targetImg.complete && targetImg.naturalHeight > 0;
            }
            return imageRef.getBoundingClientRect().height > 100;
        };

        const applyScrollOffset = () => {
            const rect = imageRef.getBoundingClientRect();
            const scrollRect = scrollEl.getBoundingClientRect();
            if (rect.height <= 0) {
                return;
            }
            const topInScroll = scrollEl.scrollTop + (rect.top - scrollRect.top);
            const targetTop = topInScroll + Math.round(rect.height * savedOffset);
            scrollEl.scrollTo({ top: targetTop });
        };

        if (isImageReady()) {
            hasRestoredOffsetRef.current = true;
            applyScrollOffset();
            return () => {};
        }

        const abortOnUserInput = () => {
            hasRestoredOffsetRef.current = true;
            cleanup();
        };

        const tryApplyOffset = () => {
            if (cleanedUp || !isImageReady()) {
                return;
            }
            hasRestoredOffsetRef.current = true;
            applyScrollOffset();
            cleanup();
        };

        scrollEl.addEventListener('wheel', abortOnUserInput, { passive: true });
        scrollEl.addEventListener('touchstart', abortOnUserInput, { passive: true });
        scrollEl.addEventListener('pointerdown', abortOnUserInput, { passive: true });
        window.addEventListener('keydown', abortOnUserInput);
        targetImg?.addEventListener('load', tryApplyOffset);

        const resizeObserver = new ResizeObserver(tryApplyOffset);
        resizeObserver.observe(imageRef);

        const timeoutId = window.setTimeout(() => {
            if (!cleanedUp) {
                hasRestoredOffsetRef.current = true;
                applyScrollOffset();
                cleanup();
            }
        }, 4000);

        cleanups.push(
            () => scrollEl.removeEventListener('wheel', abortOnUserInput),
            () => scrollEl.removeEventListener('touchstart', abortOnUserInput),
            () => scrollEl.removeEventListener('pointerdown', abortOnUserInput),
            () => window.removeEventListener('keydown', abortOnUserInput),
            () => targetImg?.removeEventListener('load', tryApplyOffset),
            () => resizeObserver.disconnect(),
            () => window.clearTimeout(timeoutId),
        );

        return cleanup;
    }, [pageToScrollToIndex]);
};
