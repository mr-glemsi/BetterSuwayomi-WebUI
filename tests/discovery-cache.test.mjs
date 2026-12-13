import assert from 'node:assert/strict';
import test from 'node:test';
import { DiscoveryCache } from '@/lib/storage/DiscoveryCache.ts';

const first = { source: '1', type: 'POPULAR', page: 1 };
const next = { ...first, page: 2 };
test('page cache separates feeds and refreshes and expires sequences together', async () => {
    let now = 0;
    const cache = new DiscoveryCache(() => now);
    let requests = 0;
    const read = (input, refresh = false) =>
        cache.load(input, refresh, new AbortController().signal, async () => ++requests);
    assert.equal(await read(first), 1);
    assert.equal(await read(next), 2);
    assert.equal(await read(next), 2);
    assert.equal(await read({ ...first, type: 'LATEST' }), 3);
    assert.equal(await read({ ...first, source: '12' }), 4);
    assert.equal(await read(first, true), 5);
    assert.equal(await read(next), 6);
    cache.clear('1');
    assert.equal(await read({ ...first, source: '12' }), 4);
    assert.equal(await read(next), 7);
    now = 300000;
    assert.equal(await read(next), 8);
    cache.clear();
    assert.equal(await read(next), 9);
});

test('old requests, errors and cancellation never repopulate cleared pages', async () => {
    const cache = new DiscoveryCache();
    const controller = new AbortController();
    const pending = cache.load(first, false, controller.signal, async () => 'old');
    cache.clear();
    await pending;
    await assert.rejects(
        cache.load(first, false, controller.signal, async () => {
            throw Error('offline');
        }),
        /offline/,
    );
    const cancelled = cache.load(first, false, controller.signal, async () => 'cancelled');
    controller.abort();
    await assert.rejects(cancelled, { name: 'AbortError' });
    assert.equal(await cache.load(first, false, new AbortController().signal, async () => 'new'), 'new');
});
