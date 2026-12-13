/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { enhancedCleanup } from '@/base/utils/Strings.ts';

export async function loadSources<T>(
    items: T[],
    signal: AbortSignal,
    load: (item: T) => Promise<void>,
    concurrency = 2,
) {
    let next = 0;
    const worker = async () => {
        while (!signal.aborted && next < items.length) {
            const item = items[next];
            next += 1;
            // Each worker holds one request slot until the current source finishes.
            // oxlint-disable-next-line no-await-in-loop
            await load(item);
        }
    };
    const workerCount = Math.max(1, Math.min(concurrency, items.length || 1));
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
}

export function mergeSources<T extends { id: number; title: string; inLibrary: boolean }>(
    pages: T[][],
    hideLibrary: boolean,
) {
    const ids = new Set<number>();
    const titles = new Set<string>();
    // A library copy can arrive after its duplicate from a faster source.
    if (hideLibrary) {
        for (const page of pages) {
            for (const item of page) {
                if (item.inLibrary) {
                    ids.add(item.id);
                    titles.add(enhancedCleanup(item.title));
                }
            }
        }
    }
    const result: T[] = [];
    const length = Math.max(0, ...pages.map((page) => page.length));
    for (let i = 0; i < length; i += 1) {
        for (const page of pages) {
            const item = page[i];
            if (!item || ids.has(item.id)) {
                continue;
            }
            const key = enhancedCleanup(item.title);
            if (key && titles.has(key)) {
                continue;
            }
            ids.add(item.id);
            titles.add(key);
            result.push(item);
        }
    }
    return result;
}
