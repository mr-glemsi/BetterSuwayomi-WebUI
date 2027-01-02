/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export interface BoxRect {
    top: number;
    left: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
}

export interface ScrollContainerMetrics {
    rect: BoxRect;
    scrollTop: number;
    scrollLeft: number;
    scrollHeight: number;
    scrollWidth: number;
    clientHeight: number;
    clientWidth: number;
}

export interface CandidateElementRect<T = HTMLElement> {
    element: T;
    rect: BoxRect;
}

export interface ViewportZoomAnchor<T = HTMLElement> {
    element: T | null;
    relY: number;
    relX: number;
    viewportOffsetY: number;
    viewportOffsetX: number;
    fallbackRatioY: number;
    fallbackRatioX: number;
}

const clamp = (value: number, min: number, max: number): number => {
    if (max < min) {
        return min;
    }
    return Math.min(max, Math.max(min, value));
};

/**
 * Captures the exact scene point currently centered in the scroll viewport (or the nearest
 * visible edge if viewport center lands in a gap between pages) so repeated zoom in/out steps
 * can restore the exact same scene with zero cumulative drift.
 */
export const computeViewportZoomAnchor = <T>(
    scroll: ScrollContainerMetrics,
    candidates: readonly CandidateElementRect<T>[],
): ViewportZoomAnchor<T> => {
    const viewportCenterY = scroll.rect.top + scroll.rect.height * 0.5;
    const viewportCenterX = scroll.rect.left + scroll.rect.width * 0.5;

    let best: CandidateElementRect<T> | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const candidate of candidates) {
        const { rect } = candidate;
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
            best = candidate;
            if (dist === 0) {
                break;
            }
        }
    }

    let relY = 0.5;
    let relX = 0.5;
    let viewportOffsetY = scroll.rect.height * 0.5;
    let viewportOffsetX = scroll.rect.width * 0.5;

    if (best) {
        const { rect } = best;
        if (viewportCenterY < rect.top) {
            relY = 0;
            viewportOffsetY = rect.top - scroll.rect.top;
        } else if (viewportCenterY > rect.bottom) {
            relY = 1;
            viewportOffsetY = rect.bottom - scroll.rect.top;
        } else {
            relY = clamp((viewportCenterY - rect.top) / Math.max(1, rect.height), 0, 1);
            viewportOffsetY = scroll.rect.height * 0.5;
        }

        if (viewportCenterX < rect.left) {
            relX = 0;
            viewportOffsetX = rect.left - scroll.rect.left;
        } else if (viewportCenterX > rect.right) {
            relX = 1;
            viewportOffsetX = rect.right - scroll.rect.left;
        } else {
            relX = clamp((viewportCenterX - rect.left) / Math.max(1, rect.width), 0, 1);
            viewportOffsetX = scroll.rect.width * 0.5;
        }
    }

    const fallbackRatioY =
        scroll.scrollHeight > 0 ? (scroll.scrollTop + scroll.clientHeight * 0.5) / scroll.scrollHeight : 0;
    const fallbackRatioX =
        scroll.scrollWidth > 0 ? (scroll.scrollLeft + scroll.clientWidth * 0.5) / scroll.scrollWidth : 0.5;

    return {
        element: best?.element ?? null,
        relY,
        relX,
        viewportOffsetY,
        viewportOffsetX,
        fallbackRatioY,
        fallbackRatioX,
    };
};

/**
 * Computes the exact scrollTop/scrollLeft needed after a zoom layout change to keep the
 * captured scene point pinned at its original screen pixel.
 */
export const computeRestoredScrollPosition = <T>(
    scroll: ScrollContainerMetrics,
    anchor: ViewportZoomAnchor<T>,
    currentElementRect: BoxRect | null,
): { top: number; left: number } => {
    const maxScrollTop = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
    const maxScrollLeft = Math.max(0, scroll.scrollWidth - scroll.clientWidth);

    if (currentElementRect && currentElementRect.height >= 20 && currentElementRect.width >= 20) {
        const elTopInScroll = currentElementRect.top - scroll.rect.top + scroll.scrollTop;
        const targetTop = clamp(
            Math.round(elTopInScroll + anchor.relY * currentElementRect.height - anchor.viewportOffsetY),
            0,
            maxScrollTop,
        );
        let targetLeft = 0;
        if (maxScrollLeft > 2) {
            const elLeftInScroll = currentElementRect.left - scroll.rect.left + scroll.scrollLeft;
            targetLeft = clamp(
                Math.round(elLeftInScroll + anchor.relX * currentElementRect.width - anchor.viewportOffsetX),
                0,
                maxScrollLeft,
            );
        }
        return { top: targetTop, left: targetLeft };
    }

    const targetTop = clamp(
        Math.round(anchor.fallbackRatioY * scroll.scrollHeight - scroll.clientHeight * 0.5),
        0,
        maxScrollTop,
    );
    const targetLeft =
        maxScrollLeft > 2
            ? clamp(Math.round(anchor.fallbackRatioX * scroll.scrollWidth - scroll.clientWidth * 0.5), 0, maxScrollLeft)
            : 0;
    return { top: targetTop, left: targetLeft };
};

export type ScrollDirectionSign = -1 | 0 | 1;

/**
 * Decides whether an infinite-scroll chapter transition is allowed for a boundary trigger.
 * Blocks all transitions while zooming or before a real non-Ctrl scroll in the matching direction.
 */
export const shouldAllowInfiniteScrollChapterTransition = (params: {
    direction: 'previous' | 'next';
    isZoomTransitionActive: boolean;
    isZoomChapterLockActive: boolean;
    lastUserScrollDirection: ScrollDirectionSign;
}): boolean => {
    if (params.isZoomTransitionActive || params.isZoomChapterLockActive) {
        return false;
    }
    if (params.direction === 'previous' && params.lastUserScrollDirection > 0) {
        return false;
    }
    if (params.direction === 'next' && params.lastUserScrollDirection < 0) {
        return false;
    }
    return true;
};
