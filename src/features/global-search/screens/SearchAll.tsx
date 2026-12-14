/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import { rankTitles, suggestTitles } from '@/features/global-search/SmartSearch.ts';
import { GET_MANGAS_BASE } from '@/lib/graphql/manga/MangaQuery.ts';
import type { GetMangasBaseQuery, GetMangasBaseQueryVariables } from '@/lib/graphql/generated/graphql.ts';
import CardActionArea from '@mui/material/CardActionArea';
import Typography from '@mui/material/Typography';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { StringParam, useQueryParam } from 'use-query-params';
import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Paper from '@mui/material/Paper';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import PushPinIcon from '@mui/icons-material/PushPin';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import FilterListIcon from '@mui/icons-material/FilterList';
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda';
import ViewModuleIcon from '@mui/icons-material/ViewModule';
import { SeriesSourcePickerDialog } from '@/features/browse/components/SeriesSourcePickerDialog.tsx';
import { groupSeriesList, type SeriesGroup } from '@/features/browse/discover/SeriesGrouping.ts';
import { useOffsetComponent } from '@/base/components/OffsetComponent.tsx';
import IconButton from '@mui/material/IconButton';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { d } from 'koration';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { AppbarSearch } from '@/base/components/AppbarSearch.tsx';
import { useDebounce } from '@/base/hooks/useDebounce.ts';
import { useSessionStorage } from '@/base/hooks/useStorage.tsx';
import type { MangaCardProps, MangaIdInfo } from '@/features/manga/Manga.types.ts';
import { EmptyView } from '@/base/components/feedback/EmptyView.tsx';
import { STABLE_EMPTY_ARRAY, STABLE_EMPTY_OBJECT } from '@/base/Base.constants.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { BaseMangaGrid } from '@/features/manga/components/BaseMangaGrid.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { translateExtensionLanguage } from '@/features/extension/Extensions.utils.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { Sources } from '@/features/source/services/Sources.ts';
import type {
    SourceDisplayNameInfo,
    SourceIdInfo,
    SourceLanguageInfo,
    SourceMetaInfo,
    SourceNameInfo,
} from '@/features/source/Source.types.ts';
import {
    createUpdateMetadataServerSettings,
    useMetadataServerSettings,
} from '@/features/settings/services/ServerSettingsMetadata.ts';
import { useAppTitleAndAction } from '@/features/navigation-bar/hooks/useAppTitleAndAction.ts';
import { getSourceMetadata } from '@/features/source/services/SourceMetadata.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';
import type { MetadataBrowseSettings } from '@/features/browse/Browse.types.ts';
import { SourceLanguageSelect } from '@/features/source/components/SourceLanguageSelect.tsx';
import { SearchParam } from '@/base/Base.types.ts';
import { MigrationManager } from '@/features/migration/MigrationManager.ts';
import { assertIsDefined } from '@/base/Asserts.ts';
import { ReactRouter } from '@/lib/react-router/ReactRouter.ts';
import type { RouteStateSourcesSearchAll } from '@/features/global-search/SearchAll.types.ts';
import groupBy from 'lodash/fp/groupBy';
import mapValues from 'lodash/fp/mapValues';
import type { TMigratableSource } from '@/features/migration/Migration.types.ts';
import { plural } from '@lingui/core/macro';
import { Notifications } from '@/base/notification/Notifications.ts';

type SearchedManga = MangaCardProps['manga'];
type SourceLoadingState = {
    isLoading: boolean;
    hasResults: boolean;
    emptySearch: boolean;
    error: any;
    mangas: SearchedManga[];
};
type SourceToLoadingStateMap = Map<string, SourceLoadingState>;

const compareSourceByName = (sourceA: SourceDisplayNameInfo, sourceB: SourceDisplayNameInfo): number =>
    sourceA.displayName.localeCompare(sourceB.displayName);

