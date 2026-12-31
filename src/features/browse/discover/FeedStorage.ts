/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { GetSourceMangasFetchMutation } from '@/lib/graphql/generated/graphql.ts';

type Page = NonNullable<GetSourceMangasFetchMutation['fetchSourceManga']>;
export type Feed = {
    next: number;
    hasMore: boolean;
    error?: string;
    updatedAt?: number;
    chunks: { order: number; mangas: Page['mangas'] }[];
};
export type Feeds = Record<string, Feed>;

export function appendPage(previous: Feed | undefined, page: number, data: Page, order: number): Feed {
    const chunks = page === 1 ? [] : (previous?.chunks ?? []);
    const seen = new Set(chunks.flatMap((chunk) => chunk.mangas.map((item) => item.id)));
    const mangas = data.mangas.filter(({ id }) => !seen.has(id));
    return {
        next: page + 1,
        hasMore: data.hasNextPage && mangas.length > 0,
        chunks: [...chunks, { order, mangas }],
    };
}

export function nextBatch<T extends { id: string }>(sources: T[], feeds: Feeds, limit = 2) {
    return sources
        .filter(({ id }) => feeds[id]?.hasMore !== false && !feeds[id]?.error)
        .sort((a, b) => (feeds[a.id]?.next ?? 1) - (feeds[b.id]?.next ?? 1))
        .slice(0, limit);
}

export function orderedMangas(feeds: Feeds) {
    return Object.values(feeds)
        .flatMap((feed) => feed.chunks)
        .sort((a, b) => a.order - b.order)
        .flatMap((chunk) => chunk.mangas);
}

export function orderedSourcePages(feeds: Feeds) {
    return Object.values(feeds)
        .filter((feed) => feed.chunks.length > 0)
        .sort((a, b) => (a.chunks[0]?.order ?? 0) - (b.chunks[0]?.order ?? 0))
        .map((feed) => [...feed.chunks].sort((a, b) => a.order - b.order).flatMap((chunk) => chunk.mangas));
}

// One record per source and feed type. Changing the selection never discards other sources.
const MAX_STORED_FEEDS = 60;
const FEED_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const memory = new Map<string, Feed>();
let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
    database ??= new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('BetterSuwayomi.Discover', 1);
        request.onupgradeneeded = () => {
            if (!request.result.objectStoreNames.contains('feeds')) {
                request.result.createObjectStore('feeds');
            }
        };
        request.onerror = () => {
            database = undefined;
            reject(request.error);
        };
        request.onblocked = () => {
            database = undefined;
            reject(new Error('IndexedDB blocked'));
        };
        request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => {
                db.close();
                database = undefined;
            };
            db.onclose = () => {
                database = undefined;
            };
            resolve(db);
        };
    });
    return database;
}

const PRUNE_EVERY_N_WRITES = 16;
let writesSincePrune = 0;

function setMemoryEntry(key: string, feed: Feed) {
    memory.delete(key);
    memory.set(key, feed);
    if (memory.size > MAX_STORED_FEEDS) {
        const oldestKey = memory.keys().next().value;
        if (oldestKey !== undefined) {
            memory.delete(oldestKey);
        }
    }
}

export async function loadFeed(key: string): Promise<Feed | undefined> {
    const cached = memory.get(key);
    if (cached) {
        if (cached.updatedAt && Date.now() - cached.updatedAt > FEED_TTL_MS) {
            memory.delete(key);
            return undefined;
        }
        setMemoryEntry(key, cached);
        return cached;
    }
    try {
        const db = await openDatabase();
        const feed = await new Promise<Feed | undefined>((resolve, reject) => {
            const request = db.transaction('feeds').objectStore('feeds').get(key);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        if (feed?.updatedAt && Date.now() - feed.updatedAt > FEED_TTL_MS) {
            return undefined;
        }
        const resolved = memory.get(key) ?? feed;
        if (resolved) {
            setMemoryEntry(key, resolved);
        }
        return resolved;
    } catch {
        return memory.get(key);
    }
}

export async function saveFeed(key: string, feed: Feed) {
    const storedFeed: Feed = { ...feed, updatedAt: Date.now() };
    setMemoryEntry(key, storedFeed);
    try {
        const db = await openDatabase();
        writesSincePrune += 1;
        const shouldPrune = writesSincePrune === 1 || writesSincePrune % PRUNE_EVERY_N_WRITES === 0;
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction('feeds', 'readwrite');
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            const store = tx.objectStore('feeds');
            store.put(storedFeed, key);
            if (!shouldPrune) {
                return;
            }
            const pruneCutoff = Date.now() - FEED_TTL_MS;
            const records: { key: IDBValidKey; updatedAt: number }[] = [];
            const cursorReq = store.openCursor();
            cursorReq.onsuccess = () => {
                const cursor = cursorReq.result;
                if (cursor) {
                    const value = cursor.value as Feed | undefined;
                    const updatedAt = value?.updatedAt ?? 0;
                    if (updatedAt > 0 && updatedAt < pruneCutoff) {
                        cursor.delete();
                    } else {
                        records.push({ key: cursor.key, updatedAt });
                    }
                    cursor.continue();
                    return;
                }
                if (records.length > MAX_STORED_FEEDS) {
                    records
                        .sort((a, b) => a.updatedAt - b.updatedAt)
                        .slice(0, records.length - MAX_STORED_FEEDS)
                        .forEach((entry) => {
                            store.delete(entry.key);
                        });
                }
            };
        });
    } catch {
        // Keep the in-memory fallback when storage is blocked or full.
    }
}

