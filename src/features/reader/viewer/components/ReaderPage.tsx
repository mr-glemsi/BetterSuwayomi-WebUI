/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { memo, useCallback, useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import type { SpinnerImageProps } from '@/base/components/SpinnerImage.tsx';
import { SpinnerImage } from '@/base/components/SpinnerImage.tsx';
import type { IReaderSettings, ReaderCustomFilter, ReaderPagerProps } from '@/features/reader/Reader.types.ts';
import { ReaderPageScaleMode, ReadingDirection, ReadingMode } from '@/features/reader/Reader.types.ts';
import {
    getImageMarginStyling,
    getImagePlaceholderStyling,
    getReaderImageStyling,
} from '@/features/reader/viewer/pager/ReaderPager.utils.tsx';
import { applyCSS, applyStyles } from '@/base/utils/ApplyStyles.ts';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import type { NavbarContextType } from '@/features/navigation-bar/NavigationBar.types.ts';
import {
    useReaderChaptersStore,
    useReaderPagesStore,
    useReaderScrollbarStore,
    useReaderSettingsStore,
    useReaderStore,
} from '@/features/reader/stores/ReaderStore.ts';
import { ScrollDirection } from '@/base/Base.types.ts';
import { getSafeAreaInsets } from '@/features/reader/settings/ReaderSettings.utils.tsx';
import { useReaderAutoCrop } from '@/features/reader/services/ReaderAutoCropService.ts';
import { useReaderAiUpscale } from '@/features/reader/services/ReaderAiUpscaleService.ts';
import { useReaderAiColorize } from '@/features/reader/services/ReaderAiColorizeService.ts';
import { useAiSharpnessLevel } from '@/features/reader/services/ReaderAiPreferences.ts';
import { useReaderCasSharpness } from '@/features/reader/services/ReaderCasSharpnessService.ts';
import {
    useDefaultTranslationSourceLang,
    useDefaultTranslationTargetLang,
    useReaderPageTranslation,
} from '@/features/reader/services/ReaderTranslationService.ts';
import { ReaderTranslationOverlay } from '@/features/reader/viewer/components/ReaderTranslationOverlay.tsx';

const getCustomFilterString = (customFilter: ReaderCustomFilter): string =>
    Object.keys(customFilter)
        .map((key) => {
            const filter = key as keyof ReaderCustomFilter;
            const value = customFilter[filter];

            switch (filter) {
                case 'brightness':
                case 'contrast':
                case 'saturate':
                    return (value as ReaderCustomFilter['brightness' | 'contrast' | 'saturate']).enabled
                        ? `${filter}(${(value as ReaderCustomFilter['brightness' | 'contrast' | 'saturate']).value / 100})`
                        : '';
                case 'hue':
                    return (value as ReaderCustomFilter['hue']).enabled
                        ? `hue-rotate(${(value as ReaderCustomFilter['brightness' | 'contrast' | 'saturate']).value}deg)`
                        : '';
                case 'rgba':
                    return '';
                case 'sepia':
                case 'grayscale':
                case 'invert':
                    return value ? `${filter}(${Number(value)})` : '';
                default:
                    throw new Error(`Unexpected "CustomFilter" (${filter})`);
            }
        })
        .join(' ');

const BaseReaderPage = ({
    pageIndex,
    pagesIndex,
    isPrimaryPage,
    display,
    doublePage = false,
    position,
    marginTop,
    shouldLoad,
    readingMode,
    customFilter,
    pageScaleMode,
    shouldStretchPage,
    readerWidth,
    safeAreaInset,
    onLoad,
    onError,
    setRef,
    readerNavBarWidth,
    isLoaded,
    ...props
}: Omit<
    SpinnerImageProps,
    'spinnerSx' | 'spinnerStyle' | 'imgSx' | 'hideImgSx' | 'hideImgStyle' | 'imgStyle' | 'onLoad' | 'onError'
> &
    Pick<
        IReaderSettings,
        'readingMode' | 'customFilter' | 'pageScaleMode' | 'shouldStretchPage' | 'readerWidth' | 'safeAreaInset'
    > &
    Pick<NavbarContextType, 'readerNavBarWidth'> & {
        pageIndex: number;
        pagesIndex: number;
        isPrimaryPage: boolean;
        display: boolean;
        doublePage?: boolean;
        position?: 'left' | 'right';
        marginTop?: number;
        onLoad: ReaderPagerProps['onLoad'];
        onError: ReaderPagerProps['onError'];
        setRef?: (pagesIndex: number, ref: HTMLElement | null) => void;
        isLoaded?: boolean;
    }) => {
    const { src } = props;
    const shouldCropBorders = useReaderSettingsStore((state) => state.shouldCropBorders.value);
    const pageZoom = useReaderSettingsStore((state) => state.pageZoom.value);
    const aiUpscaleEnabled = useReaderSettingsStore((state) => state.aiUpscaleEnabled.value);
    const aiUpscaleMode = useReaderSettingsStore((state) => state.aiUpscaleMode.value);
    const aiColorizeEnabled = useReaderSettingsStore((state) => state.aiColorizeEnabled.value);
    const aiColorizeStrength = useReaderSettingsStore((state) => state.aiColorizeStrength.value);
    const aiTranslateEnabled = useReaderSettingsStore((state) => state.aiTranslateEnabled.value);
    const aiTranslateTargetLang = useReaderSettingsStore((state) => state.aiTranslateTargetLang.value);
    const aiTranslateSourceLang = useReaderSettingsStore((state) => state.aiTranslateSourceLang.value);
    const defaultTargetLang = useDefaultTranslationTargetLang();
    const defaultSourceLang = useDefaultTranslationSourceLang();
    const effectiveTargetLang = aiTranslateTargetLang || defaultTargetLang || 'tr';
    const effectiveSourceLang = aiTranslateSourceLang || defaultSourceLang || 'auto';
    const readingDirection = useReaderSettingsStore((state) => state.readingDirection.value);
    const currentMangaId = useReaderStore((state) => state.manga?.id);
    const currentChapterId = useReaderChaptersStore((state) => state.currentChapter?.id);
    const totalPages = useReaderPagesStore((state) => state.totalPages);
    const sharpnessLevel = useAiSharpnessLevel();

    let translationReadingMode: 'WEBTOON' | 'RTL' | 'LTR' = 'LTR';
    if (readingMode === ReadingMode.WEBTOON) {
        translationReadingMode = 'WEBTOON';
    } else if (readingDirection === ReadingDirection.RTL) {
        translationReadingMode = 'RTL';
    }
    const pageTranslation = useReaderPageTranslation(
        currentMangaId,
        currentChapterId,
        pageIndex,
        totalPages,
        aiTranslateEnabled,
        effectiveTargetLang,
        effectiveSourceLang,
        translationReadingMode,
        Boolean(isLoaded || shouldLoad),
    );

    const autoCroppedSrc = useReaderAutoCrop(src, Boolean(shouldCropBorders && (shouldLoad || isLoaded)));
    const baseSrc = autoCroppedSrc ?? src;
    const effectiveUpscaleEnabled = aiUpscaleEnabled && !shouldCropBorders;
    const upscaledBlobUrl = useReaderAiUpscale(
        src,
        effectiveUpscaleEnabled,
        aiUpscaleMode,
        pagesIndex,
        Boolean(isLoaded || shouldLoad),
        currentChapterId,
    );
    const colorizedBlobUrl = useReaderAiColorize(
        src,
        aiColorizeEnabled && !shouldCropBorders,
        aiColorizeStrength,
        pagesIndex,
        Boolean(isLoaded || shouldLoad),
        currentChapterId,
        effectiveUpscaleEnabled,
        aiUpscaleMode,
    );
    const preCasSrc = colorizedBlobUrl ?? upscaledBlobUrl ?? baseSrc;
    const casBlobUrl = useReaderCasSharpness(preCasSrc, sharpnessLevel, Boolean(isLoaded || shouldLoad));
    const finalOverrideSrc = casBlobUrl ?? colorizedBlobUrl ?? upscaledBlobUrl;

    const isTabletWidth = MediaQuery.useIsTabletWidth();
    const scrollbar = useReaderScrollbarStore((state) => state);
    const imgElementRef = useRef<HTMLElement | null>(null);
    const [baseNaturalWidth, setBaseNaturalWidth] = useState<number | null>(null);

    useEffect(() => {
        setBaseNaturalWidth(null);
    }, [baseSrc]);

    const captureNaturalWidth = useCallback(
        (element: HTMLElement | null) => {
            if (!element || !(element instanceof HTMLImageElement)) {
                return;
            }
            if (element.naturalWidth > 0 && baseNaturalWidth === null) {
                const logicalWidth = upscaledBlobUrl ? Math.round(element.naturalWidth / 2) : element.naturalWidth;
                setBaseNaturalWidth(logicalWidth);
            }
        },
        [baseNaturalWidth, upscaledBlobUrl],
    );

    const handleLoad = useCallback(() => {
        captureNaturalWidth(imgElementRef.current);
        onLoad?.(pagesIndex, src, isPrimaryPage);
    }, [captureNaturalWidth, onLoad, pagesIndex, src, isPrimaryPage]);
    const handleError = useCallback(() => onError?.(pageIndex, src), [onError, pageIndex, src]);
    const updateRef = useCallback(
        (element: HTMLElement | null) => {
            imgElementRef.current = element;
            captureNaturalWidth(element);
            setRef?.(pagesIndex, element);
        },
        [captureNaturalWidth, pagesIndex, setRef],
    );

    if (!display && !shouldLoad) {
        return null;
    }

    const baseImgStyle = getReaderImageStyling(
        readingMode,
        shouldStretchPage,
        pageScaleMode,
        doublePage,
        readerWidth,
        [readerNavBarWidth, scrollbar.ySize, ...getSafeAreaInsets(safeAreaInset, ScrollDirection.X)],
        [scrollbar.xSize, ...getSafeAreaInsets(safeAreaInset, ScrollDirection.Y)],
        pageZoom,
    );

    // Keep exact original CSS width in Original size mode so swapping a 2x upscaled bitmap
    // increases pixel sharpness (HiDPI) without changing page size or shifting scroll position.
    const lockedOriginalWidthStyle =
        pageScaleMode === ReaderPageScaleMode.ORIGINAL && baseNaturalWidth !== null
            ? {
                  width: `${Math.round(baseNaturalWidth * (pageZoom / 100))}px`,
                  height: 'auto',
                  zoom: undefined,
              }
            : {};

    const imageNode = (
        <SpinnerImage
            {...props}
            src={baseSrc}
            overrideSrc={finalOverrideSrc}
            onLoad={handleLoad}
            onError={handleError}
            shouldLoad={shouldLoad}
            shouldDecode
            ref={updateRef}
            spinnerSx={{
                backgroundColor: 'background.paper',
                ...applyStyles(!display, {
                    display: 'none',
                }),
                ...(!aiTranslateEnabled ? getImageMarginStyling(doublePage, position) : {}),
            }}
            spinnerStyle={getImagePlaceholderStyling(
                readingMode,
                shouldStretchPage,
                pageScaleMode,
                readerWidth,
                [readerNavBarWidth, scrollbar.ySize, ...getSafeAreaInsets(safeAreaInset, ScrollDirection.X)],
                [scrollbar.xSize, ...getSafeAreaInsets(safeAreaInset, ScrollDirection.Y)],
                doublePage,
                isTabletWidth,
            )}
            imgSx={{
                objectFit: 'contain',
                objectPosition: position,
                userSelect: 'none',
                ...(!aiTranslateEnabled ? getImageMarginStyling(doublePage, position) : { margin: 0 }),
                display: 'block',
                ...applyStyles(!display, {
                    display: 'none',
                }),
                ...applyStyles(!isLoaded, {
                    margin: 'unset',
                }),
            }}
            imgStyle={{
                ...baseImgStyle,
                ...lockedOriginalWidthStyle,
                filter: getCustomFilterString(customFilter),
                ...applyCSS(!aiTranslateEnabled && marginTop !== undefined, { marginTop: `${marginTop}px` }),
            }}
            hideImgSx={{
                visibility: 'hidden',
                minWidth: 0,
                minHeight: 0,
                width: 0,
                height: 0,
            }}
        />
    );

    if (!aiTranslateEnabled) {
        return imageNode;
    }

    return (
        <Box
            sx={{
                position: 'relative',
                display: display ? 'block' : 'none',
                width: 'fit-content',
                maxWidth: '100%',
                flexShrink: 0,
                lineHeight: 0,
                ...getImageMarginStyling(doublePage, position),
            }}
            style={applyCSS(marginTop !== undefined, { marginTop: `${marginTop}px` })}
        >
            {imageNode}
            {isLoaded && (
                <ReaderTranslationOverlay
                    mangaId={currentMangaId}
                    chapterId={currentChapterId}
                    pageIndex={pageIndex}
                    bubbles={pageTranslation.result?.bubbles ?? []}
                    targetLang={effectiveTargetLang}
                    loading={pageTranslation.loading}
                    error={pageTranslation.error}
                    enabled={aiTranslateEnabled}
                />
            )}
        </Box>
    );
};

export const ReaderPage = memo(BaseReaderPage);
