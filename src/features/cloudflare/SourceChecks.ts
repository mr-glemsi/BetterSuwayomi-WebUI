/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { CheckSourceCloudflareStatusQuery } from '@/lib/graphql/generated/graphql.ts';
import { SourceCloudflareStatus } from '@/lib/graphql/generated/graphql-base.types.ts';

type CheckResult = CheckSourceCloudflareStatusQuery['checkSourceCloudflareStatus'];

export type SourceCheckState = {
    checking: boolean;
    result?: CheckResult;
    error?: string;
};

const CLOUDFLARE_SCAN_CACHE_PREFIX = 'suwayomi_cloudflare_scan_cache';
const DEFAULT_CHECK_TIMEOUT_MS = 60000;
const DEFAULT_RETRY_DELAY_MS = 1500;
const MAX_RETRY_DELAY_MS = 6000;

const TRANSIENT_ERROR_PATTERN =
    /connection reset|timed out|timeout|econnreset|econnrefused|etimedout|socket|eof|broken pipe|unexpected end of stream|network|failed to fetch|load failed|protocol|stream|ssl|tls|502|503|504|520|521|522|523|524/i;
const PERMANENT_ERROR_PATTERN =
    /sslpeerunverified|certificate|certpath|unknownhost|not an http source|invalid source url/i;
const CLOUDFLARE_ERROR_PATTERN =
    /cloudflare|cf[-_ ]?mitigated|just a moment|attention required|turnstile|verify you are human|open in webview|ddos-guard/i;
const NON_RETRYABLE_HTTP_PATTERN = /\bhttp(?:\s+error)?\s*(400|401|403|404|410|451)\b/i;
const RETRYABLE_HTTP_PATTERN = /\bhttp(?:\s+error)?\s*(408|429|500|502|503|504|520|521|522|523|524)\b/i;
const RETRYABLE_HTTP_CODES = new Set([408, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);
const GRAPHQL_DATA_FETCH_PREFIX = /^.*Exception while fetching data \([^)]*\)\s*:\s*/i;

/**
 * Extracts only the primary error headline before any appended Java/GraphQL stack trace
 * so stack frames like `CloudflareInterceptor.intercept` never cause false-positive matches.
 */
export const getPrimaryErrorMessage = (message?: string | null): string => {
    if (!message) {
        return '';
    }
    const beforeStack = message.split(/\r?\n\r?\n|\r?\n\s*at\s+/)[0] ?? message;
    const firstLine = beforeStack.split(/\r?\n/)[0] ?? beforeStack;
    return firstLine.replace(GRAPHQL_DATA_FETCH_PREFIX, '').trim();
};

export const isCloudflareErrorMessage = (message?: string | null): boolean => {
    const primary = getPrimaryErrorMessage(message);
    return Boolean(primary && CLOUDFLARE_ERROR_PATTERN.test(primary));
};

export const isRetryableErrorMessage = (message?: string | null): boolean => {
    const primary = getPrimaryErrorMessage(message);
    if (!primary) {
        return false;
    }
    if (
        CLOUDFLARE_ERROR_PATTERN.test(primary) ||
        PERMANENT_ERROR_PATTERN.test(primary) ||
        NON_RETRYABLE_HTTP_PATTERN.test(primary)
    ) {
        return false;
    }
    return TRANSIENT_ERROR_PATTERN.test(primary) || RETRYABLE_HTTP_PATTERN.test(primary);
};

export const isRetryableSourceCheckError = (state?: SourceCheckState): boolean => {
    if (!state || state.checking) {
        return false;
    }
    if (state.error) {
        return isRetryableErrorMessage(state.error);
    }
    if (!state.result || state.result.status !== 'ERROR') {
        return false;
    }
    const { httpCode, message } = state.result;
    if (typeof httpCode === 'number') {
        return RETRYABLE_HTTP_CODES.has(httpCode);
    }
    if (!message) {
        return true;
    }
    return isRetryableErrorMessage(message);
};

export const waitWithSignal = (delayMs: number, signal?: AbortSignal): Promise<boolean> => {
    if (delayMs <= 0) {
        return Promise.resolve(!signal?.aborted);
    }
    if (signal?.aborted) {
        return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
        const cleanup = new AbortController();
        const timer = setTimeout(() => {
            cleanup.abort();
            resolve(true);
        }, delayMs);
        signal?.addEventListener(
            'abort',
            () => {
                clearTimeout(timer);
                resolve(false);
            },
            { once: true, signal: cleanup.signal },
        );
    });
};

