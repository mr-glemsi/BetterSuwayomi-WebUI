import test from 'node:test';
import assert from 'node:assert/strict';
import {
    computeRestoredScrollPosition,
    computeViewportZoomAnchor,
    shouldAllowInfiniteScrollChapterTransition,
} from '../src/features/reader/viewer/hooks/ReaderZoomAnchor.ts';

const makeChapterLayout = (pageHeightsAt100, zoomPercent, scrollTop, viewportHeight = 1000, gap = 8) => {
    const scale = zoomPercent / 100;
    const width = Math.round(900 * scale);
    const viewportWidth = 1400;
    let cursorY = 0;
    const candidates = pageHeightsAt100.map((h100, idx) => {
        if (idx > 0) {
            cursorY += gap;
        }
        const height = Math.round(h100 * scale);
        const topInScroll = cursorY;
        cursorY += height;
        const leftInScroll = Math.max(0, Math.round((viewportWidth - width) / 2));
        return {
            element: `page-${idx}`,
            topInScroll,
            height,
            rect: {
                top: topInScroll - scrollTop,
                bottom: topInScroll + height - scrollTop,
                left: leftInScroll,
                right: leftInScroll + width,
                width,
                height,
            },
        };
    });

    const scrollHeight = cursorY;
    const scroll = {
        rect: { top: 0, left: 0, right: viewportWidth, bottom: viewportHeight, width: viewportWidth, height: viewportHeight },
        scrollTop,
        scrollLeft: 0,
        scrollHeight,
        scrollWidth: Math.max(viewportWidth, width),
        clientHeight: viewportHeight,
        clientWidth: viewportWidth,
    };

    return { scroll, candidates };
};

test('repeated zoom in and out from middle page keeps exact scene point with zero cumulative drift', () => {
    const pages = Array.from({ length: 20 }, () => 1400);
    // Start at page 8, mid-scene
    const initialScrollTop = 8 * (1400 + 8) + 320;
    const startLayout = makeChapterLayout(pages, 100, initialScrollTop);
    const anchor = computeViewportZoomAnchor(startLayout.scroll, startLayout.candidates);

    assert.equal(anchor.element, 'page-8');
    const initialCenterOnPage = initialScrollTop + 500 - startLayout.candidates[8].topInScroll;
    const expectedRelY = initialCenterOnPage / 1400;
    assert.ok(Math.abs(anchor.relY - expectedRelY) < 1e-6);

    let scrollTop = initialScrollTop;
    const steps = [110, 120, 140, 175, 200, 160, 130, 100, 80, 60, 50, 75, 100];
    for (const zoom of steps) {
        // Simulate browser clamping scrollTop when chapter shrinks before layoutEffect restores
        const tempLayout = makeChapterLayout(pages, zoom, 0);
        const clampedBeforeRestore = Math.min(scrollTop, Math.max(0, tempLayout.scroll.scrollHeight - 1000));
        const postLayout = makeChapterLayout(pages, zoom, clampedBeforeRestore);
        const anchoredCand = postLayout.candidates.find((c) => c.element === anchor.element);
        const restored = computeRestoredScrollPosition(postLayout.scroll, anchor, anchoredCand.rect);
        scrollTop = restored.top;

        // Verify the exact anchored scene point stays dead-center at viewport y=500
        const verifyLayout = makeChapterLayout(pages, zoom, scrollTop);
        const page = verifyLayout.candidates[8];
        const anchoredScreenY = page.rect.top + anchor.relY * page.rect.height;
        assert.ok(Math.abs(anchoredScreenY - 500) <= 1, `zoom ${zoom}% drifted: screenY=${anchoredScreenY}`);
    }

    assert.ok(Math.abs(scrollTop - initialScrollTop) <= 1, `final scrollTop ${scrollTop} != ${initialScrollTop}`);
});

test('zooming out near chapter start clamps to 0 without losing original anchor when zooming back in', () => {
    const pages = Array.from({ length: 10 }, () => 1400);
    const initialScrollTop = 120; // near top of page 0
    const startLayout = makeChapterLayout(pages, 100, initialScrollTop);
    const anchor = computeViewportZoomAnchor(startLayout.scroll, startLayout.candidates);
    assert.equal(anchor.element, 'page-0');

    // Zoom out to 50% -> clamps cleanly to scrollTop = 0
    const layout50 = makeChapterLayout(pages, 50, 0);
    const res50 = computeRestoredScrollPosition(layout50.scroll, anchor, layout50.candidates[0].rect);
    assert.equal(res50.top, 0);

    // Zoom back in to 100% using the SAME session anchor -> returns to exact 120px, zero downward drift
    const layout100 = makeChapterLayout(pages, 100, res50.top);
    const res100 = computeRestoredScrollPosition(layout100.scroll, anchor, layout100.candidates[0].rect);
    assert.ok(Math.abs(res100.top - initialScrollTop) <= 1, `expected ~120, got ${res100.top}`);
});

