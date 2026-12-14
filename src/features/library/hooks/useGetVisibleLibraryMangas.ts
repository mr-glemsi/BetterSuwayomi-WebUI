/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { StringParam, useQueryParam } from 'use-query-params';
import { useMemo } from 'react';
import { useMetadataServerSettings } from '@/features/settings/services/ServerSettingsMetadata.ts';
import type { ChapterType, MangaType, TrackRecordType } from '@/lib/graphql/generated/graphql-base.types.ts';
import { enhancedCleanup } from '@/base/utils/Strings.ts';
import { createFuzzySearch, fuzzySearch } from '@/base/utils/FuzzySearch.ts';
import { useGetCategoryMetadata } from '@/features/category/services/CategoryMetadata.ts';
import type { LibraryOptions, LibrarySortMode } from '@/features/library/Library.types.ts';
import { FilterMode } from '@/features/library/Library.types.ts';
import type { CategoryIdInfo, CategoryMetadataInfo } from '@/features/category/Category.types.ts';
import type {
    MangaArtistInfo,
    MangaAuthorInfo,
    MangaChapterCountInfo,
    MangaDescriptionInfo,
    MangaDownloadInfo,
    MangaGenreInfo,
    MangaIdInfo,
    MangaInLibraryInfo,
    MangaSourceIdInfo,
    MangaSourceLngInfo,
    MangaSourceNameInfo,
    MangaStatusInfo,
    MangaTitleInfo,
    MangaUnreadInfo,
} from '@/features/manga/Manga.types.ts';
import type { MangaRatingInfo } from '@/lib/graphql/manga/MangaQuery.ts';
import { SearchParam } from '@/base/Base.types.ts';
import { Sources } from '@/features/source/services/Sources';
import pickBy from 'lodash/fp/pickBy';
import { CustomCache } from '@/lib/storage/CustomCache.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import isEqual from 'lodash/fp/isEqual';
import partition from 'lodash/fp/partition';

const triStateFilter = (
    triState: NullAndUndefined<boolean>,
    enabledFilter: () => boolean,
    disabledFilter: () => boolean,
): boolean => {
    switch (triState) {
        case true:
            return enabledFilter();
        case false:
            return disabledFilter();
        default:
            return true;
    }
};

const triStateFilterNumber = (triState: NullAndUndefined<boolean>, count?: number): boolean =>
    triStateFilter(
        triState,
        () => !!count && count >= 1,
        () => count === 0,
    );

const triStateFilterBoolean = (triState: NullAndUndefined<boolean>, status?: boolean): boolean =>
    triStateFilter(
        triState,
        () => !!status,
        () => !status,
    );

const performSearch = (
    queries: NullAndUndefined<string>[] | undefined,
    strings: NullAndUndefined<string>[],
): boolean => {
    const actualQueries = queries?.filter((query) => query != null);
    const actualStrings = strings?.filter((str) => str != null);

    if (!actualQueries?.length) {
        return true;
    }

    const cleanedUpQueries = actualQueries.map(enhancedCleanup);
    const cleanedUpStrings = actualStrings.map(enhancedCleanup).join(', ');

    return cleanedUpQueries.every((query) => cleanedUpStrings.includes(query));
};

type TMangaQueryFilter = MangaTitleInfo &
    MangaGenreInfo &
    MangaDescriptionInfo &
    MangaArtistInfo &
    MangaAuthorInfo &
    MangaSourceIdInfo &
    MangaSourceNameInfo;
const querySearchManga = (
    query: NullAndUndefined<string>,
    { title, genre: genres, description, artist, author, source, sourceId }: TMangaQueryFilter,
): boolean =>
    performSearch([query], [title]) ||
    performSearch(
        query?.split(','),
        genres.map((genre) => enhancedCleanup(genre)),
    ) ||
    performSearch([query], [description]) ||
    performSearch([query], [artist]) ||
    performSearch([query], [author]) ||
    performSearch([query], [source?.displayName]) ||
    performSearch([query], [sourceId]);

const listTriStateBooleanFilter = (
    mode: FilterMode,
    filters: Record<string, NullAndUndefined<boolean>>,
    getStatus: (key: string) => boolean,
): boolean => {
    const [includedFilters, excludedFilters] = partition(
        ([_key, filterState]) => !!filterState,
        Object.entries(filters),
    );

    const includedFilterStates = includedFilters.map(([key, filterState]) =>
        triStateFilterBoolean(filterState, getStatus(key)),
    );
    const hasIncludedFilter =
        !includedFilters.length ||
        (mode === 'OR' ? includedFilterStates.some(Boolean) : includedFilterStates.every(Boolean));
    const hasExcludedFilter =
        !!excludedFilters.length &&
        excludedFilters
            .map(([key, filterState]) => triStateFilterBoolean(filterState, getStatus(key)))
            .some((state) => !state);

    return hasIncludedFilter && !hasExcludedFilter;
};

