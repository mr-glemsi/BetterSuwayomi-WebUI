/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { RefObject } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PAGE_ZOOM } from '@/features/reader/settings/ReaderSettings.constants.tsx';
import { coerceIn } from '@/lib/HelperFunctions.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { getSourceDefaultZoom } from '@/features/reader/services/ReaderSourceZoom.ts';
import {
    getReaderSettingsStore,
    useReaderChaptersStore,
    useReaderPagesStore,
    useReaderSettingsStore,
    useReaderStore,
} from '@/features/reader/stores/ReaderStore.ts';
import type {
    CandidateElementRect,
    ScrollContainerMetrics,
    ScrollDirectionSign,
    ViewportZoomAnchor,
} from '@/features/reader/viewer/hooks/ReaderZoomAnchor.ts';
import {
    computeRestoredScrollPosition,
    computeViewportZoomAnchor,
    shouldAllowInfiniteScrollChapterTransition,
} from '@/features/reader/viewer/hooks/ReaderZoomAnchor.ts';

const COMMIT_PERSIST_DEBOUNCE_MS = 450;
const PENDING_ZOOM_CLEAR_DELAY_MS = 350;
const HUD_HIDE_MS = 1050;
const ZOOM_GUARD_HOLD_MS = 420;
const ZOOM_UNLOCK_COOLDOWN_MS = 160;

let zoomGuardUntilMs = 0;
let lastZoomActionAtMs = 0;
let zoomChapterLockActive = false;
let lastUserScrollDirection: ScrollDirectionSign = 0;
let pendingReaderPageZoom: number | null = null;
let activeZoomApplier: ((nextRaw: number, immediatePersist?: boolean) => void) | null = null;

export const markReaderZoomTransitionActive = (durationMs: number = ZOOM_GUARD_HOLD_MS) => {
    const now = Date.now();
    lastZoomActionAtMs = now;
    zoomGuardUntilMs = Math.max(zoomGuardUntilMs, now + durationMs);
    zoomChapterLockActive = true;
    lastUserScrollDirection = 0;
};

export const clearReaderZoomTransition = () => {
    zoomGuardUntilMs = 0;
    zoomChapterLockActive = false;
    lastUserScrollDirection = 0;
};

export const isReaderZoomTransitionActive = (): boolean => Date.now() < zoomGuardUntilMs;

export const isReaderZoomChapterLockActive = (): boolean => zoomChapterLockActive;

export const getPendingReaderPageZoom = (): number | null => pendingReaderPageZoom;

export const canTriggerInfiniteScrollChapterTransition = (direction: 'previous' | 'next'): boolean =>
    shouldAllowInfiniteScrollChapterTransition({
        direction,
        isZoomTransitionActive: isReaderZoomTransitionActive(),
        isZoomChapterLockActive: zoomChapterLockActive,
        lastUserScrollDirection,
    });

export const triggerReaderPageZoom = (nextRaw: number, immediatePersist: boolean = true): void => {
    const clamped = coerceIn(Math.round(nextRaw), PAGE_ZOOM.min, PAGE_ZOOM.max);
    if (activeZoomApplier) {
        activeZoomApplier(clamped, immediatePersist);
        return;
    }
    markReaderZoomTransitionActive(ZOOM_GUARD_HOLD_MS);
    getReaderSettingsStore().setPageZoom(clamped);
    ReaderService.updateSetting('pageZoom', clamped, immediatePersist);
};

const readScrollMetrics = (scrollEl: HTMLElement): ScrollContainerMetrics => {
    const r = scrollEl.getBoundingClientRect();
    return {
        rect: {
            top: r.top,
            left: r.left,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
        },
        scrollTop: scrollEl.scrollTop,
        scrollLeft: scrollEl.scrollLeft,
        scrollHeight: scrollEl.scrollHeight,
        scrollWidth: scrollEl.scrollWidth,
        clientHeight: scrollEl.clientHeight,
        clientWidth: scrollEl.clientWidth,
    };
};