test('zooming out near chapter end clamps safely and returns to exact scene on zoom back in', () => {
    const pages = Array.from({ length: 10 }, () => 1400);
    const fullLayout = makeChapterLayout(pages, 100, 0);
    const max100 = fullLayout.scroll.scrollHeight - 1000;
    const initialScrollTop = max100 - 150; // near bottom of last page
    const startLayout = makeChapterLayout(pages, 100, initialScrollTop);
    const anchor = computeViewportZoomAnchor(startLayout.scroll, startLayout.candidates);
    assert.equal(anchor.element, 'page-9');

    // Zoom out to 50% (browser shrinks scrollHeight and clamps scrollTop)
    const layout50 = makeChapterLayout(pages, 50, 0);
    const max50 = layout50.scroll.scrollHeight - 1000;
    const layout50Clamped = makeChapterLayout(pages, 50, max50);
    const res50 = computeRestoredScrollPosition(layout50Clamped.scroll, anchor, layout50Clamped.candidates[9].rect);
    assert.ok(res50.top >= 0 && res50.top <= max50);

    // Zoom back to 100% with same anchor -> returns to exact original scrollTop
    const layout100 = makeChapterLayout(pages, 100, res50.top);
    const res100 = computeRestoredScrollPosition(layout100.scroll, anchor, layout100.candidates[9].rect);
    assert.ok(Math.abs(res100.top - initialScrollTop) <= 1, `expected ~${initialScrollTop}, got ${res100.top}`);
});

test('anchor captured when viewport center is in a page gap preserves exact edge pixel with zero jump', () => {
    const pages = [1000, 1000];
    // Gap is at y = 1000..1040; viewport center at y = 1020 -> scrollTop = 520
    const layout = makeChapterLayout(pages, 100, 520, 1000, 40);
    const anchor = computeViewportZoomAnchor(layout.scroll, layout.candidates);
    const matched = layout.candidates.find((c) => c.element === anchor.element);
    const restoredSameZoom = computeRestoredScrollPosition(layout.scroll, anchor, matched.rect);
    assert.equal(restoredSameZoom.top, 520);
});

test('infinite scroll chapter transition is blocked during zoom, after zoom until real scroll, and on opposite scroll direction', () => {
    // Blocked while transition active
    assert.equal(
        shouldAllowInfiniteScrollChapterTransition({
            direction: 'next',
            isZoomTransitionActive: true,
            isZoomChapterLockActive: true,
            lastUserScrollDirection: 1,
        }),
        false,
    );

    // Blocked after zoom settles while chapter lock is still held (no non-Ctrl scroll yet)
    assert.equal(
        shouldAllowInfiniteScrollChapterTransition({
            direction: 'previous',
            isZoomTransitionActive: false,
            isZoomChapterLockActive: true,
            lastUserScrollDirection: 0,
        }),
        false,
    );

    // Blocked if user zoomed out at page 1 (scrollTop=0), unlocked by scrolling DOWN
    assert.equal(
        shouldAllowInfiniteScrollChapterTransition({
            direction: 'previous',
            isZoomTransitionActive: false,
            isZoomChapterLockActive: false,
            lastUserScrollDirection: 1,
        }),
        false,
    );

    // Blocked if user zoomed out at last page (scrollTop=max), unlocked by scrolling UP
    assert.equal(
        shouldAllowInfiniteScrollChapterTransition({
            direction: 'next',
            isZoomTransitionActive: false,
            isZoomChapterLockActive: false,
            lastUserScrollDirection: -1,
        }),
        false,
    );

    // Allowed when unlocked and user scrolls in matching direction
    assert.equal(
        shouldAllowInfiniteScrollChapterTransition({
            direction: 'next',
            isZoomTransitionActive: false,
            isZoomChapterLockActive: false,
            lastUserScrollDirection: 1,
        }),
        true,
    );
    assert.equal(
        shouldAllowInfiniteScrollChapterTransition({
            direction: 'previous',
            isZoomTransitionActive: false,
            isZoomChapterLockActive: false,
            lastUserScrollDirection: -1,
        }),
        true,
    );
});
