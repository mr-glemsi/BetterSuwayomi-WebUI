/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { ControlledPromise } from '@/lib/ControlledPromise.ts';
import { getUniqueId } from '@/lib/HelperFunctions.ts';

export enum Priority {
    LOW = 0,
    NORMAL = 1,
    HIGH = 2,
}
export type QueuePriority = Priority | number;

type Key = string;
type QueueItemFunction<T = any> = () => PromiseLike<T> | T;

interface PendingQueueEntry {
    priority: QueuePriority;
    fn: QueueItemFunction;
    promise: ControlledPromise<any>;
}

export class Queue {
    private readonly concurrency: number;

    private readonly coalesceMs: number;

    private activeCount = 0;

    private pumpTimer: ReturnType<typeof setTimeout> | null = null;

    private pending = new Map<Key, PendingQueueEntry>();

    constructor(concurrency: number, coalesceMs: number = 0) {
        this.concurrency = Math.max(1, concurrency);
        this.coalesceMs = Math.max(0, coalesceMs);
    }

    clear(): void {
        if (this.pumpTimer !== null) {
            clearTimeout(this.pumpTimer);
            this.pumpTimer = null;
        }

        this.pending.forEach(({ promise }) => {
            promise.reject(new Error('Queue::clear: called'));
        });

        this.pending.clear();
    }

    enqueue<T>(
        key: Key,
        fn: () => PromiseLike<T> | T,
        priority: QueuePriority = Priority.NORMAL,
    ): { key: string; promise: Promise<T> } {
        const actualKey = `${key}_${getUniqueId()}`;
        const processPromise = new ControlledPromise<T>();

        this.pending.set(actualKey, {
            priority,
            fn,
            promise: processPromise,
        });

        this.schedulePump();

        return { key: actualKey, promise: processPromise.promise };
    }

    cancel(key: string, reason: Error = new Error('Queue::cancel: called')): boolean {
        const entry = this.pending.get(key);
        if (!entry) {
            return false;
        }

        this.pending.delete(key);
        entry.promise.reject(reason);
        return true;
    }

    isProcessing(key: string): boolean {
        return !this.pending.has(key);
    }

    private schedulePump(): void {
        if (this.pending.size === 0 || this.activeCount >= this.concurrency) {
            return;
        }

        if (this.coalesceMs > 0) {
            if (this.pumpTimer !== null) {
                return;
            }
            this.pumpTimer = setTimeout(() => {
                this.pumpTimer = null;
                this.pump();
            }, this.coalesceMs);
            return;
        }

        this.pump();
    }

    private pump(): void {
        while (this.activeCount < this.concurrency && this.pending.size > 0) {
            let bestKey: Key | null = null;
            let bestPriority = -Infinity;

            for (const [key, entry] of this.pending.entries()) {
                if (bestKey === null || entry.priority > bestPriority) {
                    bestKey = key;
                    bestPriority = entry.priority;
                }
            }

            if (bestKey === null) {
                break;
            }

            const entry = this.pending.get(bestKey)!;
            this.pending.delete(bestKey);
            this.activeCount += 1;

            Promise.resolve()
                .then(() => entry.fn())
                .then(
                    (result) => entry.promise.resolve(result),
                    (error) => entry.promise.reject(error),
                )
                .finally(() => {
                    this.activeCount = Math.max(0, this.activeCount - 1);
                    this.pump();
                });
        }
    }
}
