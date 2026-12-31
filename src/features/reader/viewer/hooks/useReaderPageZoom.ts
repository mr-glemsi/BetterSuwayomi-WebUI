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
import { useReaderSettingsStore, useReaderStore } from '@/features/reader/stores/ReaderStore.ts';

const COMMIT_PERSIST_DEBOUNCE_MS = 450;
const HUD_HIDE_MS = 1050;
const ZOOM_SETTLE_DELAY_MS = 110;
const ZOOM_GUARD_HOLD_MS = 320;
const ZOOM_EASE_RATE = 22; // ~95% settled in ~135ms regardless of 60Hz/144Hz refresh rate

let zoomGuardUntilMs = 0;

export const markReaderZoomTransitionActive = (durationMs: number = ZOOM_GUARD_HOLD_MS) => {
    zoomGuardUntilMs = Math.max(zoomGuardUntilMs, Date.now() + durationMs);
};

export const clearReaderZoomTransition = () => {
    zoomGuardUntilMs = 0;
};

export const isReaderZoomTransitionActive = (): boolean => Date.now() < zoomGuardUntilMs;

interface ZoomAnchor {
    element: HTMLElement | null;
    relY: number;
    relX: number;
    fallbackRatioY: number;
    fallbackRatioX: number;
}

const captureViewportZoomAnchor = (scrollEl: HTMLElement): ZoomAnchor => {
    const scrollRect = scrollEl.getBoundingClientRect();
    const viewportCenterY = scrollRect.top + scrollRect.height * 0.5;
    const viewportCenterX = scrollRect.left + scrollRect.width * 0.5;

    const images = scrollEl.querySelectorAll<HTMLImageElement>('img:not([aria-hidden="true"])');
    let bestEl: HTMLElement | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const img of images) {
        const rect = img.getBoundingClientRect();
        if (rect.height < 20 || rect.width < 20) {
            continue;
        }
        const distY =
            viewportCenterY >= rect.top && viewportCenterY <= rect.bottom
                ? 0
                : Math.min(Math.abs(viewportCenterY - rect.top), Math.abs(viewportCenterY - rect.bottom));
        const distX =
            viewportCenterX >= rect.left && viewportCenterX <= rect.right
                ? 0
                : Math.min(Math.abs(viewportCenterX - rect.left), Math.abs(viewportCenterX - rect.right));
        const dist = distY + distX * 0.1;
        if (dist < bestDistance) {
            bestDistance = dist;
            bestEl = img;
            if (dist === 0) {
                break;
            }
        }
    }

    let relY = 0.5;
    let relX = 0.5;
    if (bestEl) {
        const rect = bestEl.getBoundingClientRect();
        relY = coerceIn((viewportCenterY - rect.top) / Math.max(1, rect.height), 0, 1);
        relX = coerceIn((viewportCenterX - rect.left) / Math.max(1, rect.width), 0, 1);
    }

    const fallbackRatioY =
        scrollEl.scrollHeight > 0 ? (scrollEl.scrollTop + scrollEl.clientHeight * 0.5) / scrollEl.scrollHeight : 0;
    const fallbackRatioX =
        scrollEl.scrollWidth > 0 ? (scrollEl.scrollLeft + scrollEl.clientWidth * 0.5) / scrollEl.scrollWidth : 0.5;

    return {
        element: bestEl,
        relY,
        relX,
        fallbackRatioY,
        fallbackRatioX,
    };
};

