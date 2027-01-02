/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ForwardedRef } from 'react';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import { useLocation } from 'react-router-dom';
import { useMergedRef } from '@mantine/hooks';
import type { RouteStateReader } from '@/features/reader/Reader.types.ts';
import { PageInViewportType, ReaderResumeMode, ReadingDirection, ReadingMode } from '@/features/reader/Reader.types.ts';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { ReaderControls } from '@/features/reader/services/ReaderControls.ts';
import {
    getPageGap,
    isContinuousReadingMode,
    isContinuousVerticalReadingMode,
    shouldApplyReaderWidth,
} from '@/features/reader/settings/ReaderSettings.utils.tsx';
import { useMouseDragScroll } from '@/base/hooks/useMouseDragScroll.tsx';
import { applyCSS, applyStyles } from '@/base/utils/ApplyStyles.ts';
import { withPropsFrom } from '@/base/hoc/withPropsFrom.tsx';
import { useReaderAutoScroll } from '@/features/reader/auto-scroll/hooks/useReaderAutoScroll.ts';
import { useReaderHideOverlayOnUserScroll } from '@/features/reader/overlay/hooks/useReaderHideOverlayOnUserScroll.ts';
import { useReaderHorizontalModeRevampScrolling } from '@/features/reader/viewer/hooks/useReaderHorizontalModeRevampScrolling.ts';
import { useReaderHideCursorOnInactivity } from '@/features/reader/viewer/hooks/useReaderHideCursorOnInactivity.ts';
import { useReaderScrollToStartOnPageChange } from '@/features/reader/viewer/hooks/useReaderScrollToStartOnPageChange.ts';
import { useReaderHandlePageSelection } from '@/features/reader/viewer/hooks/useReaderHandlePageSelection.ts';
import { useReaderNextChapterPrefetch } from '@/features/reader/viewer/hooks/useReaderNextChapterPrefetch.ts';
import { isReaderZoomTransitionActive, useReaderPageZoom } from '@/features/reader/viewer/hooks/useReaderPageZoom.ts';
import {
    cancelAllAiUpscaleJobs,
    evictAiUpscaleChapterCache,
    setActiveReaderPageIndexForUpscale,
} from '@/features/reader/services/ReaderAiUpscaleService.ts';
import {
    cancelAllAiColorizeJobs,
    evictAiColorizeChapterCache,
    setActiveReaderPageIndexForColorize,
} from '@/features/reader/services/ReaderAiColorizeService.ts';
import { cancelAllClientOcrJobs, setActiveReaderPageIndexForOcr } from '@/features/reader/services/ReaderOcrService.ts';
import { ReaderAiProgressToasts } from '@/features/reader/viewer/components/ReaderAiProgressToasts.tsx';
import { ReaderChapterViewer } from '@/features/reader/viewer/ReaderChapterViewer.tsx';
import {
    getPreviousNextChapterVisibility,
    getReaderChapterViewerCurrentPageIndex,
    getReaderChapterViewResumeMode,
} from '@/features/reader/Reader.utils.ts';
import { coerceIn, noOp } from '@/lib/HelperFunctions.ts';
import { useNavBarContext } from '@/features/navigation-bar/NavbarContext.tsx';
import type { NavbarContextType } from '@/features/navigation-bar/NavigationBar.types.ts';
import { useReaderPreserveScrollPosition } from '@/features/reader/viewer/hooks/useReaderPreserveScrollPosition.ts';

import type { ChapterIdInfo } from '@/features/chapter/Chapter.types.ts';
import {
    getReaderAutoScrollStore,
    getReaderStore,
    useReaderChaptersStore,
    useReaderOverlayStore,
    useReaderPagesStore,
    useReaderSettingsStore,
} from '@/features/reader/stores/ReaderStore.ts';
import { STABLE_EMPTY_OBJECT } from '@/base/Base.constants.ts';
import { getPage } from '@/features/reader/overlay/progress-bar/ReaderProgressBar.utils.tsx';

