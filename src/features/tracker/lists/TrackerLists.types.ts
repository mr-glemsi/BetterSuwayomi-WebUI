/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export type TrackerListSortBy = 'updatedAt' | 'userScore' | 'communityScore' | 'title' | 'progress' | 'totalChapters';

export type TrackerListSortDir = 'desc' | 'asc';

export type ScoreFilterMode = 'any' | 'rated' | 'unrated';

export type LibraryFilterMode = 'all' | 'in_library' | 'not_in_library';

export type GenreFilterMode = 'AND' | 'OR';

export interface TrackerListFilters {
    includedGenres: string[];
    excludedGenres: string[];
    genreMode: GenreFilterMode;
    userScoreMode: ScoreFilterMode;
    minUserScore: number | null;
    communityScoreMode: ScoreFilterMode;
    minCommunityScore: number | null;
    publishingStatuses: string[];
    formats: string[];
    chapterMin: number | null;
    chapterMax: number | null;
    libraryFilter: LibraryFilterMode;
}

export const DEFAULT_TRACKER_LIST_FILTERS: TrackerListFilters = {
    includedGenres: [],
    excludedGenres: [],
    genreMode: 'AND',
    userScoreMode: 'any',
    minUserScore: null,
    communityScoreMode: 'any',
    minCommunityScore: null,
    publishingStatuses: [],
    formats: [],
    chapterMin: null,
    chapterMax: null,
    libraryFilter: 'all',
};

export interface TrackerListEntryItem {
    trackerId: number;
    remoteId: string;
    libraryId: string | null;
    title: string;
    coverUrl: string;
    trackingUrl: string;
    status: number;
    score: number;
    displayScore: string;
    normalizedUserScore: number | null;
    communityScore: number | null;
    lastChapterRead: number;
    totalChapters: number;
    publishingStatus: string;
    format: string;
    genres: string[];
    updatedAt: string;
    startDate: string;
    finishDate: string;
    private: boolean;
    localMangaId: number | null;
    localTrackRecordId: number | null;
    inLibrary: boolean;
}

export interface TrackerListMeta {
    id: number;
    name: string;
    icon: string;
    isLoggedIn: boolean;
    isTokenExpired: boolean;
    supportsUserList: boolean;
    supportsTrackDeletion: boolean;
    supportsReadingDates: boolean;
    supportsPrivateTracking: boolean;
    scores: string[];
    statuses: Array<{ value: number; name: string }>;
}

export interface TrackerListFacets {
    genres: Array<{ name: string; count: number }>;
    publishingStatuses: Array<{ value: string; count: number }>;
    formats: Array<{ value: string; count: number }>;
    statusCounts: Record<number, number>;
    totalCount: number;
    inLibraryCount: number;
    notInLibraryCount: number;
    ratedUserCount: number;
    ratedCommunityCount: number;
}

export const SCORE_PRESETS = [6.0, 7.0, 7.5, 8.0, 8.5, 9.0] as const;
export const COMMUNITY_SCORE_PRESETS = [6.0, 7.0, 7.5, 8.0, 8.5] as const;
export const PUBLISHING_STATUS_ORDER = ['ongoing', 'completed', 'hiatus', 'cancelled', 'not_yet_released'] as const;
export const FORMAT_ORDER = ['manga', 'manhwa', 'manhua', 'one_shot', 'doujinshi', 'oel'] as const;
