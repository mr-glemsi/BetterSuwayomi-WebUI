import assert from 'node:assert/strict';
import test from 'node:test';
import {
    SourceChecks,
    getPrimaryErrorMessage,
    isCloudflareErrorMessage,
    isRetryableErrorMessage,
} from '@/features/cloudflare/SourceChecks.ts';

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

test('start uses at least the default 60s check timeout instead of prematurely aborting at 20s', async () => {
    const store = new SourceChecks();
    const seenTimeouts = [];
    const originalCheck = store.check.bind(store);
    store.check = (id, request, timeoutMs, batch) => {
        seenTimeouts.push(timeoutMs);
        return originalCheck(id, request, timeoutMs, batch);
    };

    await store.start(['slow-source'], async () => ({ status: 'OK' }), 2);

    assert.equal(seenTimeouts.length, 1);
    assert.ok(
        seenTimeouts[0] === undefined || seenTimeouts[0] >= 60000,
        `expected start() check timeout >= 60000ms, got ${seenTimeouts[0]}`,
    );
});

test('start automatically retries transient Connection reset and timeout errors sequentially while skipping permanent errors and Cloudflare Required', async () => {
    const store = new SourceChecks();
    const attempts = new Map();
    const bump = (id) => {
        const count = (attempts.get(id) ?? 0) + 1;
        attempts.set(id, count);
        return count;
    };

    await store.start(
        ['reset-site', 'timeout-site', 'not-found', 'cf-site', 'always-reset'],
        async (id) => {
            const attempt = bump(id);
            if (id === 'reset-site') {
                return attempt < 4
                    ? { status: 'ERROR', message: 'Connection reset' }
                    : { status: 'OK', hasClearanceCookie: false };
            }
            if (id === 'timeout-site') {
                if (attempt < 3) {
                    throw new Error('The operation timed out.');
                }
                return { status: 'OK', hasClearanceCookie: false };
            }
            if (id === 'not-found') {
                return { status: 'ERROR', message: 'HTTP 404 Not Found', httpCode: 404 };
            }
            if (id === 'cf-site') {
                return { status: 'CLOUDFLARE_REQUIRED', message: 'Cloudflare verification required (HTTP 403)' };
            }
            return { status: 'ERROR', message: 'Connection reset' };
        },
        2,
        { retryErrorRounds: 3, retryDelayMs: 5 },
    );

    const { checkStates, isScanningAll } = store.snapshot();
    assert.equal(isScanningAll, false);
    assert.equal(checkStates['reset-site'].result.status, 'OK');
    assert.equal(attempts.get('reset-site'), 4);
    assert.equal(checkStates['timeout-site'].result.status, 'OK');
    assert.equal(attempts.get('timeout-site'), 3);
    assert.equal(checkStates['not-found'].result.status, 'ERROR');
    assert.equal(attempts.get('not-found'), 1);
    assert.equal(checkStates['cf-site'].result.status, 'CLOUDFLARE_REQUIRED');
    assert.equal(attempts.get('cf-site'), 1);
    assert.equal(checkStates['always-reset'].result.status, 'ERROR');
    assert.equal(attempts.get('always-reset'), 4);
});

test('single check retries transient reset errors when maxRetries is set and stops cleanly when aborted', async () => {
    const store = new SourceChecks();
    let attempts = 0;

    await store.check(
        'single-flaky',
        async () => {
            attempts += 1;
            return attempts < 3
                ? { status: 'ERROR', message: 'Connection reset' }
                : { status: 'OK', hasClearanceCookie: false };
        },
        5000,
        undefined,
        { maxRetries: 2, retryDelayMs: 5 },
    );

    assert.equal(attempts, 3);
    assert.equal(store.snapshot().checkStates['single-flaky'].checking, false);
    assert.equal(store.snapshot().checkStates['single-flaky'].result.status, 'OK');

    let stoppedAttempts = 0;
    const scan = store.start(
        ['backoff-site'],
        async () => {
            stoppedAttempts += 1;
            return { status: 'ERROR', message: 'Connection reset' };
        },
        1,
        { retryErrorRounds: 3, retryDelayMs: 5000 },
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    store.stop();
    await scan;

    assert.equal(stoppedAttempts, 1);
    assert.equal(store.snapshot().isScanningAll, false);
    assert.equal(store.snapshot().retryState, null);
});

test('classifies Cloudflare verification errors separately from retryable transient errors', () => {
    assert.equal(
        isCloudflareErrorMessage('Cloudflare verification required. Open in WebView: https://example.com'),
        true,
    );
    assert.equal(isCloudflareErrorMessage('Cloudflare verification failed (Turnstile). Open in WebView'), true);
    assert.equal(isCloudflareErrorMessage('Connection reset'), false);

    // Regression: GraphQL network errors include `CloudflareInterceptor.intercept` in their Java stack trace.
    const connectionResetWithStack =
        'Exception while fetching data (/fetchSourceManga) : Connection reset\r\n\r\n' +
        'java.io.IOException: Connection reset\n' +
        '\tat eu.kanade.tachiyomi.network.interceptor.CloudflareInterceptor.intercept(CloudflareInterceptor.kt:57)';
    assert.equal(getPrimaryErrorMessage(connectionResetWithStack), 'Connection reset');
    assert.equal(isCloudflareErrorMessage(connectionResetWithStack), false);
    assert.equal(isRetryableErrorMessage(connectionResetWithStack), true);

    const realCloudflareWithStack =
        'Exception while fetching data (/fetchSourceManga) : Cloudflare verification required. Open in WebView: https://example.com\r\n\r\n' +
        'eu.kanade.tachiyomi.network.interceptor.CloudflareChallengeException';
    assert.equal(isCloudflareErrorMessage(realCloudflareWithStack), true);
    assert.equal(isRetryableErrorMessage(realCloudflareWithStack), false);

    assert.equal(isRetryableErrorMessage('Connection reset'), true);
    assert.equal(isRetryableErrorMessage('The operation timed out.'), true);
    assert.equal(isRetryableErrorMessage('HTTP error 503'), true);
    assert.equal(isRetryableErrorMessage('Cloudflare verification required. Open in WebView'), false);
    assert.equal(isRetryableErrorMessage('HTTP error 404'), false);
    assert.equal(isRetryableErrorMessage('UnknownHostException: example.invalid'), false);
});