type TMangaTrackerFilter = { trackRecords: { nodes: Pick<TrackRecordType, 'id' | 'trackerId' | 'score'>[] } };
type TMangaRatingField = { cachedRating?: MangaRatingInfo | null };

const getNormalizedCommunityRating = (manga: TMangaRatingField): number | null => {
    const rating = manga.cachedRating;
    if (!rating) {
        return null;
    }
    if (Number.isFinite(rating.normalizedScore) && rating.normalizedScore > 0) {
        return rating.normalizedScore;
    }
    if (rating.maxScore > 0 && Number.isFinite(rating.score) && rating.score > 0) {
        return (rating.score / rating.maxScore) * 100;
    }
    return null;
};

const getNormalizedTrackerScore = (manga: TMangaTrackerFilter): number | null => {
    let best: number | null = null;
    for (const record of manga.trackRecords.nodes) {
        const raw = record.score;
        if (!Number.isFinite(raw) || raw <= 0) {
            continue;
        }
        const normalized = record.trackerId === 2 || record.trackerId === 11 || raw > 10 ? raw : raw * 10;
        const clamped = Math.min(100, Math.max(0, normalized));
        if (best == null || clamped > best) {
            best = clamped;
        }
    }
    return best;
};

const getReadingProgress = (manga: MangaUnreadInfo): number => {
    const total = manga.chapters.totalCount;
    if (!total || total <= 0) {
        return 0;
    }
    const readCount = Math.max(0, total - manga.unreadCount);
    return Math.min(1, readCount / total);
};

const trackerFilter = (trackFilter: LibraryOptions['hasTrackerBinding'], manga: TMangaTrackerFilter): boolean =>
    listTriStateBooleanFilter(trackFilter.mode, trackFilter.filters, (trackFilterId) =>
        manga.trackRecords.nodes.some((trackRecord) => trackRecord.trackerId === Number(trackFilterId)),
    );

const statusFilter = (statusFilters: LibraryOptions['hasStatus'], manga: MangaStatusInfo): boolean =>
    listTriStateBooleanFilter(FilterMode.OR, statusFilters, (status) => status === manga.status);

const sourceFilter = (sourceFilters: LibraryOptions['hasSource'], manga: MangaSourceIdInfo): boolean =>
    listTriStateBooleanFilter(FilterMode.OR, sourceFilters, (sourceId) => sourceId === manga.sourceId);

const genreFilter = (genreFilters: LibraryOptions['hasGenre'], manga: MangaGenreInfo): boolean => {
    const mangaGenres = new Set(manga.genre.map((g) => g.trim().toLowerCase()).filter(Boolean));
    return listTriStateBooleanFilter(genreFilters.mode, genreFilters.filters, (genre) =>
        mangaGenres.has(genre.trim().toLowerCase()),
    );
};

const languageFilter = (languageFilters: LibraryOptions['hasLanguage'], manga: MangaSourceLngInfo): boolean => {
    const sourceLang = manga.source?.lang?.trim().toLowerCase() ?? '';
    return listTriStateBooleanFilter(
        FilterMode.OR,
        languageFilters,
        (lang) => !!sourceLang && lang.trim().toLowerCase() === sourceLang,
    );
};

const ratingFilter = (minCommunityRating: NullAndUndefined<number>, manga: TMangaRatingField): boolean => {
    if (minCommunityRating == null) {
        return true;
    }
    const score = getNormalizedCommunityRating(manga);
    return score != null && score >= minCommunityRating;
};

const chapterCountFilter = (
    minChapterCount: NullAndUndefined<number>,
    maxChapterCount: NullAndUndefined<number>,
    manga: MangaChapterCountInfo,
): boolean => {
    const count = manga.chapters.totalCount;
    if (minChapterCount != null && count < minChapterCount) {
        return false;
    }
    if (maxChapterCount != null && count > maxChapterCount) {
        return false;
    }
    return true;
};

type TMangaFilterOptions = Pick<
    LibraryOptions,
    | 'hasUnreadChapters'
    | 'hasReadChapters'
    | 'hasDownloadedChapters'
    | 'hasBookmarkedChapters'
    | 'hasDuplicateChapters'
    | 'hasTrackerBinding'
    | 'hasStatus'
    | 'hasSource'
    | 'hasGenre'
    | 'hasLanguage'
    | 'minCommunityRating'
    | 'minChapterCount'
    | 'maxChapterCount'
