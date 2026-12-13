/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { loadSources, mergeSources } from '@/features/browse/discover/Discovery.ts';

test('interleaves pages, removes repeated titles and respects hidden library entries', () => {
    const a = [
        { id: 1, title: 'Series One!' },
        { id: 2, title: 'Series Two' },
        { id: 3, title: 'Read', inLibrary: true },
    ];
    const b = [{ id: 4, title: 'Another' }, { id: 5, title: 'series one' }, a[0]];
    assert.deepEqual(mergeSources([a, b], true), [a[0], b[0], a[1]]);
    assert.deepEqual(mergeSources([a, b], false), [a[0], b[0], a[1], a[2]]);
});

test('runs at most two sources and stops queuing when cancelled', async () => {
    const controller = new AbortController();
    const started = [];
    let active = 0;
    let peak = 0;
    await loadSources([1, 2, 3, 4, 5], controller.signal, async (item) => {
        started.push(item);
        active += 1;
        peak = Math.max(peak, active);
        await Promise.resolve();
        if (item === 1) {
            controller.abort();
        }
        active -= 1;
    });
    assert.equal(peak, 2);
    assert.deepEqual(started, [1, 2]);
});

test('hides copies even when the library source finishes last', () => {
    const copy = { id: 5, title: 'Tower-of God' };
    const owned = { id: 7, title: 'Tower of God', inLibrary: true };
    assert.deepEqual(mergeSources([[copy], [owned]], true), []);
    assert.deepEqual(mergeSources([[copy], [owned]], false), [copy]);
});

import { appendPage, nextBatch, orderedMangas, loadFeed, saveFeed } from '@/features/browse/discover/FeedStorage.ts';

test('new pages append in completion order, including across navigation, without resetting cursors', async () => {
    const page = (...ids) => ({ mangas: ids.map((id) => ({ id, title: String(id) })), hasNextPage: true });
    const first = appendPage(undefined, 1, page(1, 2), 1);
    const second = appendPage(undefined, 1, page(3, 4), 2);
    const third = appendPage(first, 2, page(2, 5, 6), 3);
    await saveFeed('popular/1', third);
    const saved = await loadFeed('popular/1');
    assert.equal(saved.next, 3);
    assert.equal(await loadFeed('latest/1'), undefined);
    assert.deepEqual(
        orderedMangas({ b: second, a: saved }).map((m) => m.id),
        [1, 2, 3, 4, 5, 6],
    );
    assert.equal(appendPage(saved, 3, page(5, 6), 4).hasMore, false);
    assert.deepEqual(
        orderedMangas({ a: appendPage(saved, 1, page(7), 5) }).map((m) => m.id),
        [7],
    );
});

test('scrolling rotates through two sources at a time and leaves retries manual', () => {
    const sources = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }));
    const feeds = {
        a: { next: 3, hasMore: true },
        b: { hasMore: false },
        c: { error: 'offline' },
        d: { next: 2, hasMore: true },
    };
    assert.deepEqual(
        nextBatch(sources, feeds).map((s) => s.id),
        ['e', 'f'],
    );
    assert.deepEqual(
        nextBatch(sources.slice(0, 4), feeds).map((s) => s.id),
        ['d', 'a'],
    );
});