const READING_MODE_TO_IN_VIEWPORT_TYPE: Record<ReadingMode, PageInViewportType> = {
    [ReadingMode.SINGLE_PAGE]: PageInViewportType.X,
    [ReadingMode.DOUBLE_PAGE]: PageInViewportType.X,
    [ReadingMode.CONTINUOUS_VERTICAL]: PageInViewportType.Y,
    [ReadingMode.CONTINUOUS_HORIZONTAL]: PageInViewportType.X,
    [ReadingMode.WEBTOON]: PageInViewportType.Y,
};

const BaseReaderViewer = ({
    readerNavBarWidth,
    updateCurrentPageIndex,
    ref,
}: Pick<NavbarContextType, 'readerNavBarWidth'> & {
    updateCurrentPageIndex: ReturnType<typeof ReaderControls.useUpdateCurrentPageIndex>;
    ref?: ForwardedRef<HTMLDivElement | null>;
}) => {
    const { direction: themeDirection } = useTheme();
    const isOverlayVisible = useReaderOverlayStore('isVisible');
    const { currentPageIndex, pageToScrollToIndex, pages, totalPages, transitionPageMode, retryFailedPagesKeyPrefix } =
        useReaderPagesStore(
            'currentPageIndex',
            'pageToScrollToIndex',
            'pages',
            'totalPages',
            'transitionPageMode',
            'retryFailedPagesKeyPrefix',
        );
    const {
        initialChapter,
        currentChapter,
        nextChapter: upcomingChapter,
        chapters,
        visibleChapters,
        isCurrentChapterReady,
    } = useReaderChaptersStore(
        'initialChapter',
        'currentChapter',
        'nextChapter',
        'chapters',
        'visibleChapters',
        'isCurrentChapterReady',
    );
    const {
        readingMode,
        readingDirection,
        readerWidth,
        pageScaleMode,
        shouldOffsetDoubleSpreads,
        imagePreLoadAmount,
        pageGap,
        customFilter,
        shouldStretchPage,
        isStaticNav,
        shouldShowTransitionPage,
        shouldPrefetchNextChapter,
        aiUpscaleEnabled,
        aiUpscaleMode,
    } = useReaderSettingsStore((state) => ({
        readingMode: state.readingMode.value,
        readingDirection: state.readingDirection.value,
        readerWidth: state.readerWidth.value,
        pageScaleMode: state.pageScaleMode.value,
        shouldOffsetDoubleSpreads: state.shouldOffsetDoubleSpreads.value,
        imagePreLoadAmount: state.imagePreLoadAmount,
        pageGap: state.pageGap.value,
        customFilter: state.customFilter,
        shouldStretchPage: state.shouldStretchPage.value,
        isStaticNav: state.isStaticNav,
        shouldShowTransitionPage: state.shouldShowTransitionPage,
        shouldPrefetchNextChapter: state.shouldPrefetchNextChapter,
        aiUpscaleEnabled: state.aiUpscaleEnabled.value,
        aiUpscaleMode: state.aiUpscaleMode.value,
    }));
    const safeAreaInset = useReaderSettingsStore('safeAreaInset');
    const { resumeMode = ReaderResumeMode.START } = useLocation<RouteStateReader>().state ?? STABLE_EMPTY_OBJECT;

    const scrollElementRef = useRef<HTMLDivElement | null>(null);
    const zoomStageRef = useRef<HTMLDivElement | null>(null);
    const mergedRef = useMergedRef(ref, scrollElementRef);

    const isContinuousVerticalReadingModeActive = isContinuousVerticalReadingMode(readingMode);
    const isContinuousReadingModeActive = isContinuousReadingMode(readingMode);
    const isDragging = useMouseDragScroll(scrollElementRef);

    useEffect(() => getReaderAutoScrollStore().setScrollRef(scrollElementRef.current), []);

    const scrollbarXSize = MediaQuery.useGetScrollbarSize('X', scrollElementRef.current);
    const scrollbarYSize = MediaQuery.useGetScrollbarSize('Y', scrollElementRef.current);
    useLayoutEffect(() => {
        const { scrollbar } = getReaderStore();
        scrollbar.setXSize(scrollbarXSize);
        scrollbar.setYSize(scrollbarYSize);
    }, [scrollbarXSize, scrollbarYSize]);

    const imageRefs = useRef<(HTMLElement | null)[]>(pages.map(() => null));
    const [{ minChapterViewerWidth, minChapterViewerHeight, minChapterViewerSourceChapterId }, setChapterViewerSize] =
        useState({
            minChapterViewerWidth: 0,
            minChapterViewerHeight: 0,
            minChapterViewerSourceChapterId: -1,
        });

    const [, setTriggerReRender] = useState({});

    const inViewportType = READING_MODE_TO_IN_VIEWPORT_TYPE[readingMode];
    const isLtrReadingDirection = readingDirection === ReadingDirection.LTR;
    const initialChapterIndex = useMemo(
        () => chapters.findIndex((chapter) => chapter.id === initialChapter?.id),
        [chapters, initialChapter?.id],
    );
    const chaptersToRender = useMemo(
        () =>
            chapters.slice(
                Math.max(0, initialChapterIndex - visibleChapters.trailing),
                Math.min(chapters.length, initialChapterIndex + visibleChapters.leading + 1),
            ),
        [chapters, initialChapterIndex, visibleChapters.trailing, visibleChapters.leading],
    );
    const currentChapterIndex = useMemo(
        () => chaptersToRender.findIndex((chapter) => chapter.id === currentChapter?.id),
        [currentChapter, chaptersToRender],
    );

    const onChapterViewerSizeChange = useCallback(
        (width: number, height: number, chapterId: ChapterIdInfo['id']) => {
            if (!isContinuousReadingModeActive) {
                return;
            }

            const isSameChapterId = chapterId === minChapterViewerSourceChapterId;

            if (isContinuousVerticalReadingModeActive) {
                if (!isSameChapterId && minChapterViewerWidth >= width) {
                    return;
                }

                setChapterViewerSize({
                    minChapterViewerWidth: width,
                    minChapterViewerHeight: 0,
                    minChapterViewerSourceChapterId: chapterId,
                });
                return;
            }

            if (isSameChapterId || minChapterViewerHeight < height) {
                setChapterViewerSize({
                    minChapterViewerWidth: 0,
                    minChapterViewerHeight: height,
                    minChapterViewerSourceChapterId: chapterId,
                });
            }
        },
        [
            isContinuousReadingModeActive,
            isContinuousVerticalReadingModeActive,
            minChapterViewerWidth,
            minChapterViewerHeight,
            minChapterViewerSourceChapterId,
        ],
    );

    useReaderHandlePageSelection(
        pageToScrollToIndex,
        pages,
        totalPages,
        updateCurrentPageIndex,
        isContinuousReadingModeActive,
        isContinuousVerticalReadingModeActive,
        imageRefs,
        scrollElementRef,
        themeDirection,
        readingDirection,
        resumeMode,
        initialChapter,
        currentChapter,
    );
    useReaderScrollToStartOnPageChange(
        currentPageIndex,
        isContinuousReadingModeActive,
        themeDirection,
        readingDirection,
        scrollElementRef,
    );
    useReaderHideCursorOnInactivity(scrollElementRef);
    useReaderHorizontalModeRevampScrolling(readingMode, readingDirection, scrollElementRef);
    useReaderHideOverlayOnUserScroll(isOverlayVisible, scrollElementRef);
    useReaderAutoScroll(isOverlayVisible, isStaticNav);
    useReaderNextChapterPrefetch(
        shouldPrefetchNextChapter,
        currentChapter?.id,
        upcomingChapter?.id,
        currentPageIndex,
        totalPages,
        aiUpscaleEnabled,
        aiUpscaleMode,
    );
    const previousAiChapterIdRef = useRef<number | undefined>(undefined);
    useEffect(() => {
        const nextId = currentChapter?.id;
        const prevId = previousAiChapterIdRef.current;
        if (prevId !== undefined && nextId !== undefined && prevId !== nextId) {
            evictAiUpscaleChapterCache(prevId);
            evictAiColorizeChapterCache(prevId);
        }
        previousAiChapterIdRef.current = nextId;
    }, [currentChapter?.id]);

    useEffect(() => {
        setActiveReaderPageIndexForUpscale(currentPageIndex);
        setActiveReaderPageIndexForColorize(currentPageIndex);
        setActiveReaderPageIndexForOcr(currentPageIndex);
    }, [currentPageIndex]);

    useEffect(() => {
        const handleLeave = () => {
            cancelAllAiUpscaleJobs(true);
            cancelAllAiColorizeJobs();
            cancelAllClientOcrJobs();
        };
        window.addEventListener('pagehide', handleLeave);
        return () => {
            window.removeEventListener('pagehide', handleLeave);
            handleLeave();
        };
    }, []);

    const scrollRafRef = useRef<number | null>(null);
    const scrollParamsRef = useRef({
        lastPageIndex: totalPages - 1,
        updateCurrentPageIndex,
        inViewportType,
        readingDirection,
    });
    scrollParamsRef.current = {
        lastPageIndex: totalPages - 1,
        updateCurrentPageIndex,
        inViewportType,
        readingDirection,
    };
    useEffect(
        () => () => {
            if (scrollRafRef.current !== null) {
                window.cancelAnimationFrame(scrollRafRef.current);
                scrollRafRef.current = null;
            }
        },
        [],
    );
    const handleReaderScroll = useCallback(() => {
        if (isReaderZoomTransitionActive()) {
            return;
        }
        if (scrollRafRef.current !== null) {
            return;
        }
        scrollRafRef.current = window.requestAnimationFrame(() => {
            scrollRafRef.current = null;
            if (isReaderZoomTransitionActive()) {
                return;
            }
            const {
                lastPageIndex,
                updateCurrentPageIndex: updateFn,
                inViewportType: viewportType,
                readingDirection: dir,
            } = scrollParamsRef.current;
            ReaderControls.updateCurrentPageOnScroll(imageRefs, lastPageIndex, updateFn, viewportType, dir);
        });
    }, []);

    const { hudZoom, isHudVisible } = useReaderPageZoom(scrollElementRef, zoomStageRef);
    useReaderPreserveScrollPosition(
        scrollElementRef,
        currentChapter?.id,
        currentChapterIndex,
        currentPageIndex,
        chaptersToRender,
        visibleChapters,
        readingMode,
        readingDirection,
        pageScaleMode,
        shouldStretchPage,
        readerWidth,
    );

    useLayoutEffect(() => {
        setChapterViewerSize({
            minChapterViewerWidth: 0,
            minChapterViewerHeight: 0,
            minChapterViewerSourceChapterId: -1,
        });
        setTriggerReRender({});
    }, [readingMode]);

    if (!initialChapter || !currentChapter) {
        throw new Error('ReaderViewer: illegal state - initialChapter and currentChapter should not be undefined');
    }

    return (
        <Stack
            ref={mergedRef}
            sx={{
                width: '100%',
                height: '100%',
                overflow: 'auto',
                overflowAnchor: 'none',
                flexWrap: 'nowrap',
            }}
            onClick={(e) => {
                if (isDragging) {
                    return;
                }
                const selectedText = window.getSelection()?.toString().trim();
                if (selectedText) {
                    return;
                }
                ReaderControls.handleClick(scrollElementRef.current, e);
            }}
            onScroll={handleReaderScroll}
        >
            <Box
                aria-live="polite"
                sx={{
                    position: 'fixed',
                    top: 20,
                    left: '50%',
                    transform: isHudVisible
                        ? 'translateX(-50%) translateY(0) scale(1)'
                        : 'translateX(-50%) translateY(-8px) scale(0.92)',
                    opacity: isHudVisible ? 1 : 0,
                    transition:
                        'opacity 150ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                    zIndex: (theme) => theme.zIndex.tooltip + 10,
                    px: 2,
                    py: 0.75,
                    borderRadius: 99,
                    bgcolor: 'rgba(18, 20, 26, 0.88)',
                    backdropFilter: 'blur(8px)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: 14,
                    fontVariantNumeric: 'tabular-nums',
                    pointerEvents: 'none',
                    boxShadow: 4,
                    border: '1px solid rgba(255,255,255,0.14)',
                }}
            >
                {hudZoom}%
            </Box>
            <Stack
                ref={zoomStageRef}
                sx={{
                    flexShrink: 0,
                    flexWrap: 'nowrap',
                    overflowAnchor: 'none',
                    minWidth: '100%',
                    width: 'fit-content',
                    ...applyStyles(isContinuousVerticalReadingModeActive, {
                        margin: '0 auto',
                    }),
                    ...applyStyles(
                        isContinuousVerticalReadingModeActive && shouldApplyReaderWidth(readerWidth, pageScaleMode),
                        { alignItems: 'center' },
                    ),
                    ...applyStyles(!isContinuousVerticalReadingModeActive, {
                        minHeight: '100%',
                        height: 'fit-content',
                        ...applyStyles(themeDirection === 'ltr', {
                            flexDirection: isLtrReadingDirection ? 'row' : 'row-reverse',
                        }),
                        ...applyStyles(themeDirection === 'rtl', {
                            flexDirection: isLtrReadingDirection ? 'row-reverse' : 'row',
                        }),
                    }),
                }}
                style={{
                    ...applyCSS(isContinuousReadingModeActive && !shouldShowTransitionPage, {
                        gap: `${getPageGap(pageGap, readingMode)}px`,
                    }),
                }}
            >
                {chaptersToRender.map((_, index) => {
                    // chapters are sorted by latest to oldest, thus, loop over it in reversed order
                    const chapterIndex = Math.max(0, chaptersToRender.length - index - 1);
                    const chapter = chaptersToRender[chapterIndex];

                    const previousChapter =
                        chaptersToRender[chapterIndex + 1] ??
                        chapters[initialChapterIndex + visibleChapters.leading + 1];
                    const nextChapter =
                        chaptersToRender[chapterIndex - 1] ??
                        chapters[initialChapterIndex - visibleChapters.trailing - 1];

                    const isChapterViewerSourceChapter = chapter.id === minChapterViewerSourceChapterId;

                    const isInitialChapter = chapter.id === initialChapter.id;
                    const isCurrentChapter = chapter.id === currentChapter.id;
                    const isPreviousChapter = chapter.id === chaptersToRender[currentChapterIndex + 1]?.id;
                    const isNextChapter = chapter.id === chaptersToRender[currentChapterIndex - 1]?.id;
                    const isAdjacentChapterToCurrentChapter = isPreviousChapter || isNextChapter;

                    const isLeadingChapter = initialChapter.sourceOrder > chapter.sourceOrder;
                    const isTrailingChapter = initialChapter.sourceOrder < chapter.sourceOrder;
                    const isLastLeadingChapter = visibleChapters.lastLeadingChapterSourceOrder === chapter.sourceOrder;
                    const isLastTrailingChapter =
                        visibleChapters.lastTrailingChapterSourceOrder === chapter.sourceOrder;

                    const isPreloadMode =
                        (isLastLeadingChapter && visibleChapters.isLeadingChapterPreloadMode) ||
                        (isLastTrailingChapter && visibleChapters.isTrailingChapterPreloadMode);

                    const previousNextChapterVisibility = getPreviousNextChapterVisibility(
                        chapterIndex,
                        chaptersToRender,
                        visibleChapters,
                    );

                    const currentChapterCurrentPageIndex = isAdjacentChapterToCurrentChapter
                        ? getReaderChapterViewerCurrentPageIndex(
                              currentPageIndex,
                              currentChapter,
                              currentChapter,
                              true,
                              isCurrentChapterReady,
                              initialChapter.sourceOrder > currentChapter.sourceOrder,
                              initialChapter.sourceOrder < currentChapter.sourceOrder,
                              visibleChapters,
                          )
                        : -1;
                    const currentChapterCurrentPagesIndex = isAdjacentChapterToCurrentChapter
                        ? getPage(currentChapterCurrentPageIndex, pages).pagesIndex
                        : -1;

                    const currentChapterRemainingLeadingPages = currentChapterCurrentPagesIndex;
                    const currentChapterRemainingTrailingPages = pages.length - 1 - currentChapterCurrentPagesIndex;

                    const currentChapterRemainingPages = isNextChapter
                        ? currentChapterRemainingTrailingPages
                        : currentChapterRemainingLeadingPages;

                    return (
                        <ReaderChapterViewer
                            key={chapter.id}
                            chapterId={chapter.id}
                            previousChapterId={previousChapter?.id}
                            nextChapterId={nextChapter?.id}
                            isPreviousChapterVisible={previousNextChapterVisibility.previous}
                            isNextChapterVisible={previousNextChapterVisibility.next}
                            lastPageRead={coerceIn(chapter.lastPageRead, 0, chapter.pageCount - 1)}
                            currentChapterRemainingPages={currentChapterRemainingPages}
                            currentPageIndex={getReaderChapterViewerCurrentPageIndex(
                                currentPageIndex,
                                chapter,
                                currentChapter,
                                isCurrentChapter,
                                isCurrentChapterReady,
                                isLeadingChapter,
                                isTrailingChapter,
                                visibleChapters,
                            )}
                            isInitialChapter={isInitialChapter}
                            isCurrentChapter={isCurrentChapter}
                            isPreviousChapter={isPreviousChapter}
                            isNextChapter={isNextChapter}
                            isLeadingChapter={isLeadingChapter}
                            isTrailingChapter={isTrailingChapter}
                            isPreloadMode={isPreloadMode}
                            imageRefs={imageRefs}
                            transitionPageMode={transitionPageMode}
                            retryFailedPagesKeyPrefix={retryFailedPagesKeyPrefix}
                            readingMode={readingMode}
                            readerWidth={readerWidth}
                            safeAreaInset={safeAreaInset}
                            pageScaleMode={pageScaleMode}
                            shouldOffsetDoubleSpreads={shouldOffsetDoubleSpreads}
                            readingDirection={readingDirection}
                            updateCurrentPageIndex={isCurrentChapter ? updateCurrentPageIndex : noOp}
                            scrollIntoView={isCurrentChapter && visibleChapters.scrollIntoView}
                            resumeMode={getReaderChapterViewResumeMode(
                                isCurrentChapter,
                                isInitialChapter,
                                isLeadingChapter,
                                isTrailingChapter,
                                visibleChapters.resumeMode,
                                resumeMode,
                            )}
                            pageGap={pageGap}
                            imagePreLoadAmount={imagePreLoadAmount}
                            customFilter={customFilter}
                            shouldStretchPage={shouldStretchPage}
                            readerNavBarWidth={readerNavBarWidth}
                            onSizeChange={onChapterViewerSizeChange}
                            minWidth={isChapterViewerSourceChapter ? 0 : minChapterViewerWidth}
                            minHeight={isChapterViewerSourceChapter ? 0 : minChapterViewerHeight}
                            scrollElement={scrollElementRef.current}
                        />
                    );
                })}
            </Stack>
            <ReaderAiProgressToasts />
        </Stack>
    );
};

export const ReaderViewer = withPropsFrom(
    memo(BaseReaderViewer),
    [() => ({ updateCurrentPageIndex: ReaderControls.useUpdateCurrentPageIndex() }), useNavBarContext],
    ['readerNavBarWidth', 'updateCurrentPageIndex'],
);