>;
type TMangaFilter = Pick<MangaType, 'bookmarkCount' | 'hasDuplicateChapters'> &
    TMangaTrackerFilter &
    TMangaRatingField &
    MangaGenreInfo &
    MangaStatusInfo &
    MangaSourceIdInfo &
    MangaSourceLngInfo &
    MangaChapterCountInfo &
    MangaDownloadInfo &
    MangaUnreadInfo;
const filterManga = (
    manga: TMangaFilter,
    {
        hasDownloadedChapters,
        hasUnreadChapters,
        hasReadChapters,
        hasBookmarkedChapters,
        hasDuplicateChapters,
        hasTrackerBinding,
        hasStatus,
        hasSource,
        hasGenre,
        hasLanguage,
        minCommunityRating,
        minChapterCount,
        maxChapterCount,
    }: TMangaFilterOptions,
): boolean =>
    triStateFilterNumber(hasDownloadedChapters, manga.downloadCount) &&
    triStateFilterNumber(hasUnreadChapters, manga.unreadCount) &&
    triStateFilterNumber(hasReadChapters, manga.chapters.totalCount - manga.unreadCount) &&
    triStateFilterNumber(hasBookmarkedChapters, manga.bookmarkCount) &&
    triStateFilterBoolean(hasDuplicateChapters, manga.hasDuplicateChapters) &&
    trackerFilter(hasTrackerBinding, manga) &&
    statusFilter(hasStatus, manga) &&
    sourceFilter(hasSource, manga) &&
    genreFilter(hasGenre, manga) &&
    languageFilter(hasLanguage, manga) &&
    ratingFilter(minCommunityRating, manga) &&
    chapterCountFilter(minChapterCount, maxChapterCount, manga);

const FUZZY_SEARCH_WEIGHTS = [
    { name: 'title', weight: 10 },
    { name: 'author', weight: 4 },
    { name: 'artist', weight: 4 },
    { name: 'genre', weight: 2.5 },
    { name: 'source.displayName', weight: 1 },
    { name: 'sourceId', weight: 1 },
    { name: 'description', weight: 0.5 },
];

type TMangasFilter = TMangaQueryFilter & TMangaFilter;

const filterMangas = <Manga extends TMangasFilter>(
    mangas: Manga[],
    isSearching: boolean,
    options: TMangaFilterOptions & { ignoreFilters: boolean },
): Manga[] => {
    const ignoreFiltersWhileSearching = options.ignoreFilters && isSearching;

    return mangas.filter((manga) => ignoreFiltersWhileSearching || filterManga(manga, options));
};

const sortByNumber = (a: number | string = 0, b: number | string = 0) => Number(a) - Number(b);

const sortByString = (a: string, b: string): number => a.localeCompare(b, undefined, { sensitivity: 'base' });

const sortByRandom = () => Math.floor(Math.random() * 3 - 1);

type TMangaSort = MangaTitleInfo &
    MangaInLibraryInfo &
    MangaUnreadInfo &
    TMangaTrackerFilter &
    TMangaRatingField &
    MangaChapterCountInfo & {
        lastReadChapter?: Pick<ChapterType, 'lastReadAt'> | null;
        latestUploadedChapter?: Pick<ChapterType, 'uploadDate'> | null;
        latestFetchedChapter?: Pick<ChapterType, 'fetchedAt'> | null;
    };

const sortNullableNumber = <Manga>(
    getValue: (manga: Manga) => number | null,
    a: Manga,
    b: Manga,
    desc: NullAndUndefined<boolean>,
): number => {
    const valA = getValue(a);
    const valB = getValue(b);
    if (valA == null && valB == null) {
        return 0;
    }
    if (valA == null) {
        return 1;
    }
    if (valB == null) {
        return -1;
    }
    const cmp = valA - valB;
    return desc ? -cmp : cmp;
};

