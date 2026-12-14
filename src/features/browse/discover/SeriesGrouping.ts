/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { enhancedCleanup } from '@/base/utils/Strings.ts';

export type GroupableManga = {
    id: number;
    title: string;
    sourceId: string;
    inLibrary: boolean;
    thumbnailUrl?: string | null;
    thumbnailUrlLastFetched?: string | null;
};

export type SeriesGroup<T extends GroupableManga = GroupableManga> = {
    key: string;
    primary: T;
    entries: T[];
};

const EDITION_TAG_SUFFIX_REGEX =
    /(?:\s*[([](?:official(?:\s+release)?|uncensored|censored|full\s*color|colored|digital|manga|manhwa|webtoon|webcomic|complete|raw)[)\]])+\s*$/iu;

const ALT_TITLE_STORAGE_KEY = 'bettersuwayomi.altTitles.v1';
const ALT_TITLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CACHED_ALT_TITLES = 100;
const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const LATIN_READABLE_REGEX = /\p{Script=Latin}{2,}/u;

const altTitleMemory = new Map<string, { titles: string[]; expiresAt: number }>();

function normalizeRawTitle(title: string): string {
    return title.toLowerCase().normalize('NFKD').replaceAll(/\p{M}/gu, '').replaceAll('ı', 'i').trim();
}

const MAX_CANONICAL_KEY_CACHE = 4096;
const canonicalKeyCache = new Map<string, string>();

export function canonicalSeriesKey(title: string): string {
    const cached = canonicalKeyCache.get(title);
    if (cached !== undefined) {
        return cached;
    }
    const normalized = normalizeRawTitle(title);
    const fullClean = enhancedCleanup(normalized);
    let result = '';
    if (fullClean) {
        const stripped = normalized.replace(EDITION_TAG_SUFFIX_REGEX, '').trim();
        const strippedClean = enhancedCleanup(stripped);
        result = strippedClean.length >= 4 ? strippedClean : fullClean;
    }
    if (canonicalKeyCache.size >= MAX_CANONICAL_KEY_CACHE) {
        const oldest = canonicalKeyCache.keys().next().value;
        if (oldest !== undefined) {
            canonicalKeyCache.delete(oldest);
        }
    }
    canonicalKeyCache.set(title, result);
    return result;
}

function tokenizeTitle(title: string): string[] {
    const normalized = normalizeRawTitle(title).replace(EDITION_TAG_SUFFIX_REGEX, '').trim();
    return normalized
        .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
}

function finalizeGroups<T extends GroupableManga>(
    buckets: { key: string; entries: T[]; seen: Set<string>; hasLibrary: boolean }[],
    hideLibrary: boolean,
): SeriesGroup<T>[] {
    const groups: SeriesGroup<T>[] = [];
    for (const bucket of buckets) {
        if (hideLibrary && bucket.hasLibrary) {
            continue;
        }
        if (bucket.entries.length === 1) {
            groups.push({
                key: bucket.key,
                primary: bucket.entries[0],
                entries: bucket.entries,
            });
            continue;
        }
        const entries = [
            ...bucket.entries.filter((entry) => entry.inLibrary),
            ...bucket.entries.filter((entry) => !entry.inLibrary),
        ];
        const primary =
            entries.find((entry) => entry.inLibrary) ?? entries.find((entry) => !!entry.thumbnailUrl) ?? entries[0];
        groups.push({
            key: bucket.key,
            primary,
            entries,
        });
    }
    return groups;
}

function appendToBucket<T extends GroupableManga>(
    item: T,
    bucketMap: Map<string, { key: string; entries: T[]; seen: Set<string>; hasLibrary: boolean }>,
    orderedBuckets: { key: string; entries: T[]; seen: Set<string>; hasLibrary: boolean }[],
): void {
    const key = canonicalSeriesKey(item.title) || `__id_${item.id}`;
    const entryUid = `${item.sourceId}:${item.id}`;
    let bucket = bucketMap.get(key);
    if (!bucket) {
        bucket = { key, entries: [], seen: new Set<string>(), hasLibrary: false };
        bucketMap.set(key, bucket);
        orderedBuckets.push(bucket);
    }
    if (item.inLibrary) {
        bucket.hasLibrary = true;
    }
    if (!bucket.seen.has(entryUid)) {
        bucket.seen.add(entryUid);
        bucket.entries.push(item);
    }
}

export function groupSeriesPages<T extends GroupableManga>(pages: T[][], hideLibrary: boolean): SeriesGroup<T>[] {
    const bucketMap = new Map<string, { key: string; entries: T[]; seen: Set<string>; hasLibrary: boolean }>();
    const orderedBuckets: { key: string; entries: T[]; seen: Set<string>; hasLibrary: boolean }[] = [];
    const maxLength = Math.max(0, ...pages.map((page) => page.length));

    for (let i = 0; i < maxLength; i += 1) {
        for (const page of pages) {
            const item = page[i];
            if (item) {
                appendToBucket(item, bucketMap, orderedBuckets);
            }
        }
    }

    return finalizeGroups(orderedBuckets, hideLibrary);
}