const restoreViewportZoomAnchor = (scrollEl: HTMLElement, anchor: ZoomAnchor) => {
    const maxScrollTop = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
    const maxScrollLeft = Math.max(0, scrollEl.scrollWidth - scrollEl.clientWidth);

    if (anchor.element && anchor.element.isConnected) {
        const elRect = anchor.element.getBoundingClientRect();
        if (elRect.height >= 20 && elRect.width >= 20) {
            const scrollRect = scrollEl.getBoundingClientRect();
            const elTopInScroll = elRect.top - scrollRect.top + scrollEl.scrollTop;
            const targetTop = coerceIn(
                Math.round(elTopInScroll + anchor.relY * elRect.height - scrollEl.clientHeight * 0.5),
                0,
                maxScrollTop,
            );
            let targetLeft = scrollEl.scrollLeft;
            if (maxScrollLeft > 4) {
                const elLeftInScroll = elRect.left - scrollRect.left + scrollEl.scrollLeft;
                targetLeft = coerceIn(
                    Math.round(elLeftInScroll + anchor.relX * elRect.width - scrollEl.clientWidth * 0.5),
                    0,
                    maxScrollLeft,
                );
            }
            scrollEl.scrollTo({ top: targetTop, left: targetLeft, behavior: 'instant' });
            return;
        }
    }

    const targetTop = coerceIn(
        Math.round(anchor.fallbackRatioY * scrollEl.scrollHeight - scrollEl.clientHeight * 0.5),
        0,
        maxScrollTop,
    );
    const targetLeft =
        maxScrollLeft > 4
            ? coerceIn(
                  Math.round(anchor.fallbackRatioX * scrollEl.scrollWidth - scrollEl.clientWidth * 0.5),
                  0,
                  maxScrollLeft,
              )
            : scrollEl.scrollLeft;
    scrollEl.scrollTo({ top: targetTop, left: targetLeft, behavior: 'instant' });
};

const clearStagePreviewTransform = (stageEl: HTMLElement | null) => {
    if (!stageEl) {
        return;
    }
    stageEl.style.removeProperty('transform');
    stageEl.style.removeProperty('transform-origin');
    stageEl.style.removeProperty('will-change');
};

