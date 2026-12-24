/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { CheckSourceCloudflareStatusQuery } from '@/lib/graphql/generated/graphql.ts';

type CheckResult = CheckSourceCloudflareStatusQuery['checkSourceCloudflareStatus'];

export type SourceCheckState = {
    checking: boolean;
    result?: CheckResult;
    error?: string;
};

const CLOUDFLARE_SCAN_CACHE_PREFIX = 'suwayomi_cloudflare_scan_cache';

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
type Snapshot = {
    checkStates: Record<string, SourceCheckState>;
    isScanningAll: boolean;
    scanProgress: { done: number; total: number };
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

    public async check(id: string, request: Check, timeoutMs = 60000, batch?: AbortSignal) {
        this.active.get(id)?.abort();
        const controller = new AbortController();
        this.active.set(id, controller);
        const previous = this.state.checkStates[id];
        this.update(id, { ...previous, checking: true });
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs), ...(batch ? [batch] : [])]);
        let rejectAbort: (reason: unknown) => void;
        const aborted = new Promise<never>((_, reject) => {
            rejectAbort = reject;
        });
        const onAbort = () => rejectAbort(signal.reason);
        signal.addEventListener('abort', onAbort, { once: true });
        try {
            signal.throwIfAborted();
            const result = await Promise.race([request(id, signal), aborted]);
            signal.throwIfAborted();
            if (this.active.get(id) === controller) {
                this.update(id, { checking: false, result });
            }
        } catch (error) {
            if (this.active.get(id) !== controller) {
                return;
            }
            if (controller.signal.aborted || batch?.aborted) {
                this.update(id, { ...previous, checking: false });
            } else {
                const reason = signal.reason ?? error;
                this.update(id, { checking: false, error: reason instanceof Error ? reason.message : String(reason) });
            }
        } finally {
            signal.removeEventListener('abort', onAbort);
            if (this.active.get(id) === controller) {
                this.active.delete(id);
            }
        }
    }

    public stop = () => {
        this.run?.abort();
        this.run = undefined;
        this.publish({ isScanningAll: false });
    };

    public reset() {
        this.stop();
        this.active.forEach((controller) => controller.abort());
        this.active.clear();
        this.publish({ checkStates: {}, scanProgress: { done: 0, total: 0 } });
        try {
            window.localStorage.removeItem(getScanCacheKey(this.scope));
        } catch {
            /* storage unavailable */
        }
    }

    public async start(ids: string[], request: Check, concurrency = 1) {
        if (this.run || !ids.length) {
            return;
        }
        const run = new AbortController();
        this.run = run;
        const queue = [...new Set(ids)];
        const total = queue.length;
        const workerCount = Math.max(1, Math.min(concurrency, total));
        let nextIndex = 0;
        let done = 0;
        this.publish({ isScanningAll: true, scanProgress: { done: 0, total } });
        const worker = async () => {
            while (!run.signal.aborted && nextIndex < total) {
                const id = queue[nextIndex];
                nextIndex += 1;
                // Each worker processes one source per slot to respect per-worker concurrency.
                // oxlint-disable-next-line no-await-in-loop
                await this.check(id, request, 20000, run.signal);
                if (run.signal.aborted) {
                    return;
                }
                done += 1;
                this.publish({ scanProgress: { done, total } });
            }
        };
        try {
            await Promise.all(Array.from({ length: workerCount }, () => worker()));
        } finally {
            if (this.run === run) {
                this.run = undefined;
                this.publish({ isScanningAll: false });
            }
        }
    }
}

export const sourceChecks = new SourceChecks();