export function groupSeriesList<T extends GroupableManga>(items: T[]): SeriesGroup<T>[] {
    const bucketMap = new Map<string, { key: string; entries: T[]; seen: Set<string>; hasLibrary: boolean }>();
    const orderedBuckets: { key: string; entries: T[]; seen: Set<string>; hasLibrary: boolean }[] = [];

    for (const item of items) {
        appendToBucket(item, bucketMap, orderedBuckets);
    }

    return finalizeGroups(orderedBuckets, false);
}

export function isTitleMatch(candidateTitle: string, referenceTitles: string[]): boolean {
    const candKey = canonicalSeriesKey(candidateTitle);
    if (!candKey) {
        return false;
    }
    const candTokens = tokenizeTitle(candidateTitle);

    for (const reference of referenceTitles) {
        const refKey = canonicalSeriesKey(reference);
        if (refKey && candKey === refKey) {
            return true;
        }
        const refTokens = tokenizeTitle(reference);
        const allowJaccard =
            (candTokens.length >= 2 && refTokens.length >= 2) || (candKey.length >= 6 && refKey.length >= 6);
        if (!allowJaccard || !candTokens.length || !refTokens.length) {
            continue;
        }
        const candSet = new Set(candTokens);
        const refSet = new Set(refTokens);
        let intersection = 0;
        for (const token of candSet) {
            if (refSet.has(token)) {
                intersection += 1;
            }
        }
        const union = new Set([...candSet, ...refSet]).size;
        if (union > 0 && intersection / union >= 0.75) {
            return true;
        }
    }

    return false;
}

type StoredAltCache = Record<string, { titles: string[]; expiresAt: number }>;

function readAltCacheFromStorage(): StoredAltCache {
    try {
        if (typeof window === 'undefined' || !window.localStorage) {
            return {};
        }
        const raw = window.localStorage.getItem(ALT_TITLE_STORAGE_KEY);
        if (!raw) {
            return {};
        }
        return JSON.parse(raw) as StoredAltCache;
    } catch {
        return {};
    }
}

function writeAltCacheToStorage(key: string, value: { titles: string[]; expiresAt: number }): void {
    try {
        if (typeof window === 'undefined' || !window.localStorage) {
            return;
        }
        const now = Date.now();
        const existing = readAltCacheFromStorage();
        const freshEntries = Object.entries(existing)
            .filter(([k, entry]) => k !== key && entry?.expiresAt > now && Array.isArray(entry.titles))
            .slice(-(MAX_CACHED_ALT_TITLES - 1));
        const nextStore: StoredAltCache = Object.fromEntries(freshEntries);
        nextStore[key] = value;
        window.localStorage.setItem(ALT_TITLE_STORAGE_KEY, JSON.stringify(nextStore));
    } catch {
        // Ignore storage write failures
    }
}

export async function fetchAlternativeTitles(title: string, signal?: AbortSignal): Promise<string[]> {
    const baseKey = canonicalSeriesKey(title);
    if (!baseKey) {
        return [];
    }

    const now = Date.now();
    const memHit = altTitleMemory.get(baseKey);
    if (memHit && memHit.expiresAt > now) {
        return memHit.titles;
    }

    const stored = readAltCacheFromStorage()[baseKey];
    if (stored && stored.expiresAt > now && Array.isArray(stored.titles)) {
        altTitleMemory.set(baseKey, stored);
        return stored.titles;
    }

    const query = `
        query ($search: String) {
            Page(page: 1, perPage: 3) {
                media(search: $search, type: MANGA) {
                    title { english romaji native }
                    synonyms
                }
            }
        }
    `;

    try {
        const timeoutSignal = AbortSignal.timeout(8000);
        const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
        const response = await fetch(ANILIST_ENDPOINT, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({ query, variables: { search: title.trim() } }),
            signal: combinedSignal,
        });
        if (!response.ok) {
            return [];
        }
        const payload = (await response.json()) as {
            data?: {
                Page?: {
                    media?: {
                        title?: { english?: string | null; romaji?: string | null; native?: string | null };
                        synonyms?: (string | null)[];
                    }[];
                };
            };
        };

        const seenKeys = new Set<string>([baseKey]);
        const candidates: string[] = [];
        for (const media of payload.data?.Page?.media ?? []) {
            const rawPool: string[] = [];
            if (media.title?.english) {
                rawPool.push(media.title.english);
            }
            if (media.title?.romaji) {
                rawPool.push(media.title.romaji);
            }
            if (media.synonyms) {
                for (const syn of media.synonyms) {
                    if (syn) {
                        rawPool.push(syn);
                    }
                }
            }
            if (media.title?.native && LATIN_READABLE_REGEX.test(media.title.native)) {
                rawPool.push(media.title.native);
            }

            for (const candidate of rawPool) {
                const cleanCandidate = candidate.trim();
                const candKey = canonicalSeriesKey(cleanCandidate);
                if (!cleanCandidate || !candKey || seenKeys.has(candKey)) {
                    continue;
                }
                seenKeys.add(candKey);
                candidates.push(cleanCandidate);
                if (candidates.length >= 5) {
                    break;
                }
            }
            if (candidates.length >= 5) {
                break;
            }
        }

        const entry = { titles: candidates, expiresAt: Date.now() + ALT_TITLE_TTL_MS };
        altTitleMemory.set(baseKey, entry);
        writeAltCacheToStorage(baseKey, entry);
        return candidates;
    } catch {
        return [];
    }
}