export async function deleteFeed(key: string) {
    memory.delete(key);
    try {
        const db = await openDatabase();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction('feeds', 'readwrite');
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            tx.objectStore('feeds').delete(key);
        });
    } catch {
        // Ignore when storage is unavailable.
    }
}

export function pruneMissingMangaIds(
    feeds: Feeds,
    existingIds: ReadonlySet<number>,
    prefix: string,
): { feeds: Feeds; changed: boolean } {
    let changed = false;
    const nextFeeds: Feeds = {};

    Object.entries(feeds).forEach(([sourceId, feed]) => {
        let originalCount = 0;
        let keptCount = 0;
        const nextChunks: Feed['chunks'] = [];

        feed.chunks.forEach((chunk) => {
            originalCount += chunk.mangas.length;
            const keptMangas = chunk.mangas.filter((manga) => existingIds.has(manga.id));
            keptCount += keptMangas.length;
            if (keptMangas.length > 0) {
                nextChunks.push({ ...chunk, mangas: keptMangas });
            }
        });

        if (keptCount === originalCount) {
            nextFeeds[sourceId] = feed;
            return;
        }

        changed = true;
        // If most or all cached entries for this source were deleted from the DB, drop the stale feed
        // so Discover cleanly fetches a fresh page 1 with valid IDs.
        if (keptCount === 0 || keptCount < originalCount * 0.5) {
            void deleteFeed(prefix + sourceId);
            return;
        }

        const prunedFeed: Feed = {
            ...feed,
            chunks: nextChunks,
        };
        nextFeeds[sourceId] = prunedFeed;
        void saveFeed(prefix + sourceId, prunedFeed);
    });

    return { feeds: changed ? nextFeeds : feeds, changed };
}

export async function removeMangaIdsFromFeeds(mangaIds: Iterable<number>) {
    const idSet = new Set(mangaIds);
    if (idSet.size === 0) {
        return;
    }

    const pruneFeed = (feed: Feed): Feed | null => {
        let removedAny = false;
        const nextChunks: Feed['chunks'] = [];
        feed.chunks.forEach((chunk) => {
            const kept = chunk.mangas.filter((manga) => !idSet.has(manga.id));
            if (kept.length !== chunk.mangas.length) {
                removedAny = true;
            }
            if (kept.length > 0) {
                nextChunks.push({ ...chunk, mangas: kept });
            }
        });
        if (!removedAny) {
            return feed;
        }
        return nextChunks.length > 0 ? { ...feed, chunks: nextChunks } : null;
    };

    for (const [key, feed] of memory.entries()) {
        const next = pruneFeed(feed);
        if (next === null) {
            memory.delete(key);
        } else if (next !== feed) {
            memory.set(key, next);
        }
    }

    try {
        const db = await openDatabase();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction('feeds', 'readwrite');
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            const store = tx.objectStore('feeds');
            const cursorReq = store.openCursor();
            cursorReq.onsuccess = () => {
                const cursor = cursorReq.result;
                if (!cursor) {
                    return;
                }
                const feed = cursor.value as Feed | undefined;
                if (feed) {
                    const next = pruneFeed(feed);
                    if (next === null) {
                        cursor.delete();
                    } else if (next !== feed) {
                        cursor.update(next);
                    }
                }
                cursor.continue();
            };
        });
    } catch {
        // Ignore when storage is unavailable.
    }
}

export async function clearAllFeeds() {
    memory.clear();
    writesSincePrune = 0;
    try {
        const db = await openDatabase();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction('feeds', 'readwrite');
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            tx.objectStore('feeds').clear();
        });
    } catch {
        // Ignore when storage is unavailable.
    }
}