export const useReaderPageZoom = (
    scrollElementRef: RefObject<HTMLDivElement | null>,
    zoomStageRef?: RefObject<HTMLDivElement | null>,
) => {
    const manga = useReaderStore('manga');
    const pageZoomSetting = useReaderSettingsStore('pageZoom');
    const pageZoom = pageZoomSetting.value;

    const [hudZoom, setHudZoom] = useState<number>(pageZoom);
    const [isHudVisible, setIsHudVisible] = useState<boolean>(false);

    const committedZoomRef = useRef<number>(pageZoom);
    const targetZoomRef = useRef<number>(pageZoom);
    const displayZoomRef = useRef<number>(pageZoom);
    const lastHudShownRef = useRef<number>(pageZoom);
    const activeAnchorRef = useRef<ZoomAnchor | null>(null);
    const isGestureActiveRef = useRef<boolean>(false);
    const lastWheelInputMsRef = useRef<number>(0);
    const animRafRef = useRef<number | null>(null);
    const animLastTimeRef = useRef<number>(0);
    const anchorClearTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const persistTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const hudTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const appliedSourceForMangaRef = useRef<number | null>(null);

    committedZoomRef.current = pageZoom;

    const showZoomHud = useCallback((value: number) => {
        const rounded = Math.round(value);
        if (lastHudShownRef.current !== rounded) {
            lastHudShownRef.current = rounded;
            setHudZoom(rounded);
        }
        setIsHudVisible(true);
        clearTimeout(hudTimerRef.current);
        hudTimerRef.current = setTimeout(() => {
            setIsHudVisible(false);
        }, HUD_HIDE_MS);
    }, []);

    const schedulePersist = useCallback((zoomValue: number, immediate: boolean) => {
        clearTimeout(persistTimerRef.current);
        if (immediate) {
            ReaderService.updateSetting('pageZoom', zoomValue, true);
            return;
        }
        persistTimerRef.current = setTimeout(() => {
            ReaderService.updateSetting('pageZoom', zoomValue, true);
        }, COMMIT_PERSIST_DEBOUNCE_MS);
    }, []);

    const commitAnimatedZoom = useCallback(
        (immediatePersist: boolean) => {
            if (animRafRef.current !== null) {
                window.cancelAnimationFrame(animRafRef.current);
                animRafRef.current = null;
            }
            const finalZoom = coerceIn(Math.round(targetZoomRef.current), PAGE_ZOOM.min, PAGE_ZOOM.max);
            targetZoomRef.current = finalZoom;
            displayZoomRef.current = finalZoom;
            isGestureActiveRef.current = false;
            showZoomHud(finalZoom);

            if (finalZoom === committedZoomRef.current) {
                clearStagePreviewTransform(zoomStageRef?.current ?? null);
                activeAnchorRef.current = null;
                return;
            }

            markReaderZoomTransitionActive(ZOOM_GUARD_HOLD_MS);
            clearTimeout(anchorClearTimerRef.current);
            anchorClearTimerRef.current = setTimeout(() => {
                activeAnchorRef.current = null;
            }, ZOOM_GUARD_HOLD_MS);

            // Commit real CSS layout zoom; useLayoutEffect clears GPU transform & restores scrollTop before paint.
            ReaderService.updateSetting('pageZoom', finalZoom, immediatePersist);
            if (!immediatePersist) {
                schedulePersist(finalZoom, false);
            }
        },
        [schedulePersist, showZoomHud, zoomStageRef],
    );

    const startSmoothZoomLoop = useCallback(
        (immediatePersistOnSettle: boolean) => {
            if (animRafRef.current !== null) {
                return;
            }
            animLastTimeRef.current = performance.now();

            const step = (now: number) => {
                const stageEl = zoomStageRef?.current ?? null;
                if (!stageEl) {
                    animRafRef.current = null;
                    commitAnimatedZoom(immediatePersistOnSettle);
                    return;
                }

                const dt = Math.min(0.05, Math.max(0.001, (now - animLastTimeRef.current) / 1000));
                animLastTimeRef.current = now;

                const target = targetZoomRef.current;
                const { current: currentDisplay } = displayZoomRef;
                const alpha = 1 - Math.exp(-ZOOM_EASE_RATE * dt);
                const nextDisplay = currentDisplay + (target - currentDisplay) * alpha;
                displayZoomRef.current = nextDisplay;

                const baseZoom = Math.max(1, committedZoomRef.current);
                const previewScale = nextDisplay / baseZoom;
                stageEl.style.transform = `scale(${previewScale.toFixed(5)})`;

                const roundedHud = Math.round(nextDisplay);
                if (lastHudShownRef.current !== roundedHud) {
                    lastHudShownRef.current = roundedHud;
                    setHudZoom(roundedHud);
                }
                markReaderZoomTransitionActive(ZOOM_GUARD_HOLD_MS);

                const settledValue = Math.abs(target - nextDisplay) < 0.2;
                const wheelQuiet = now - lastWheelInputMsRef.current >= ZOOM_SETTLE_DELAY_MS;
                if (settledValue && wheelQuiet) {
                    animRafRef.current = null;
                    commitAnimatedZoom(immediatePersistOnSettle);
                    return;
                }

                animRafRef.current = window.requestAnimationFrame(step);
            };

            animRafRef.current = window.requestAnimationFrame(step);
        },
        [commitAnimatedZoom, zoomStageRef],
    );

    const applyZoom = useCallback(
        (nextRaw: number, immediateCommit = false) => {
            const next = coerceIn(Math.round(nextRaw), PAGE_ZOOM.min, PAGE_ZOOM.max);
            const scrollEl = scrollElementRef.current;
            const stageEl = zoomStageRef?.current ?? null;

            if (!scrollEl || !stageEl) {
                targetZoomRef.current = next;
                displayZoomRef.current = next;
                showZoomHud(next);
                if (next !== committedZoomRef.current) {
                    ReaderService.updateSetting('pageZoom', next, immediateCommit);
                    if (!immediateCommit) {
                        schedulePersist(next, false);
                    }
                }
                return;
            }

            // Initialize GPU transform origin & anchor once at the start of a zoom gesture (zero layout thrash).
            if (!isGestureActiveRef.current) {
                isGestureActiveRef.current = true;
                displayZoomRef.current = committedZoomRef.current;
                activeAnchorRef.current = captureViewportZoomAnchor(scrollEl);

                const scrollRect = scrollEl.getBoundingClientRect();
                const stageRect = stageEl.getBoundingClientRect();
                const originX = scrollRect.left + scrollRect.width * 0.5 - stageRect.left;
                const originY = scrollRect.top + scrollRect.height * 0.5 - stageRect.top;
                stageEl.style.transformOrigin = `${originX.toFixed(1)}px ${originY.toFixed(1)}px`;
                stageEl.style.willChange = 'transform';
            }

            targetZoomRef.current = next;
            lastWheelInputMsRef.current = performance.now();
            markReaderZoomTransitionActive(ZOOM_GUARD_HOLD_MS);
            showZoomHud(displayZoomRef.current);

            if (next === committedZoomRef.current && Math.abs(displayZoomRef.current - next) < 0.2) {
                commitAnimatedZoom(immediateCommit);
                return;
            }

            startSmoothZoomLoop(immediateCommit);
        },
        [commitAnimatedZoom, schedulePersist, scrollElementRef, showZoomHud, startSmoothZoomLoop, zoomStageRef],
    );

    // Synchronously swap GPU preview transform for crisp real CSS layout before paint (0 flicker, 0 jump).
    useLayoutEffect(() => {
        clearStagePreviewTransform(zoomStageRef?.current ?? null);
        if (!isGestureActiveRef.current) {
            targetZoomRef.current = pageZoom;
            displayZoomRef.current = pageZoom;
        }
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
    }, [pageZoom, scrollElementRef, zoomStageRef]);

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
                targetZoomRef.current = sourceDefault;
                displayZoomRef.current = sourceDefault;
                ReaderService.updateSetting('pageZoom', sourceDefault, false);
            }
        }
    }, [manga, pageZoomSetting.isDefault, pageZoomSetting.value, scrollElementRef]);

    // Intercept Ctrl + Mouse Wheel in window capture phase so neither native scroll nor browser UI zoom leaks through.
    useEffect(() => {
        const onWheel = (event: WheelEvent) => {
            if (!event.ctrlKey) {
                if (isGestureActiveRef.current) {
                    // User released Ctrl and started normal scrolling: commit cleanly immediately.
                    commitAnimatedZoom(false);
                    clearReaderZoomTransition();
                } else if (activeAnchorRef.current) {
                    activeAnchorRef.current = null;
                    clearTimeout(anchorClearTimerRef.current);
                    clearReaderZoomTransition();
                }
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

            const baseTarget = isGestureActiveRef.current ? targetZoomRef.current : committedZoomRef.current;
            // Fine smooth steps for trackpad pinch/scroll; crisp proportional steps for mouse wheel notches.
            const isFineTrackpad = event.deltaMode === 0 && Math.abs(event.deltaY) < 40;
            const rawStep = isFineTrackpad
                ? coerceIn(-event.deltaY * 0.4, -12, 12)
                : (event.deltaY < 0 ? 1 : -1) * Math.max(5, Math.round((baseTarget * 0.09) / 5) * 5);

            applyZoom(baseTarget + rawStep, false);
        };

        window.addEventListener('wheel', onWheel, { passive: false, capture: true });
        return () => {
            window.removeEventListener('wheel', onWheel, true);
        };
    }, [scrollElementRef, applyZoom, commitAnimatedZoom]);

    // Intercept Ctrl + 0 to smoothly animate reader page zoom back to 100%.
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
            if (animRafRef.current !== null) {
                window.cancelAnimationFrame(animRafRef.current);
                animRafRef.current = null;
            }
            clearStagePreviewTransform(zoomStageRef?.current ?? null);
            clearTimeout(persistTimerRef.current);
            clearTimeout(hudTimerRef.current);
            clearTimeout(anchorClearTimerRef.current);
            clearReaderZoomTransition();
        },
        [zoomStageRef],
    );

    return { hudZoom, isHudVisible, applyZoom };
};