const captureViewportZoomAnchor = (scrollEl: HTMLElement): ViewportZoomAnchor<HTMLElement> => {
    const scroll = readScrollMetrics(scrollEl);
    const images = scrollEl.querySelectorAll<HTMLImageElement>('img:not([aria-hidden="true"])');
    const candidates: CandidateElementRect<HTMLElement>[] = [];

    for (const img of images) {
        const r = img.getBoundingClientRect();
        if (r.height < 20 || r.width < 20) {
            continue;
        }
        candidates.push({
            element: img,
            rect: {
                top: r.top,
                left: r.left,
                right: r.right,
                bottom: r.bottom,
                width: r.width,
                height: r.height,
            },
        });
    }

    return computeViewportZoomAnchor(scroll, candidates);
};

const toScrollDirectionSign = (delta: number, threshold: number = 0): ScrollDirectionSign => {
    if (delta > threshold) {
        return 1;
    }
    if (delta < -threshold) {
        return -1;
    }
    return 0;
};

const restoreViewportZoomAnchor = (scrollEl: HTMLElement, anchor: ViewportZoomAnchor<HTMLElement>) => {
    const scroll = readScrollMetrics(scrollEl);
    let elementRect = null;
    if (anchor.element && anchor.element.isConnected) {
        const r = anchor.element.getBoundingClientRect();
        if (r.height >= 20 && r.width >= 20) {
            elementRect = {
                top: r.top,
                left: r.left,
                right: r.right,
                bottom: r.bottom,
                width: r.width,
                height: r.height,
            };
        }
    }

    const { top, left } = computeRestoredScrollPosition(scroll, anchor, elementRect);
    if (Math.abs(scrollEl.scrollTop - top) >= 1 || Math.abs(scrollEl.scrollLeft - left) >= 1) {
        scrollEl.scrollTo({ top, left, behavior: 'instant' });
    }
};