const sortManga = <Manga extends TMangaSort>(
    manga: Manga[],
    sort: NullAndUndefined<LibrarySortMode>,
    desc: NullAndUndefined<boolean>,
): Manga[] => {
    const result = [...manga];

    const primaryComparator = ((): ((a: Manga, b: Manga) => number) => {
        switch (sort) {
            case 'alphabetically':
                return (a, b) => sortByString(a.title, b.title);
            case 'dateAdded':
                return (a, b) => sortByNumber(a.inLibraryAt, b.inLibraryAt);
            case 'unreadChapters':
                return (a, b) => sortByNumber(a.unreadCount, b.unreadCount);
            case 'lastRead':
                return (a, b) => sortByNumber(a.lastReadChapter?.lastReadAt, b.lastReadChapter?.lastReadAt);
            case 'latestUploadedChapter':
                return (a, b) => sortByNumber(a.latestUploadedChapter?.uploadDate, b.latestUploadedChapter?.uploadDate);
            case 'latestFetchedChapter':
                return (a, b) => sortByNumber(a.latestFetchedChapter?.fetchedAt, b.latestFetchedChapter?.fetchedAt);
            case 'totalChapters':
                return (a, b) => sortByNumber(a.chapters.totalCount, b.chapters.totalCount);
            case 'readingProgress':
                return (a, b) => getReadingProgress(a) - getReadingProgress(b);
            case 'random':
                return () => sortByRandom();
            default:
                return () => 0;
        }
    })();

    result.sort((a, b) => {
        if (sort === 'communityRating') {
            const cmp = sortNullableNumber(getNormalizedCommunityRating, a, b, desc);
            if (cmp !== 0) {
                return cmp;
            }
            return sortByString(a.title, b.title);
        }
        if (sort === 'trackerScore') {
            const cmp = sortNullableNumber(getNormalizedTrackerScore, a, b, desc);
            if (cmp !== 0) {
                return cmp;
            }
            return sortByString(a.title, b.title);
        }

        const cmp = primaryComparator(a, b);
        if (cmp !== 0) {
            if (desc) {
                return -cmp;
            }
            return cmp;
        }

        return sortByString(a.title, b.title);
    });

    return result;
};

const SORT_CACHE = new CustomCache();
type SortOptions = Pick<LibraryOptions, 'sortBy' | 'sortDesc'>;
const useSortedMangas = <Manga extends MangaIdInfo & TMangasFilter & TMangaSort>(
    categoryId: number | undefined,
    mangas: Manga[],
    options: SortOptions,
): Manga[] => {
    const CACHE_MANGAS_KEY = `library-category-${categoryId}-mangas`;
    const CACHE_MANGA_IDS_KEY = `library-category-${categoryId}-manga-ids`;
    const CACHE_MANGAS_SORTED_KEY = `library-category-${categoryId}-mangas-sorted`;
    const CACHE_SORT_OPTIONS_KEY = `library-category-${categoryId}-sort-options`;

    const mangaIds = useMemo(() => Mangas.getIds(mangas), [mangas]);

    const cachedMangas = SORT_CACHE.getResponseFor<Manga[]>(CACHE_MANGAS_KEY, undefined);
    const cachedMangaIds = SORT_CACHE.getResponseFor<MangaIdInfo['id'][]>(CACHE_MANGA_IDS_KEY, undefined);
    const cachedSortOptions = SORT_CACHE.getResponseFor<SortOptions>(CACHE_SORT_OPTIONS_KEY, undefined);

    const previousSortBy = cachedSortOptions?.sortBy;
    const previousSortDesc = cachedSortOptions?.sortDesc;

    const haveMangasChanged = !isEqual(mangas, cachedMangas);
    const haveMangaIdsChanged = !isEqual(mangaIds, cachedMangaIds);
    const haveSortOptionsChanged = previousSortBy !== options.sortBy || previousSortDesc !== options.sortDesc;
    // random keeps its cached order so the list does not reshuffle on every data update
    const reapplySorting =
        haveMangaIdsChanged || haveSortOptionsChanged || (haveMangasChanged && options.sortBy !== 'random');

    const sortedMangas = (() => {
        if (reapplySorting) {
            const { sortBy, sortDesc } = options;

            SORT_CACHE.cacheResponse(CACHE_SORT_OPTIONS_KEY, undefined, { sortBy, sortDesc });

            return sortManga(mangas, sortBy, sortDesc);
        }

        return SORT_CACHE.getResponseFor<Manga[]>(CACHE_MANGAS_SORTED_KEY, undefined) ?? STABLE_EMPTY_ARRAY;
    })();

    const sortedMangasUpdatedReferences = useMemo(() => {
        if (haveMangasChanged) {
            return sortedMangas.map((sortedManga) => mangas.find((manga) => manga.id === sortedManga.id)!);
        }

        return sortedMangas;
    }, [haveMangasChanged, sortedMangas, mangas]);

    SORT_CACHE.cacheResponse(CACHE_MANGAS_KEY, undefined, mangas);
    SORT_CACHE.cacheResponse(CACHE_MANGA_IDS_KEY, undefined, mangaIds);
    SORT_CACHE.cacheResponse(CACHE_MANGAS_SORTED_KEY, undefined, sortedMangasUpdatedReferences);

    return sortedMangasUpdatedReferences;
};

