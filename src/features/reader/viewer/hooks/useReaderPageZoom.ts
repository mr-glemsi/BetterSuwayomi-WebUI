/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { RefObject } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PAGE_ZOOM } from '@/features/reader/settings/ReaderSettings.constants.tsx';
import { coerceIn } from '@/lib/HelperFunctions.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { getSourceDefaultZoom } from '@/features/reader/services/ReaderSourceZoom.ts';
import { useReaderSettingsStore, useReaderStore } from '@/features/reader/stores/ReaderStore.ts';

const COMMIT_DEBOUNCE_MS = 450;
const HUD_HIDE_MS = 1100;

export const useReaderPageZoom = (scrollElementRef: RefObject<HTMLDivElement | null>) => {
    const manga = useReaderStore('manga');
    const pageZoomSetting = useReaderSettingsStore('pageZoom');
    const pageZoom = pageZoomSetting.value;

    const [hudZoom, setHudZoom] = useState<number | null>(null);
    const latestZoomRef = useRef<number>(pageZoom);
    const commitTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const hudTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const appliedSourceForMangaRef = useRef<number | null>(null);

    latestZoomRef.current = pageZoom;

    const showZoomHud = useCallback((value: number) => {
        setHudZoom(value);
        clearTimeout(hudTimerRef.current);
        hudTimerRef.current = setTimeout(() => {
            setHudZoom(null);
        }, HUD_HIDE_MS);
    }, []);

    const centerHorizontalScroll = useCallback(() => {
        requestAnimationFrame(() => {
            const el = scrollElementRef.current;
            if (!el) {
                return;
            }
            const overflowX = el.scrollWidth - el.clientWidth;
            if (overflowX > 4) {
                el.scrollLeft = Math.round(overflowX / 2);
            }
        });
    }, [scrollElementRef]);

    const applyZoom = useCallback(
        (nextRaw: number, immediateCommit = false) => {
            const next = coerceIn(Math.round(nextRaw), PAGE_ZOOM.min, PAGE_ZOOM.max);
            latestZoomRef.current = next;
            ReaderService.updateSetting('pageZoom', next, immediateCommit);
            showZoomHud(next);
            if (next > PAGE_ZOOM.default) {
                centerHorizontalScroll();
            }

            clearTimeout(commitTimerRef.current);
            if (!immediateCommit) {
                commitTimerRef.current = setTimeout(() => {
                    ReaderService.updateSetting('pageZoom', latestZoomRef.current, true);
                }, COMMIT_DEBOUNCE_MS);
            }
        },
        [centerHorizontalScroll, showZoomHud],
    );

    // Apply saved per-source default zoom automatically when a manga has no custom zoom override.
    useEffect(() => {
        if (!manga) {
            return;
        }
        if (appliedSourceForMangaRef.current === manga.id) {
            return;
        }
        appliedSourceForMangaRef.current = manga.id;

        if (pageZoomSetting.isDefault) {
            const sourceDefault = getSourceDefaultZoom(manga.sourceId);
            if (sourceDefault !== null && sourceDefault !== pageZoomSetting.value) {
                ReaderService.updateSetting('pageZoom', sourceDefault, false);
                if (sourceDefault > PAGE_ZOOM.default) {
                    centerHorizontalScroll();
                }
            }
        }
    }, [manga, pageZoomSetting.isDefault, pageZoomSetting.value, centerHorizontalScroll]);

    // Intercept Ctrl + Mouse Wheel strictly inside the reader scroll container so browser/Electron UI never zooms.
    useEffect(() => {
        const scrollEl = scrollElementRef.current;
        if (!scrollEl) {
            return undefined;
        }

        const onWheel = (event: WheelEvent) => {
            if (!event.ctrlKey) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();

            const delta = event.deltaY < 0 ? PAGE_ZOOM.wheelStep : -PAGE_ZOOM.wheelStep;
            applyZoom(latestZoomRef.current + delta, false);
        };

        scrollEl.addEventListener('wheel', onWheel, { passive: false });
        return () => {
            scrollEl.removeEventListener('wheel', onWheel);
        };
    }, [scrollElementRef, applyZoom]);

    // Intercept Ctrl + 0 to reset reader page zoom back to 100%.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key === '0') {
                event.preventDefault();
                applyZoom(PAGE_ZOOM.default, true);
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [applyZoom]);

    useEffect(
        () => () => {
            clearTimeout(commitTimerRef.current);
            clearTimeout(hudTimerRef.current);
        },
        [],
    );

    return { hudZoom, applyZoom };
};
