/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

type Input = { source: string; type: string; page: number; filters?: unknown; query?: string | null };
type Feed<T> = { expires: number; pages: Map<number, T> };

// Keep only a few pages per source. Expire the whole sequence together so that
// loading a new first page cannot accidentally reuse an older second page.
export class DiscoveryCache<T> {
    private readonly feeds = new Map<string, Feed<T>>();
    private clearEpoch = 0;
    private readonly sourceClearEpochs = new Map<string, number>();

    constructor(private readonly now = Date.now) {}

    public clear(source?: string) {
        if (source === undefined) {
            this.clearEpoch += 1;
            this.feeds.clear();
            return;
        }

        this.sourceClearEpochs.set(source, (this.sourceClearEpochs.get(source) ?? 0) + 1);
        for (const key of this.feeds.keys()) {
            if (key.startsWith(`${source}:`)) {
                this.feeds.delete(key);
            }
        }
    }

    public async load(input: Input, refresh: boolean, signal: AbortSignal, fetchPage: () => Promise<T>): Promise<T> {
        signal.throwIfAborted();
        const key = `${input.source}:${input.type}:${JSON.stringify([input.query, input.filters])}`;
        const now = this.now();
        const startEpoch = this.clearEpoch;
        const startSourceEpoch = this.sourceClearEpochs.get(input.source) ?? 0;
        const existing = this.feeds.get(key);
        const isExistingValid = !!existing && existing.expires > now;

        if (!refresh && isExistingValid) {
            this.feeds.delete(key);
            this.feeds.set(key, existing);
            const cached = existing.pages.get(input.page);
            if (cached !== undefined) {
                return cached;
            }
        }

        const targetFeed: Feed<T> =
            !refresh && isExistingValid ? existing : { expires: now + 300_000, pages: new Map() };

        const result = await fetchPage();
        signal.throwIfAborted();

        const wasCleared =
            this.clearEpoch !== startEpoch || (this.sourceClearEpochs.get(input.source) ?? 0) !== startSourceEpoch;
        if (wasCleared) {
            return result;
        }

        if (input.page <= 3) {
            targetFeed.pages.set(input.page, result);
        }

        // Only replace an existing valid feed once refresh succeeds so failed refreshes keep prior pages.
        this.feeds.delete(key);
        this.feeds.set(key, targetFeed);
        if (this.feeds.size > 48) {
            this.feeds.delete(this.feeds.keys().next().value!);
        }

        return result;
    }
}