const DEFAULT_CATEGORY: CategoryIdInfo = { id: -1 };
export const useGetVisibleLibraryMangas = <Manga extends MangaIdInfo & TMangasFilter & TMangaSort>(
    mangas: Manga[],
    category?: CategoryMetadataInfo,
): {
    visibleMangas: Manga[];
    searchSuggestions: Manga[];
    showFilteredOutMessage: boolean;
    filterKey: string;
} => {
    const [query] = useQueryParam(SearchParam.QUERY, StringParam);
    const { hasSource: hasSourceFilter, ...options } = useGetCategoryMetadata(category ?? DEFAULT_CATEGORY);
    const {
        hasUnreadChapters,
        hasReadChapters,
        hasDownloadedChapters,
        hasBookmarkedChapters,
        hasTrackerBinding,
        hasDuplicateChapters,
        hasStatus,
        hasGenre,
        hasLanguage,
        minCommunityRating,
        minChapterCount,
        maxChapterCount,
    } = options;
    const { settings } = useMetadataServerSettings();
    const { sources } = Sources.useGetMigratableSources();

    const hasSource = useMemo(
        () => pickBy((_state, sourceId) => sources.some((source) => source.id === sourceId), hasSourceFilter),
        [hasSourceFilter, sources],
    );

    const sortedMangas = useSortedMangas(category?.id, mangas, options);

    const isSearching = !!query?.length;
    const isFuzzySearchActive = settings.fuzzySearch && isSearching;

    const filteredMangas = useMemo(
        () =>
            filterMangas(sortedMangas, isSearching, {
                ...options,
                hasSource,
                ignoreFilters: settings.ignoreFilters,
            }),
        [
            sortedMangas,
            isSearching,
            hasUnreadChapters,
            hasReadChapters,
            hasDownloadedChapters,
            hasBookmarkedChapters,
            hasTrackerBinding,
            hasDuplicateChapters,
            hasStatus,
            hasSource,
            hasGenre,
            hasLanguage,
            minCommunityRating,
            minChapterCount,
            maxChapterCount,
            settings.ignoreFilters,
        ],
    );

    const fuzzySearchIndex = useMemo(
        () => (isFuzzySearchActive ? createFuzzySearch(filteredMangas, FUZZY_SEARCH_WEIGHTS) : null),
        [isFuzzySearchActive, filteredMangas],
    );

    const visibleMangas = useMemo(() => {
        if (fuzzySearchIndex && query) {
            return fuzzySearch(fuzzySearchIndex, query);
        }

        return filteredMangas.filter((manga) => querySearchManga(query, manga));
    }, [fuzzySearchIndex, filteredMangas, query]);

    // Suggestions are based on the "unsearched" mangas; otherwise, the search query would incorrectly shrink the suggestions
    const searchSuggestions = useMemo(
        () => (settings.ignoreFilters ? mangas : filteredMangas),
        [settings.ignoreFilters, filteredMangas, mangas],
    );

    const isATrackFilterActive = Object.values(hasTrackerBinding.filters).some(
        (trackFilterState) => trackFilterState != null,
    );
    const isASourceFilterActive = Object.values(hasSource).some((sourceFilterState) => sourceFilterState != null);
    const isAStatusFilterActive = Object.values(hasStatus).some((statusState) => statusState != null);
    const isAGenreFilterActive = Object.values(hasGenre.filters).some((genreState) => genreState != null);
    const isALanguageFilterActive = Object.values(hasLanguage).some((langState) => langState != null);
    const showFilteredOutMessage =
        (hasUnreadChapters != null ||
            hasReadChapters != null ||
            hasDownloadedChapters != null ||
            hasBookmarkedChapters != null ||
            hasDuplicateChapters != null ||
            minCommunityRating != null ||
            minChapterCount != null ||
            maxChapterCount != null ||
            !!query ||
            isAStatusFilterActive ||
            isATrackFilterActive ||
            isASourceFilterActive ||
            isAGenreFilterActive ||
            isALanguageFilterActive) &&
        visibleMangas.length === 0 &&
        mangas.length > 0;

    return {
        visibleMangas,
        searchSuggestions,
        showFilteredOutMessage,
        filterKey: `${JSON.stringify(options)}${JSON.stringify(hasSource)}${query}${settings.ignoreFilters}${settings.fuzzySearch}`,
    };
};
