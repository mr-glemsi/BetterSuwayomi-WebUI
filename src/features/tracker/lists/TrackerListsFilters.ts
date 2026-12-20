/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import {
    FORMAT_ORDER,
    PUBLISHING_STATUS_ORDER,
    type TrackerListEntryItem,
    type TrackerListFacets,
    type TrackerListFilters,
    type TrackerListSortBy,
    type TrackerListSortDir,
} from '@/features/tracker/lists/TrackerLists.types.ts';

export const STATUS_TAB_ALL = -1;

export function countActiveFilters(filters: TrackerListFilters): number {
    let count = 0;
    if (filters.includedGenres.length > 0 || filters.excludedGenres.length > 0) {
        count += 1;
    }
    if (filters.userScoreMode !== 'any' || filters.minUserScore !== null) {
        count += 1;
    }
    if (filters.communityScoreMode !== 'any' || filters.minCommunityScore !== null) {
        count += 1;
    }
    if (filters.publishingStatuses.length > 0) {
        count += 1;
    }
    if (filters.formats.length > 0) {
        count += 1;
    }
    if (filters.chapterMin !== null || filters.chapterMax !== null) {
        count += 1;
    }
    if (filters.libraryFilter !== 'all') {
        count += 1;
    }
    return count;
}

export function extractAvailableFacets(entries: TrackerListEntryItem[]): TrackerListFacets {
    const genreCounts = new Map<string, number>();
    const pubCounts = new Map<string, number>();
    const formatCounts = new Map<string, number>();
    const statusCounts: Record<number, number> = {};
    let inLibraryCount = 0;
    let ratedUserCount = 0;
    let ratedCommunityCount = 0;

    for (const entry of entries) {
        statusCounts[entry.status] = (statusCounts[entry.status] ?? 0) + 1;
        if (entry.inLibrary) {
            inLibraryCount += 1;
        }
        if (entry.normalizedUserScore !== null && entry.normalizedUserScore > 0) {
            ratedUserCount += 1;
        }
        if (entry.communityScore !== null && entry.communityScore > 0) {
            ratedCommunityCount += 1;
        }

        if (entry.publishingStatus) {
            pubCounts.set(entry.publishingStatus, (pubCounts.get(entry.publishingStatus) ?? 0) + 1);
        }
        if (entry.format) {
            formatCounts.set(entry.format, (formatCounts.get(entry.format) ?? 0) + 1);
        }
        for (const g of entry.genres) {
            if (!g) {
                continue;
            }
            genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
        }
    }

    const genres = Array.from(genreCounts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const publishingStatuses = Array.from(pubCounts.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => {
            const ai = PUBLISHING_STATUS_ORDER.indexOf(a.value as (typeof PUBLISHING_STATUS_ORDER)[number]);
            const bi = PUBLISHING_STATUS_ORDER.indexOf(b.value as (typeof PUBLISHING_STATUS_ORDER)[number]);
            return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
        });

    const formats = Array.from(formatCounts.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => {
            const ai = FORMAT_ORDER.indexOf(a.value as (typeof FORMAT_ORDER)[number]);
            const bi = FORMAT_ORDER.indexOf(b.value as (typeof FORMAT_ORDER)[number]);
            return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
        });

    return {
        genres,
        publishingStatuses,
        formats,
        statusCounts,
        totalCount: entries.length,
        inLibraryCount,
        notInLibraryCount: entries.length - inLibraryCount,
        ratedUserCount,
        ratedCommunityCount,
    };
}

export function filterTrackerEntries(
    entries: TrackerListEntryItem[],
    filters: TrackerListFilters,
    searchQuery: string,
    statusTab: number,
): TrackerListEntryItem[] {
    const query = searchQuery.trim().toLowerCase();
    const hasIncluded = filters.includedGenres.length > 0;
    const hasExcluded = filters.excludedGenres.length > 0;
    const pubSet = filters.publishingStatuses.length > 0 ? new Set(filters.publishingStatuses) : null;
    const formatSet = filters.formats.length > 0 ? new Set(filters.formats) : null;

    return entries.filter((entry) => {
        if (statusTab !== STATUS_TAB_ALL && entry.status !== statusTab) {
            return false;
        }
        if (query && !entry.title.toLowerCase().includes(query)) {
            return false;
        }
        if (filters.libraryFilter === 'in_library' && !entry.inLibrary) {
            return false;
        }
        if (filters.libraryFilter === 'not_in_library' && entry.inLibrary) {
            return false;
        }

        // User score
        const userScore = entry.normalizedUserScore;
        if (filters.userScoreMode === 'rated' && (userScore === null || userScore <= 0)) {
            return false;
        }
        if (filters.userScoreMode === 'unrated' && userScore !== null && userScore > 0) {
            return false;
        }
        if (filters.minUserScore !== null && (userScore === null || userScore < filters.minUserScore)) {
            return false;
        }

        // Community score
        const commScore = entry.communityScore;
        if (filters.communityScoreMode === 'rated' && (commScore === null || commScore <= 0)) {
            return false;
        }
        if (filters.communityScoreMode === 'unrated' && commScore !== null && commScore > 0) {
            return false;
        }
        if (filters.minCommunityScore !== null && (commScore === null || commScore < filters.minCommunityScore)) {
            return false;
        }

        // Publishing status
        if (pubSet && (!entry.publishingStatus || !pubSet.has(entry.publishingStatus))) {
            return false;
        }

        // Format
        if (formatSet && (!entry.format || !formatSet.has(entry.format))) {
            return false;
        }

        // Chapter count (use totalChapters when known, otherwise lastChapterRead fallback only if chapterMin is used)
        const chapters = entry.totalChapters;
        if (filters.chapterMin !== null) {
            if (chapters <= 0 || chapters < filters.chapterMin) {
                return false;
            }
        }
        if (filters.chapterMax !== null) {
            if (chapters <= 0 || chapters > filters.chapterMax) {
                return false;
            }
        }

        // Genres
        if (hasIncluded || hasExcluded) {
            const entryGenres = new Set(entry.genres);
            if (hasExcluded && filters.excludedGenres.some((g) => entryGenres.has(g))) {
                return false;
            }
            if (hasIncluded) {
                const matched =
                    filters.genreMode === 'AND'
                        ? filters.includedGenres.every((g) => entryGenres.has(g))
                        : filters.includedGenres.some((g) => entryGenres.has(g));
                if (!matched) {
                    return false;
                }
            }
        }

        return true;
    });
}

function getProgressValue(entry: TrackerListEntryItem): number {
    if (entry.totalChapters > 0) {
        return Math.min(1, entry.lastChapterRead / entry.totalChapters);
    }
    return entry.lastChapterRead > 0 ? 0.0001 : 0;
}

export function sortTrackerEntries(
    entries: TrackerListEntryItem[],
    sortBy: TrackerListSortBy,
    sortDir: TrackerListSortDir,
): TrackerListEntryItem[] {
    const mult = sortDir === 'asc' ? 1 : -1;

    return [...entries].sort((a, b) => {
        if (sortBy === 'title') {
            return a.title.localeCompare(b.title) * mult;
        }
        if (sortBy === 'updatedAt') {
            const av = Number(a.updatedAt) || 0;
            const bv = Number(b.updatedAt) || 0;
            if (av === bv) {
                return a.title.localeCompare(b.title);
            }
            return (av - bv) * mult;
        }
        if (sortBy === 'userScore') {
            const av = a.normalizedUserScore;
            const bv = b.normalizedUserScore;
            const aMissing = av === null || av <= 0;
            const bMissing = bv === null || bv <= 0;
            if (aMissing && bMissing) {
                return a.title.localeCompare(b.title);
            }
            if (aMissing) {
                return 1;
            }
            if (bMissing) {
                return -1;
            }
            if (av === bv) {
                return a.title.localeCompare(b.title);
            }
            return (av - bv) * mult;
        }
        if (sortBy === 'communityScore') {
            const av = a.communityScore;
            const bv = b.communityScore;
            const aMissing = av === null || av <= 0;
            const bMissing = bv === null || bv <= 0;
            if (aMissing && bMissing) {
                return a.title.localeCompare(b.title);
            }
            if (aMissing) {
                return 1;
            }
            if (bMissing) {
                return -1;
            }
            if (av === bv) {
                return a.title.localeCompare(b.title);
            }
            return (av - bv) * mult;
        }
        if (sortBy === 'totalChapters') {
            const aMissing = a.totalChapters <= 0;
            const bMissing = b.totalChapters <= 0;
            if (aMissing && bMissing) {
                return a.title.localeCompare(b.title);
            }
            if (aMissing) {
                return 1;
            }
            if (bMissing) {
                return -1;
            }
            if (a.totalChapters === b.totalChapters) {
                return a.title.localeCompare(b.title);
            }
            return (a.totalChapters - b.totalChapters) * mult;
        }
        // progress
        const ap = getProgressValue(a);
        const bp = getProgressValue(b);
        if (ap === bp) {
            if (a.lastChapterRead === b.lastChapterRead) {
                return a.title.localeCompare(b.title);
            }
            return (a.lastChapterRead - b.lastChapterRead) * mult;
        }
        return (ap - bp) * mult;
    });
}