export const useReaderPageZoom = (
    scrollElementRef: RefObject<HTMLDivElement | null>,
    zoomStageRef?: RefObject<HTMLDivElement | null>,
) => {
    const manga = useReaderStore('manga');
    const currentChapterId = useReaderChaptersStore((state) => state.currentChapter?.id);
    const pageToScrollToIndex = useReaderPagesStore((state) => state.pageToScrollToIndex);
    const pageZoomSetting = useReaderSettingsStore('pageZoom');
    const pageZoom = pageZoomSetting.value;

    const [hudZoom, setHudZoom] = useState<number>(pageZoom);
    const [isHudVisible, setIsHudVisible] = useState<boolean>(false);

    const latestZoomRef = useRef<number>(pageZoom);
    const activeAnchorRef = useRef<ViewportZoomAnchor<HTMLElement> | null>(null);
    const persistTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const pendingClearTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const hudTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const appliedSourceForMangaRef = useRef<number | null>(null);
    const lastTouchYRef = useRef<number | null>(null);

    latestZoomRef.current = pageZoom;

    const showZoomHud = useCallback((value: number) => {
        const rounded = Math.round(value);
        setHudZoom(rounded);
        setIsHudVisible(true);
        clearTimeout(hudTimerRef.current);
        hudTimerRef.current = setTimeout(() => {
            setIsHudVisible(false);
        }, HUD_HIDE_MS);
    }, []);

    const schedulePersist = useCallback((zoomValue: number, immediate: boolean) => {
        clearTimeout(persistTimerRef.current);
        clearTimeout(pendingClearTimerRef.current);
        pendingReaderPageZoom = zoomValue;

        const flushPersist = () => {
            ReaderService.updateSetting('pageZoom', zoomValue, true);
            pendingClearTimerRef.current = setTimeout(() => {
                if (pendingReaderPageZoom === zoomValue) {
                    pendingReaderPageZoom = null;
                }
            }, PENDING_ZOOM_CLEAR_DELAY_MS);
        };

        if (immediate) {
            flushPersist();
            return;
        }
        persistTimerRef.current = setTimeout(flushPersist, COMMIT_PERSIST_DEBOUNCE_MS);
    }, []);

    const applyZoom = useCallback(
        (nextRaw: number, immediatePersist = false) => {
            const next = coerceIn(Math.round(nextRaw), PAGE_ZOOM.min, PAGE_ZOOM.max);
            const scrollEl = scrollElementRef.current;

            // Lock onto the starting scene ONCE for the entire zoom session until user scrolls normally.
            // Keeps exact page & scene fixed across repeated zoom-in / zoom-out steps (zero cumulative drift).
            if (scrollEl && !activeAnchorRef.current) {
                activeAnchorRef.current = captureViewportZoomAnchor(scrollEl);
            }

            markReaderZoomTransitionActive(ZOOM_GUARD_HOLD_MS);
            showZoomHud(next);

            if (next === latestZoomRef.current) {
                if (scrollEl && activeAnchorRef.current) {
                    restoreViewportZoomAnchor(scrollEl, activeAnchorRef.current);
                }
                if (immediatePersist) {
                    schedulePersist(next, true);
                }
                return;
            }

            latestZoomRef.current = next;
            // Synchronous Zustand update -> crisp real CSS layout in the exact same frame (no transform scale hack).
            pendingReaderPageZoom = next;
            getReaderSettingsStore().setPageZoom(next);
            schedulePersist(next, immediatePersist);
        },
        [schedulePersist, scrollElementRef, showZoomHud],
    );

    useEffect(() => {
        activeZoomApplier = applyZoom;
        return () => {
            if (activeZoomApplier === applyZoom) {
                activeZoomApplier = null;
            }
        };
    }, [applyZoom]);

    // Clear locked zoom anchor when navigating to a different chapter or explicitly jumping to a page.
    useEffect(() => {
        activeAnchorRef.current = null;
    }, [currentChapterId]);

    useEffect(() => {
        if (pageToScrollToIndex !== null) {
            activeAnchorRef.current = null;
            zoomChapterLockActive = false;
        }
    }, [pageToScrollToIndex]);

    // Synchronously restore exact anchored scene pixel BEFORE browser paint after pageZoom updates.
    useLayoutEffect(() => {
        const anchor = activeAnchorRef.current;
        const el = scrollElementRef.current;
        if (!anchor || !el) {
            return undefined;
        }
        restoreViewportZoomAnchor(el, anchor);
        const rafId = window.requestAnimationFrame(() => {
            if (activeAnchorRef.current === anchor && scrollElementRef.current) {
                restoreViewportZoomAnchor(scrollElementRef.current, anchor);
            }
        });
        return () => window.cancelAnimationFrame(rafId);
    }, [pageZoom, scrollElementRef]);

    // Keep the anchored scene pinned if child ResizeObservers (e.g. minChapterViewerWidth or image decode)
    // reflow the zoom stage right after a zoom step, until the user explicitly scrolls/interacts.
    useEffect(() => {
        const stageEl = zoomStageRef?.current;
        if (!stageEl || typeof ResizeObserver === 'undefined') {
            return undefined;
        }

        const observer = new ResizeObserver(() => {
            const anchor = activeAnchorRef.current;
            const scrollEl = scrollElementRef.current;
            if (!anchor || !scrollEl) {
                return;
            }
            restoreViewportZoomAnchor(scrollEl, anchor);
        });
        observer.observe(stageEl);

        return () => observer.disconnect();
    }, [scrollElementRef, zoomStageRef]);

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
                if (scrollElementRef.current) {
                    activeAnchorRef.current = captureViewportZoomAnchor(scrollElementRef.current);
                    markReaderZoomTransitionActive(ZOOM_GUARD_HOLD_MS);
                }
                latestZoomRef.current = sourceDefault;
                pendingReaderPageZoom = sourceDefault;
                getReaderSettingsStore().setPageZoom(sourceDefault);
                ReaderService.updateSetting('pageZoom', sourceDefault, false);
            }
        }
    }, [manga, pageZoomSetting.isDefault, pageZoomSetting.value, scrollElementRef]);

    // Intercept Ctrl + Mouse Wheel in window capture phase so neither native scroll nor browser UI zoom leaks through.
    // Release zoom anchor immediately on real non-Ctrl user scroll/drag/keys while preserving chapter-jump guards.
    useEffect(() => {
        const unlockOnRealUserScroll = (direction: ScrollDirectionSign) => {
            activeAnchorRef.current = null;
            if (direction !== 0) {
                lastUserScrollDirection = direction;
            }
            // Only release the infinite-scroll chapter lock after a brief cooldown so an accidental
            // Ctrl release mid-wheel-spin can never snap to the previous/next chapter.
            if (Date.now() - lastZoomActionAtMs >= ZOOM_UNLOCK_COOLDOWN_MS) {
                zoomChapterLockActive = false;
            }
        };

        const onWheel = (event: WheelEvent) => {
            if (!event.ctrlKey) {
                const primaryDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
                unlockOnRealUserScroll(toScrollDirectionSign(primaryDelta));
                return;
            }
            if (!scrollElementRef.current) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();

            if (event.deltaY === 0) {
                return;
            }

            const base = latestZoomRef.current;
            const isFineTrackpad = event.deltaMode === 0 && Math.abs(event.deltaY) < 40;
            const rawStep = isFineTrackpad
                ? coerceIn(-event.deltaY * 0.4, -12, 12)
                : (event.deltaY < 0 ? 1 : -1) * Math.max(5, Math.round((base * 0.09) / 5) * 5);

            applyZoom(base + rawStep, false);
        };

        const onPointerDown = (event: PointerEvent) => {
            if (event.target instanceof Element && event.target.closest('[data-reader-zoom-control="true"]')) {
                return;
            }
            activeAnchorRef.current = null;
            if (Date.now() - lastZoomActionAtMs >= ZOOM_UNLOCK_COOLDOWN_MS) {
                zoomChapterLockActive = false;
            }
        };

        const onTouchStart = (event: TouchEvent) => {
            if (event.touches.length === 1) {
                lastTouchYRef.current = event.touches[0].clientY;
                activeAnchorRef.current = null;
            }
        };

        const onTouchMove = (event: TouchEvent) => {
            if (event.touches.length === 1 && lastTouchYRef.current !== null) {
                const dy = lastTouchYRef.current - event.touches[0].clientY;
                lastTouchYRef.current = event.touches[0].clientY;
                unlockOnRealUserScroll(toScrollDirectionSign(dy, 1));
            }
        };

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key === '0') {
                event.preventDefault();
                applyZoom(PAGE_ZOOM.default, true);
                return;
            }
            if (event.ctrlKey || event.altKey || event.metaKey) {
                return;
            }
            if (event.key === 'ArrowDown' || event.key === 'PageDown' || event.key === ' ' || event.key === 'End') {
                unlockOnRealUserScroll(1);
            } else if (event.key === 'ArrowUp' || event.key === 'PageUp' || event.key === 'Home') {
                unlockOnRealUserScroll(-1);
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                unlockOnRealUserScroll(0);
            }
        };

        window.addEventListener('wheel', onWheel, { passive: false, capture: true });
        window.addEventListener('pointerdown', onPointerDown, { passive: true });
        window.addEventListener('touchstart', onTouchStart, { passive: true });
        window.addEventListener('touchmove', onTouchMove, { passive: true });
        window.addEventListener('keydown', onKeyDown);

        return () => {
            window.removeEventListener('wheel', onWheel, true);
            window.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('touchstart', onTouchStart);
            window.removeEventListener('touchmove', onTouchMove);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [scrollElementRef, applyZoom]);

    useEffect(
        () => () => {
            clearTimeout(persistTimerRef.current);
            clearTimeout(pendingClearTimerRef.current);
            clearTimeout(hudTimerRef.current);
            pendingReaderPageZoom = null;
            activeAnchorRef.current = null;
            clearReaderZoomTransition();
        },
        [],
    );

    return { hudZoom, isHudVisible, applyZoom };
};