const getScanCacheKey = (scope: string): string =>
    scope ? `${CLOUDFLARE_SCAN_CACHE_PREFIX}:${scope}` : CLOUDFLARE_SCAN_CACHE_PREFIX;

const loadCachedScanStates = (scope: string): Record<string, SourceCheckState> => {
    try {
        if (typeof window === 'undefined') {
            return {};
        }
        const raw = window.localStorage.getItem(getScanCacheKey(scope));
        if (!raw) {
            return {};
        }
        const parsed = JSON.parse(raw) as Record<string, Partial<SourceCheckState>>;
        return Object.fromEntries(
            Object.entries(parsed).map(([sourceId, state]) => [
                sourceId,
                {
                    checking: false,
                    result: state?.result,
                    error: state?.error,
                },
            ]),
        );
    } catch {
        return {};
    }
};

type Check = (id: string, signal: AbortSignal) => Promise<CheckResult>;
export type CheckOptions = {
    maxRetries?: number;
    retryDelayMs?: number;
};
export type StartScanOptions = {
    timeoutMs?: number;
    retryErrorRounds?: number;
    retryDelayMs?: number;
};
type Snapshot = {
    checkStates: Record<string, SourceCheckState>;
    isScanningAll: boolean;
    scanProgress: { done: number; total: number };
    retryState: { round: number; maxRounds: number } | null;
};

export class SourceChecks {
    private listeners = new Set<() => void>();
    private active = new Map<string, AbortController>();
    private run?: AbortController;
    private scope = '';
    private state: Snapshot = {
        checkStates: loadCachedScanStates(''),
        isScanningAll: false,
        scanProgress: { done: 0, total: 0 },
        retryState: null,
    };

    public snapshot = () => this.state;

    public setScope(scope: string) {
        if (this.scope === scope) {
            return;
        }
        this.stop();
        this.active.forEach((controller) => controller.abort());
        this.active.clear();
        this.scope = scope;
        this.publish({
            checkStates: loadCachedScanStates(scope),
            scanProgress: { done: 0, total: 0 },
            retryState: null,
        });
    }

    public subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    private publish(change: Partial<Snapshot>) {
        this.state = { ...this.state, ...change };
        this.listeners.forEach((listener) => listener());
    }

    private update(id: string, value: SourceCheckState) {
        const checkStates = { ...this.state.checkStates, [id]: value };
        this.publish({ checkStates });
        if (!value.checking) {
            try {
                window.localStorage.setItem(getScanCacheKey(this.scope), JSON.stringify(checkStates));
            } catch {
                // Background checks also work without persistent browser storage.
            }
        }
    }