const compareSourcesBySearchResult = (
    sourceA: SourceIdInfo & SourceMetaInfo,
    sourceB: SourceIdInfo & SourceMetaInfo,
    sourceToFetchedStateMap: SourceToLoadingStateMap,
): -1 | 0 | 1 => {
    const isSourceAPinned = getSourceMetadata(sourceA).isPinned;
    const isSourceBPinned = getSourceMetadata(sourceB).isPinned;

    const sourceAState = sourceToFetchedStateMap.get(sourceA.id);
    const sourceBState = sourceToFetchedStateMap.get(sourceB.id);

    const isSourceAFetched = !sourceAState?.isLoading;
    const hasSourceAError = !!sourceAState?.error;
    const isSourceASearchResultEmpty = !sourceAState?.hasResults && !hasSourceAError;

    const isSourceBFetched = !sourceBState?.isLoading;
    const hasSourceBError = !!sourceBState?.error;
    const isSourceBSearchResultEmpty = !sourceBState?.hasResults && !hasSourceBError;

    if (isSourceAFetched && !isSourceBFetched) {
        return -1;
    }
    if (!isSourceAFetched && isSourceBFetched) {
        return 1;
    }

    if (isSourceASearchResultEmpty && !isSourceBSearchResultEmpty) {
        return 1;
    }
    if (isSourceBSearchResultEmpty && !isSourceASearchResultEmpty) {
        return -1;
    }

    if (!hasSourceAError && hasSourceBError) {
        return -1;
    }
    if (hasSourceAError && !hasSourceBError) {
        return 1;
    }

    if (isSourceAPinned && !isSourceBPinned) {
        return -1;
    }
    if (!isSourceAPinned && isSourceBPinned) {
        return 1;
    }

    return 0;
};
const TRIGGER_SEARCH_THRESHOLD = d(1).seconds.inWholeMilliseconds;
const NOOP_LOAD_MORE = () => undefined;
const EMPTY_LOADING_STATE_MAP: SourceToLoadingStateMap = new Map();
const MAX_CACHED_SEARCH_SNAPSHOTS = 5;
const cachedSearchSnapshots = new Map<string, SourceToLoadingStateMap>();

function saveSearchSnapshot(query: string, map: SourceToLoadingStateMap): void {
    cachedSearchSnapshots.delete(query);
    cachedSearchSnapshots.set(query, map);
    if (cachedSearchSnapshots.size > MAX_CACHED_SEARCH_SNAPSHOTS) {
        const oldestKey = cachedSearchSnapshots.keys().next().value;
        if (oldestKey !== undefined) {
            cachedSearchSnapshots.delete(oldestKey);
        }
    }
}

function areSourceLoadingStatesEqual(prev: SourceLoadingState | undefined, next: SourceLoadingState): boolean {
    if (!prev) {
        return false;
    }
    if (
        prev.isLoading !== next.isLoading ||
        prev.hasResults !== next.hasResults ||
        prev.emptySearch !== next.emptySearch ||
        prev.error !== next.error
    ) {
        return false;
    }
    if (prev.mangas === next.mangas) {
        return true;
    }
    return prev.mangas.length === next.mangas.length && prev.mangas.every((item, idx) => item === next.mangas[idx]);
}

type PendingSourceStateUpdate = {
    forSearchString: string | null | undefined;
    loadState: SourceLoadingState;
};

