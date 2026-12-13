import assert from 'node:assert/strict';
import test from 'node:test';
import { SourceChecks } from '@/features/cloudflare/SourceChecks.ts';

test('keeps checking after navigating away, skips offline sites and leaves manual checks visible', async () => {
    const store = new SourceChecks();
    const calls = [];
    let active = 0;
    const unsubscribe = store.subscribe(() => {});
    const scan = store.start(['offline', 'manual', 'invalid', 'ok', 'ok'], async (id) => {
        calls.push(id);
        assert.equal(++active, 1);
        await Promise.resolve();
        active--;
        if (id === 'offline') throw Error('offline');
        return { status: { manual: 'CLOUDFLARE_REQUIRED', invalid: 'UNSUPPORTED', ok: 'OK' }[id] };
    });
    unsubscribe();
    await store.start(['duplicate'], async () => assert.fail());
    await scan;
    assert.deepEqual(calls, ['offline', 'manual', 'invalid', 'ok']);
    assert.deepEqual(store.snapshot().scanProgress, { done: 4, total: 4 });
    assert.equal(store.snapshot().checkStates.manual.result.status, 'CLOUDFLARE_REQUIRED');
    assert.equal(store.snapshot().checkStates.offline.error, 'offline');
    assert.equal(store.snapshot().checkStates.ok.result.status, 'OK');
    await store.check('manual', async () => ({ status: 'OK' }));
    assert.equal(store.snapshot().checkStates.manual.result.status, 'OK');
});

test('stop interrupts a hung request and late responses cannot replace a newer run', async () => {
    const store = new SourceChecks();
    let finish;
    let signal;
    const scan = store.start(['a', 'b'], (id, s) => {
        signal = s;
        return new Promise((resolve) => {
            finish = resolve;
        });
    });
    store.stop();
    assert.ok(signal.aborted);
    await scan;
    assert.equal(store.snapshot().checkStates.b, undefined);
    assert.equal(store.snapshot().checkStates.a.checking, false);
    await store.start(['a'], async () => ({ status: 'OK' }));
    finish({ status: 'ERROR' });
    await Promise.resolve();
    assert.equal(store.snapshot().checkStates.a.result.status, 'OK');
});

test('timeout works even when transport ignores abort and reset clears state', async () => {
    const store = new SourceChecks();
    const timer = setTimeout(() => {}, 1000);
    try {
        await store.check('hung', () => new Promise(() => {}), 10);
        assert.ok(store.snapshot().checkStates.hung.error);
        const scan = store.start(['hung', 'b'], () => new Promise(() => {}));
        store.reset();
        await scan;
        assert.deepEqual(store.snapshot().checkStates, {});
        assert.equal(store.snapshot().isScanningAll, false);
    } finally {
        clearTimeout(timer);
    }
});
