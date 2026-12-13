/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { createFuzzySearch, fuzzySearch } from '@/base/utils/FuzzySearch.ts';
import { enhancedCleanup } from '@/base/utils/Strings.ts';

const normalize = (text: string) =>
    enhancedCleanup(text.toLowerCase().replaceAll('ı', 'i').normalize('NFD').replaceAll(/\p{M}/gu, ''));

// Keep source order for ties and for results that matched an alternative title on the server.
export function rankTitles<T extends { title: string }>(items: T[], query: string): T[] {
    const term = normalize(query);
    if (!term || items.length < 2) {
        return items;
    }
    const exact: T[] = [];
    const partial: T[] = [];
    const rest: T[] = [];
    for (const item of items) {
        const title = normalize(item.title);
        if (title === term) {
            exact.push(item);
        } else if (title.includes(term)) {
            partial.push(item);
        } else {
            rest.push(item);
        }
    }
    const candidates = rest.map((item) => ({ item, key: normalize(item.title) }));
    const near =
        term.length >= 3 ? fuzzySearch(createFuzzySearch(candidates, ['key']), term).map(({ item }) => item) : [];
    const matches = new Set(near);
    return [...exact, ...partial, ...near, ...rest.filter((item) => !matches.has(item))];
}

export function suggestTitles(titles: string[], query: string): string[] {
    const term = normalize(query);
    if (term.length < 3) {
        return [];
    }
    const originals = new Map<string, string>();
    for (const title of titles) {
        const key = normalize(title);
        if (key === term) {
            return [];
        }
        if (key && !originals.has(key)) {
            originals.set(key, title);
        }
    }
    return fuzzySearch(createFuzzySearch([...originals.keys()], []), term, { limit: 3 }).map((key) =>
        originals.get(key)!,
    );
}