const SourceSearchPreview = React.memo(
    ({
        source,
        onSearchRequestFinished,
        searchString,
        emptyQuery,
        mode,
        shouldShowOnlySourcesWithResults,
        onMigrateSelect,
        mangaId,
        libraryMangaCount,
        smartSearch,
        headless = false,
        onOpenSourcePicker,
    }: {
        source: SourceIdInfo & SourceDisplayNameInfo & SourceNameInfo & SourceLanguageInfo;
        onSearchRequestFinished: (
            source: SourceIdInfo,
            forSearchString: string | null | undefined,
            state: SourceLoadingState,
        ) => void;
        searchString: string | null | undefined;
        emptyQuery: boolean;
        mangaId?: MangaIdInfo['id'];
        libraryMangaCount?: number;
        smartSearch: boolean;
        headless?: boolean;
        onOpenSourcePicker?: (mangaId: number) => void;
    } & Pick<MangaCardProps, 'mode' | 'onMigrateSelect'> &
        Pick<MetadataBrowseSettings, 'shouldShowOnlySourcesWithResults'>) => {
        const { t } = useLingui();

        const { id, name, lang } = source;

        const currentSearchString = useRef(searchString);
        const currentAbortRequest = useRef<(reason: any) => void>(() => {});

        const didSearchChange = currentSearchString.current !== searchString;
        if (didSearchChange) {
            currentSearchString.current = searchString;
            currentAbortRequest.current(new Error(`SourceSearchPreview(${id}, ${name}): search string changed`));
        }

        const [refetch, results] = requestManager.useSourceSearch(id, searchString ?? '', undefined, 1, {
            skipRequest: !searchString,
            addAbortSignal: true,
        });

        const { data: searchResult, isLoading, error, abortRequest } = results[0]!;
        currentAbortRequest.current = abortRequest;

        const tmpMangas = searchResult?.fetchSourceManga?.mangas ?? STABLE_EMPTY_ARRAY;
        const mangas = useMemo(() => {
            const entries = tmpMangas.filter((manga) => manga.id !== mangaId);
            return smartSearch && searchString && !headless ? rankTitles(entries, searchString) : entries;
        }, [tmpMangas, mangaId, smartSearch, searchString, headless]);
        const noMangasFound = !error && !isLoading && !mangas.length;

        useEffect(() => {
            onSearchRequestFinished(source, searchString, {
                isLoading,
                hasResults: !noMangasFound,
                emptySearch: !searchString,
                error,
                mangas: mangas as SearchedManga[],
            });
        }, [isLoading, noMangasFound, searchString, error, mangas]);

        useEffect(
            () => () => currentAbortRequest.current?.(new Error(`SourceSearchPreview(${id}, ${name}): search closed`)),
            [],
        );

        let errorMessage: string | undefined;
        if (error) {
            errorMessage = t`Could not search source`;
        } else if (noMangasFound) {
            errorMessage = t`No manga found`;
        }

        if (headless || (!isLoading && !searchString) || emptyQuery) {
            return null;
        }

        if (shouldShowOnlySourcesWithResults && (noMangasFound || error)) {
            return null;
        }

        return (
            <Box sx={{ pb: 2 }}>
                <Card sx={{ mb: 1 }}>
                    <CardActionArea
                        component={Link}
                        to={AppRoutes.sources.children.browse.path(id, searchString)}
                        state={AppRoutes.sources.children.browse.state({
                            mode,
                            mangaId,
                        })}
                        sx={{ p: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                    >
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Typography variant="h5" noWrap>
                                {name}
                            </Typography>
                            <Typography variant="caption">
                                {translateExtensionLanguage(lang)}
                                {libraryMangaCount &&
                                    ` — ${plural(libraryMangaCount, {
                                        one: '# entry in library',
                                        other: '# entries in library',
                                    })}`}
                            </Typography>
                        </Box>
                        <CustomTooltip title={t`Show more`}>
                            <IconButton {...MUIUtil.preventRippleProp()} aria-label={t`Show more`}>
                                <ArrowForwardIcon />
                            </IconButton>
                        </CustomTooltip>
                    </CardActionArea>
                </Card>
                {errorMessage ? (
                    <EmptyView
                        sx={{ alignItems: 'start', height: undefined }}
                        noFaces
                        message={errorMessage}
                        messageExtra={getErrorMessage(error)}
                        retry={
                            error
                                ? () =>
                                      refetch(1).catch(
                                          defaultPromiseErrorHandler(`SourceSearchPreview(${source.id})::refetch`),
                                      )
                                : undefined
                        }
                    />
                ) : (
                    <BaseMangaGrid
                        // the key only needs searchString to reset horizontal preview when query changes
                        key={searchString ?? ''}
                        gridWrapperProps={{ sx: { px: 0 } }}
                        mangas={mangas}
                        isLoading={isLoading}
                        hasNextPage={false}
                        loadMore={NOOP_LOAD_MORE}
                        horizontal
                        noFaces
                        message={errorMessage}
                        inLibraryIndicator
                        mode={mode}
                        onMigrateSelect={onMigrateSelect}
                        onOpenSourcePicker={onOpenSourcePicker}
                    />
                )}
            </Box>
        );
    },
);

export const SearchAll = ({
    migrationDestinationSourceIds,
}: {
    migrationDestinationSourceIds?: SourceIdInfo['id'][];
}) => {
    const { t } = useLingui();
    const navigate = useNavigate();
    const { state } = useLocation<RouteStateSourcesSearchAll>();
    const { topOffset } = useOffsetComponent();

    const { mangaId } = useParams<{ mangaId?: string }>() ?? STABLE_EMPTY_OBJECT;
    const [query] = useQueryParam(SearchParam.QUERY, StringParam);
    const searchString = useDebounce(query, TRIGGER_SEARCH_THRESHOLD);

    const { languages: shownLangs, setLanguages: setShownLangs } = Sources.useLanguages();
    const {
        settings: { showNsfw, shouldShowOnlySourcesWithResults, fuzzySearch },
    } = useMetadataServerSettings();

    const migratableSourcesRequest = Sources.useGetMigratableSources();
    const { data, loading, error, refetch } = requestManager.useGetSourceList();
    const tmpSources = data?.sources.nodes ?? STABLE_EMPTY_ARRAY;
    const sources = useMemo(
        () =>
            tmpSources.filter(
                (source) => !migrationDestinationSourceIds || migrationDestinationSourceIds.includes(source.id),
            ),
        [tmpSources, migrationDestinationSourceIds],
    );

    const [searchState, setSearchState] = useState<{
        query: string | null | undefined;
        map: SourceToLoadingStateMap;
    }>(() => ({
        query: searchString,
        map: (searchString ? cachedSearchSnapshots.get(searchString) : undefined) ?? EMPTY_LOADING_STATE_MAP,
    }));
    const sourceToLoadingStateMap = useMemo(() => {
        if (searchState.query === searchString) {
            return searchState.map;
        }
        return (searchString ? cachedSearchSnapshots.get(searchString) : undefined) ?? EMPTY_LOADING_STATE_MAP;
    }, [searchState, searchString]);
    const debouncedSourceToLoadingStateMap = useDebounce(sourceToLoadingStateMap, 500);
    const activeSearchStringRef = useRef(searchString);
    activeSearchStringRef.current = searchString;
    const isMountedRef = useRef(false);
    const pendingStateUpdatesRef = useRef<Map<string, PendingSourceStateUpdate>>(new Map());
    const microtaskScheduledRef = useRef(false);
    const [viewMode, setViewMode] = useSessionStorage<'grouped' | 'by-source'>('search-all-view-mode', 'grouped');
    const [pickerGroup, setPickerGroup] = useState<SeriesGroup | null>(null);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            microtaskScheduledRef.current = false;
            pendingStateUpdatesRef.current.clear();
        };
    }, []);

    const sourceById = useMemo(() => new Map(sources.map((src) => [src.id, src])), [sources]);

    const sourceLanguages = useMemo(() => Sources.getLanguages(sources, { excludeLocalSource: true }), [sources]);

    const hasPinnedSources = useMemo(() => !!Sources.filter(sources, { pinned: true }).length, [sources]);

    const migratableSourceBySourceId = useMemo(
        () => mapValues((items: TMigratableSource[]) => items[0], groupBy('id', migratableSourcesRequest.sources)),
        [migratableSourcesRequest.sources],
    );
    const {
        title = t`Global Search`,
        shouldShowOnlyPinnedSources = hasPinnedSources,
        mode = 'source',
    } = state ?? STABLE_EMPTY_OBJECT;
    const isMigrateMode = ['migrate.select.single', 'migrate.select.bulk'].includes(mode);
    const isGroupedMode = viewMode === 'grouped' && !isMigrateMode;

    const filteredSources = useMemo(
        () =>
            Sources.filter(sources, {
                isNsfw: showNsfw ? undefined : false,
                languages: shownLangs,
                keepLocalSource: true,
                pinned: shouldShowOnlyPinnedSources ? true : undefined,
                enabled: true,
            }),
        [sources, shownLangs, shouldShowOnlyPinnedSources, showNsfw],
    );
    const [smartEnabled, setSmartEnabled] = useSessionStorage('search-all-smart-enabled', true);
    const smartSearch = fuzzySearch && smartEnabled && !isMigrateMode;
    const { data: library } = requestManager.useGetMangas<GetMangasBaseQuery, GetMangasBaseQueryVariables>(
        GET_MANGAS_BASE,
        { filter: { inLibrary: { equalTo: true } } },
        { skip: !smartSearch, fetchPolicy: 'cache-first' },
    );
    const titles = useMemo(() => {
        if (!smartSearch || !library) {
            return STABLE_EMPTY_ARRAY;
        }
        const allowed = new Set(filteredSources.map((source) => source.id));
        return [
            ...new Set(library.mangas.nodes.filter((item) => allowed.has(item.sourceId)).map((item) => item.title)),
        ];
    }, [smartSearch, library, filteredSources]);
    const suggestions = useMemo(() => suggestTitles(titles, searchString ?? ''), [titles, searchString]);
    const sourcesSortedByName = useMemo(() => [...filteredSources].toSorted(compareSourceByName), [filteredSources]);
    const sourcesSortedByResult = useMemo(
        () =>
            [...sourcesSortedByName].sort((sourceA, sourceB) =>
                compareSourcesBySearchResult(sourceA, sourceB, debouncedSourceToLoadingStateMap),
            ),
        [sourcesSortedByName, debouncedSourceToLoadingStateMap],
    );

    const updateSourceLoadingState = useCallback(
        ({ id }: SourceIdInfo, forSearchString: string | null | undefined, loadState: SourceLoadingState) => {
            pendingStateUpdatesRef.current.set(id, { forSearchString, loadState });
            if (microtaskScheduledRef.current) {
                return;
            }
            microtaskScheduledRef.current = true;
            queueMicrotask(() => {
                microtaskScheduledRef.current = false;
                if (!isMountedRef.current) {
                    pendingStateUpdatesRef.current.clear();
                    return;
                }
                const pending = pendingStateUpdatesRef.current;
                if (!pending.size) {
                    return;
                }
                const activeQuery = activeSearchStringRef.current;
                const batch = new Map(pending);
                pending.clear();

                const matchingUpdates: [string, SourceLoadingState][] = [];
                for (const [sourceId, update] of batch) {
                    if (update.forSearchString === activeQuery) {
                        matchingUpdates.push([sourceId, update.loadState]);
                    }
                }
                if (!matchingUpdates.length) {
                    return;
                }

                setSearchState((currentState) => {
                    const baseMap =
                        currentState.query === activeQuery
                            ? currentState.map
                            : ((activeQuery ? cachedSearchSnapshots.get(activeQuery) : undefined) ??
                              EMPTY_LOADING_STATE_MAP);
                    let nextMap: SourceToLoadingStateMap | null = null;
                    for (const [sourceId, nextState] of matchingUpdates) {
                        if (areSourceLoadingStatesEqual(baseMap.get(sourceId), nextState)) {
                            continue;
                        }
                        if (!nextMap) {
                            nextMap = new Map(baseMap);
                        }
                        nextMap.set(sourceId, nextState);
                    }
                    if (!nextMap) {
                        if (currentState.query === activeQuery) {
                            return currentState;
                        }
                        return { query: activeQuery, map: baseMap };
                    }
                    if (activeQuery) {
                        saveSearchSnapshot(activeQuery, nextMap);
                    }
                    return { query: activeQuery, map: nextMap };
                });
            });
        },
        [],
    );

    const updateMetadataSettings = createUpdateMetadataServerSettings<'shouldShowOnlySourcesWithResults'>((e) =>
        Notifications.error(t`Failed to save changes`, getErrorMessage(e)),
    );

    const hasAnyLoaded = useMemo(
        () => [...debouncedSourceToLoadingStateMap.values()].some((entry) => !entry.isLoading),
        [debouncedSourceToLoadingStateMap],
    );
    const hasAnyResult = useMemo(
        () => [...debouncedSourceToLoadingStateMap.values()].some((entry) => entry.hasResults),
        [debouncedSourceToLoadingStateMap],
    );

    const groupedSeries = useMemo(() => {
        if (!isGroupedMode) {
            return STABLE_EMPTY_ARRAY as SeriesGroup<SearchedManga>[];
        }
        const combined: SearchedManga[] = [];
        for (const src of sourcesSortedByName) {
            const entry = sourceToLoadingStateMap.get(src.id);
            if (entry?.mangas.length && !entry.error && !entry.emptySearch) {
                combined.push(...entry.mangas);
            }
        }
        const ordered = smartSearch && searchString ? rankTitles(combined, searchString) : combined;
        return groupSeriesList(ordered);
    }, [isGroupedMode, sourcesSortedByName, sourceToLoadingStateMap, smartSearch, searchString]);

    const groupedPrimaryItems = useMemo(() => groupedSeries.map((group) => group.primary), [groupedSeries]);
    const groupedByPrimaryId = useMemo(
        () => new Map(groupedSeries.map((group) => [group.primary.id, group])),
        [groupedSeries],
    );
    const singleItemMap = useMemo(() => {
        const map = new Map<number, SearchedManga>();
        for (const entry of sourceToLoadingStateMap.values()) {
            for (const item of entry.mangas) {
                map.set(item.id, item);
            }
        }
        return map;
    }, [sourceToLoadingStateMap]);

    const groupedByPrimaryIdRef = useRef(groupedByPrimaryId);
    groupedByPrimaryIdRef.current = groupedByPrimaryId;
    const singleItemMapRef = useRef(singleItemMap);
    singleItemMapRef.current = singleItemMap;

    const getGroupedSourceCount = useCallback(
        (id: number) => groupedByPrimaryIdRef.current.get(id)?.entries.length ?? 1,
        [],
    );

    const openPickerForId = useCallback((id: number) => {
        const groupedHit = groupedByPrimaryIdRef.current.get(id);
        if (groupedHit) {
            setPickerGroup(groupedHit);
            return;
        }
        const singleHit = singleItemMapRef.current.get(id);
        if (singleHit) {
            setPickerGroup({
                key: String(singleHit.id),
                primary: singleHit,
                entries: [singleHit],
            });
        }
    }, []);

    const totalSearchSources = sourcesSortedByName.length;
    const doneSearchSources = useMemo(
        () =>
            sourcesSortedByName.filter((src) => {
                const entry = sourceToLoadingStateMap.get(src.id);
                return !!entry && !entry.isLoading;
            }).length,
        [sourcesSortedByName, sourceToLoadingStateMap],
    );
    const isGroupedSearching = isGroupedMode && !!query && doneSearchSources < totalSearchSources;

    useAppTitleAndAction(
        title,
        <>
            <AppbarSearch searchHistoryKey="globalSearch" isClosable={false} suggestions={titles} />
            <SourceLanguageSelect
                selectedLanguages={shownLangs}
                setSelectedLanguages={setShownLangs}
                languages={sourceLanguages}
                sources={sources}
            />
        </>,
        [title, shownLangs, setShownLangs, sourceLanguages, sources, titles],
    );

    if (loading && !data) {
        return <LoadingPlaceholder />;
    }

    if (error) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load data`}
                messageExtra={getErrorMessage(error)}
                retry={() => refetch().catch(defaultPromiseErrorHandler('SearchAll::refetch'))}
            />
        );
    }

    const showSuggestions = !!query && query === searchString && hasAnyLoaded && !hasAnyResult && !!suggestions.length;

    return (
        <Box sx={{ position: 'relative', px: 1.5, pb: 2 }}>
            <Paper
                variant="outlined"
                sx={{
                    top: topOffset,
                    position: 'sticky',
                    zIndex: 1,
                    p: 1.25,
                    mt: 1,
                    mb: 2,
                }}
            >
                <Stack
                    sx={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 1,
                    }}
                >
                    {!isMigrateMode && (
                        <ToggleButtonGroup
                            size="small"
                            exclusive
                            value={viewMode}
                            onChange={(_, val: 'grouped' | 'by-source' | null) => {
                                if (val) {
                                    setViewMode(val);
                                }
                            }}
                        >
                            <ToggleButton value="grouped">
                                <ViewModuleIcon fontSize="small" sx={{ mr: 0.75 }} />
                                {t`Grouped`}
                            </ToggleButton>
                            <ToggleButton value="by-source">
                                <ViewAgendaIcon fontSize="small" sx={{ mr: 0.75 }} />
                                {t`By source`}
                            </ToggleButton>
                        </ToggleButtonGroup>
                    )}
                    {hasPinnedSources && (
                        <ToggleButtonGroup
                            size="small"
                            exclusive
                            value={shouldShowOnlyPinnedSources ? 'pinned' : 'all'}
                            onChange={(_, val: 'pinned' | 'all' | null) => {
                                if (!val) {
                                    return;
                                }
                                navigate(
                                    {
                                        pathname: '',
                                        search: query ? new URLSearchParams({ query }).toString() : '',
                                    },
                                    {
                                        replace: true,
                                        state: {
                                            ...state,
                                            ...AppRoutes.sources.children.searchAll.state({
                                                shouldShowOnlyPinnedSources: val === 'pinned',
                                            }),
                                        },
                                    },
                                );
                            }}
                        >
                            <ToggleButton value="pinned">
                                <PushPinIcon fontSize="small" sx={{ mr: 0.75 }} />
                                {t`Pinned`}
                            </ToggleButton>
                            <ToggleButton value="all">
                                <DoneAllIcon fontSize="small" sx={{ mr: 0.75 }} />
                                {t`All`}
                            </ToggleButton>
                        </ToggleButtonGroup>
                    )}
                    <Chip
                        clickable
                        icon={<FilterListIcon />}
                        label={t`Has results`}
                        aria-pressed={shouldShowOnlySourcesWithResults}
                        color={shouldShowOnlySourcesWithResults ? 'primary' : 'default'}
                        variant={shouldShowOnlySourcesWithResults ? 'filled' : 'outlined'}
                        onClick={() =>
                            updateMetadataSettings(
                                'shouldShowOnlySourcesWithResults',
                                !shouldShowOnlySourcesWithResults,
                            )
                        }
                    />
                    {fuzzySearch && !isMigrateMode && (
                        <CustomTooltip title={t`Re-rank source results by title similarity`}>
                            <Chip
                                clickable
                                icon={<AutoAwesomeIcon />}
                                label={t`Smart search`}
                                aria-pressed={smartSearch}
                                color={smartSearch ? 'primary' : 'default'}
                                variant={smartSearch ? 'filled' : 'outlined'}
                                onClick={() => setSmartEnabled((value) => !value)}
                            />
                        </CustomTooltip>
                    )}
                </Stack>
            </Paper>
            <Box>
                {!query && <EmptyViewAbsoluteCentered message={t`Search for titles across your enabled sources.`} />}
                {showSuggestions && (
                    <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }}>
                        <Stack sx={{ flexDirection: 'row', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                            <Typography variant="body2" color="text.secondary">
                                {t`Did you mean:`}
                            </Typography>
                            {suggestions.map((titleSuggestion) => (
                                <Chip
                                    key={titleSuggestion}
                                    size="small"
                                    clickable
                                    label={titleSuggestion}
                                    sx={{ maxWidth: '100%' }}
                                    onClick={() =>
                                        navigate(AppRoutes.sources.children.searchAll.path(titleSuggestion), { state })
                                    }
                                />
                            ))}
                        </Stack>
                    </Paper>
                )}
                {sourcesSortedByResult.map((source) => (
                    <SourceSearchPreview
                        key={source.id}
                        source={source}
                        smartSearch={smartSearch}
                        headless={isGroupedMode}
                        onSearchRequestFinished={updateSourceLoadingState}
                        searchString={searchString}
                        emptyQuery={!query}
                        mode={mode}
                        shouldShowOnlySourcesWithResults={shouldShowOnlySourcesWithResults}
                        onOpenSourcePicker={!isMigrateMode ? openPickerForId : undefined}
                        onMigrateSelect={
                            isMigrateMode
                                ? (match) => {
                                      assertIsDefined(mangaId);
                                      MigrationManager.selectManualMatch(Number(mangaId), {
                                          ...match,
                                          sourceTitle: Sources.getFromCache(match.sourceId)?.displayName,
                                          latestChapterNumber: undefined,
                                      });
                                      ReactRouter.navigate(AppRoutes.migrate.path);
                                  }
                                : undefined
                        }
                        libraryMangaCount={migratableSourceBySourceId[source.id]?.mangaCount}
                        mangaId={mangaId ? Number(mangaId) : undefined}
                    />
                ))}
                {isGroupedMode && !!query && (
                    <Stack sx={{ gap: 1.5 }}>
                        {isGroupedSearching && (
                            <Stack sx={{ gap: 0.5 }}>
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                                >
                                    {t`Searching ${doneSearchSources} / ${totalSearchSources} sources...`}
                                </Typography>
                                <LinearProgress
                                    variant={totalSearchSources ? 'determinate' : 'indeterminate'}
                                    value={totalSearchSources ? (100 * doneSearchSources) / totalSearchSources : 0}
                                />
                            </Stack>
                        )}
                        <BaseMangaGrid
                            mangas={groupedPrimaryItems}
                            mode={mode}
                            inLibraryIndicator
                            hasNextPage={false}
                            loadMore={NOOP_LOAD_MORE}
                            isLoading={isGroupedSearching && !groupedPrimaryItems.length}
                            noFaces
                            getSourceCount={getGroupedSourceCount}
                            onOpenSourcePicker={openPickerForId}
                        />
                    </Stack>
                )}
            </Box>
            <SeriesSourcePickerDialog
                open={!!pickerGroup}
                onClose={() => setPickerGroup(null)}
                group={pickerGroup}
                allSources={filteredSources}
                sourceById={sourceById}
            />
        </Box>
    );
};