    public async check(
        id: string,
        request: Check,
        timeoutMs = DEFAULT_CHECK_TIMEOUT_MS,
        batch?: AbortSignal,
        options?: CheckOptions,
    ) {
        this.active.get(id)?.abort();
        const controller = new AbortController();
        this.active.set(id, controller);
        const previous = this.state.checkStates[id];
        const maxRetries = Math.max(0, options?.maxRetries ?? 0);
        const baseRetryDelayMs = Math.max(0, options?.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
        const cancelSignal = batch ? AbortSignal.any([controller.signal, batch]) : controller.signal;
        this.update(id, { ...previous, checking: true });

        try {
            let attempt = 0;
            while (attempt <= maxRetries) {
                const signal = AbortSignal.any([
                    controller.signal,
                    AbortSignal.timeout(timeoutMs),
                    ...(batch ? [batch] : []),
                ]);
                let rejectAbort: (reason: unknown) => void;
                const aborted = new Promise<never>((_, reject) => {
                    rejectAbort = reject;
                });
                const onAbort = () => rejectAbort(signal.reason);
                signal.addEventListener('abort', onAbort, { once: true });

                let nextState: SourceCheckState;
                try {
                    signal.throwIfAborted();
                    // Sequential per-source retry attempts must await each attempt before deciding to retry.
                    // oxlint-disable-next-line no-await-in-loop
                    const result = await Promise.race([request(id, signal), aborted]);
                    signal.throwIfAborted();
                    nextState = { checking: false, result };
                } catch (error) {
                    if (this.active.get(id) !== controller) {
                        return;
                    }
                    if (controller.signal.aborted || batch?.aborted) {
                        this.update(id, { ...previous, checking: false });
                        return;
                    }
                    const reason = signal.reason ?? error;
                    nextState = {
                        checking: false,
                        error: reason instanceof Error ? reason.message : String(reason),
                    };
                } finally {
                    signal.removeEventListener('abort', onAbort);
                }

                if (this.active.get(id) !== controller) {
                    return;
                }

                const shouldRetry = attempt < maxRetries && isRetryableSourceCheckError(nextState);
                if (!shouldRetry) {
                    this.update(id, nextState);
                    return;
                }

                this.update(id, { ...nextState, checking: true });
                attempt += 1;
                const delayMs = Math.min(MAX_RETRY_DELAY_MS, baseRetryDelayMs * attempt);
                // oxlint-disable-next-line no-await-in-loop
                const waited = await waitWithSignal(delayMs, cancelSignal);
                if (!waited || this.active.get(id) !== controller) {
                    if (this.active.get(id) === controller) {
                        this.update(id, { ...nextState, checking: false });
                    }
                    return;
                }
            }
        } finally {
            if (this.active.get(id) === controller) {
                this.active.delete(id);
            }
        }
    }

    public markCloudflareRequired(id: string, message?: string | null, url?: string | null) {
        const previous = this.state.checkStates[id];
        this.update(id, {
            checking: false,
            result: {
                __typename: 'SourceCloudflareCheckType',
                sourceId: id,
                url: url ?? previous?.result?.url ?? null,
                status: SourceCloudflareStatus.CloudflareRequired,
                httpCode: previous?.result?.httpCode ?? 403,
                hasClearanceCookie: previous?.result?.hasClearanceCookie ?? false,
                message: getPrimaryErrorMessage(message) || 'Cloudflare verification required',
            },
        });
    }

    public stop = () => {
        this.run?.abort();
        this.run = undefined;
        this.publish({ isScanningAll: false, retryState: null });
    };

    public reset() {
        this.stop();
        this.active.forEach((controller) => controller.abort());
        this.active.clear();
        this.publish({ checkStates: {}, scanProgress: { done: 0, total: 0 }, retryState: null });
        try {
            window.localStorage.removeItem(getScanCacheKey(this.scope));
        } catch {
            /* storage unavailable */
        }
    }

    public async start(ids: string[], request: Check, concurrency = 1, options?: StartScanOptions) {
        if (this.run || !ids.length) {
            return;
        }
        const run = new AbortController();
        this.run = run;
        const queue = [...new Set(ids)];
        const total = queue.length;
        const timeoutMs = options?.timeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;
        const maxRetryRounds = Math.max(0, options?.retryErrorRounds ?? 0);
        const baseRetryDelayMs = Math.max(0, options?.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
        const workerCount = Math.max(1, Math.min(concurrency, total));
        let nextIndex = 0;
        let done = 0;
        this.publish({ isScanningAll: true, retryState: null, scanProgress: { done: 0, total } });
        const worker = async () => {
            while (!run.signal.aborted && nextIndex < total) {
                const id = queue[nextIndex];
                nextIndex += 1;
                // Each worker processes one source per slot to respect per-worker concurrency.
                // oxlint-disable-next-line no-await-in-loop
                await this.check(id, request, timeoutMs, run.signal);
                if (run.signal.aborted) {
                    return;
                }
                done += 1;
                this.publish({ scanProgress: { done, total } });
            }
        };
        try {
            await Promise.all(Array.from({ length: workerCount }, () => worker()));

            for (let round = 1; round <= maxRetryRounds && !run.signal.aborted; round += 1) {
                const retryIds = queue.filter((id) => isRetryableSourceCheckError(this.state.checkStates[id]));
                if (!retryIds.length) {
                    break;
                }
                const delayMs = Math.min(MAX_RETRY_DELAY_MS, baseRetryDelayMs * round);
                // Retry rounds must execute sequentially after a brief backoff.
                // oxlint-disable-next-line no-await-in-loop
                const waited = await waitWithSignal(delayMs, run.signal);
                if (!waited || run.signal.aborted) {
                    return;
                }
                this.publish({
                    retryState: { round, maxRounds: maxRetryRounds },
                    scanProgress: { done: 0, total: retryIds.length },
                });
                let retryDone = 0;
                for (const id of retryIds) {
                    if (run.signal.aborted) {
                        return;
                    }
                    // Retry errored sources one at a time to avoid concurrent connection bursts.
                    // oxlint-disable-next-line no-await-in-loop
                    await this.check(id, request, timeoutMs, run.signal);
                    if (run.signal.aborted) {
                        return;
                    }
                    retryDone += 1;
                    this.publish({ scanProgress: { done: retryDone, total: retryIds.length } });
                }
            }
        } finally {
            if (this.run === run) {
                this.run = undefined;
                this.publish({ isScanningAll: false, retryState: null });
            }
        }
    }
}

export const sourceChecks = new SourceChecks();
