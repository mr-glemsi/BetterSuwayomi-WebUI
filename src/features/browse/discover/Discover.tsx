/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useLocalStorage } from '@/base/hooks/useStorage.tsx';
import { AuthManager } from '@/features/authentication/AuthManager.ts';
import {
    appendPage,
    loadFeed,
    nextBatch,
    orderedSourcePages,
    pruneMissingMangaIds,
    saveFeed,
    type Feed,
    type Feeds,
} from '@/features/browse/discover/FeedStorage.ts';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Autocomplete from '@mui/material/Autocomplete';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CheckIcon from '@mui/icons-material/Check';
import ClearIcon from '@mui/icons-material/Clear';
import CloseIcon from '@mui/icons-material/Close';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FilterListIcon from '@mui/icons-material/FilterList';
import RefreshIcon from '@mui/icons-material/Refresh';
import RemoveIcon from '@mui/icons-material/Remove';
import SearchIcon from '@mui/icons-material/Search';
import ShieldIcon from '@mui/icons-material/Shield';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { GET_SOURCE_BROWSE } from '@/lib/graphql/source/SourceQuery.ts';
import {
    mergeFilters,
    changesFor,
    cleanFilterText,
    normalizeFilterQuery,
    type Choice,
    type Selection,
} from '@/features/browse/discover/DiscoveryFilters.ts';
import { FetchSourceMangaType, type FilterChangeInput } from '@/lib/graphql/generated/graphql-base.types.ts';
import type {
    GetSourcesListQuery,
    GetSourceBrowseQuery,
    GetSourceBrowseQueryVariables,
} from '@/lib/graphql/generated/graphql.ts';
import { useMetadataServerSettings } from '@/features/settings/services/ServerSettingsMetadata.ts';
import { Sources } from '@/features/source/services/Sources.ts';
import { BaseMangaGrid } from '@/features/manga/components/BaseMangaGrid.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { extractCloudflareWebViewUrl, getErrorMessage } from '@/lib/HelperFunctions.ts';
import { loadSources } from '@/features/browse/discover/Discovery.ts';
import { groupSeriesPages, type SeriesGroup } from '@/features/browse/discover/SeriesGrouping.ts';
import { SeriesSourcePickerDialog } from '@/features/browse/components/SeriesSourcePickerDialog.tsx';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import {
    getPrimaryErrorMessage,
    isCloudflareErrorMessage,
    isRetryableErrorMessage,
    sourceChecks,
    waitWithSignal,
} from '@/features/cloudflare/SourceChecks.ts';
import { useAppTitle } from '@/features/navigation-bar/hooks/useAppTitle.ts';
import { useNavBarContext } from '@/features/navigation-bar/NavbarContext.tsx';

type Source = GetSourcesListQuery['sources']['nodes'][number];
type FeedProps = { sources: Source[]; type: FetchSourceMangaType; hideLibrary: boolean; scope: string };

const MAX_EMPTY_CONTINUATION_BATCHES = 4;
const MAX_DISCOVERY_ERROR_RETRY_ROUNDS = 5;
const DISCOVERY_RETRY_DELAY_MS = 1000;
const MAX_DISCOVERY_RETRY_DELAY_MS = 3000;
const INITIAL_GROUP_TAG_LIMIT = 48;
const TOOLTIP_NO_POINTER_SLOT_PROPS = {
    popper: {
        sx: {
            pointerEvents: 'none',
        },
    },
} as const;

function DiscoveryFeed({
    sources,
    allSources,
    sourceById,
    type,
    hideLibrary,
    scope,
    filters,
    isFilteredSearch,
}: FeedProps & {
    allSources: Source[];
    sourceById: Map<string, Source>;
    filters: Record<string, FilterChangeInput[]>;
    isFilteredSearch: boolean;
}) {
    const { t } = useLingui();
    const navigate = useNavigate();
    const run = useRef<AbortController | null>(null);
    const [feeds, setFeeds] = useState<Feeds>({});
    const feedsRef = useRef<Feeds>({});
    const [restored, setRestored] = useState(false);
    const [progress, setProgress] = useState<{ done: number; total: number }>();
    const [retryState, setRetryState] = useState<{ round: number; maxRounds: number } | null>(null);
    const [cancelled, setCancelled] = useState(false);
    const autoStartedRef = useRef(false);
    const order = useRef(0);
    const sentinelRef = useRef<HTMLDivElement | null>(null);
    const isSentinelVisibleRef = useRef(false);
    const lastLoadAtRef = useRef(0);

    const [pickerGroup, setPickerGroup] = useState<SeriesGroup | null>(null);

    const batchSize = Math.min(4, Math.max(2, sources.length));
    const groups = useMemo(() => groupSeriesPages(orderedSourcePages(feeds), hideLibrary), [feeds, hideLibrary]);
    const items = useMemo(() => groups.map((group) => group.primary), [groups]);
    const groupByPrimaryId = useMemo(() => new Map(groups.map((group) => [group.primary.id, group])), [groups]);
    const groupByPrimaryIdRef = useRef(groupByPrimaryId);
    groupByPrimaryIdRef.current = groupByPrimaryId;
    const handleGetSourceCount = useCallback(
        (id: number) => groupByPrimaryIdRef.current.get(id)?.entries.length ?? 1,
        [],
    );
    const handleOpenSourcePicker = useCallback(
        (id: number) => setPickerGroup(groupByPrimaryIdRef.current.get(id) ?? null),
        [],
    );
    const pending = useMemo(() => nextBatch(sources, feeds, batchSize), [sources, feeds, batchSize]);
    const failed = sources.filter((source) => feeds[source.id]?.error);
    const started = !!Object.keys(feeds).length;
    const prefix = JSON.stringify([scope, type]);
    const selection = JSON.stringify(sources.map(({ id }) => id));

    useEffect(() => {
        let current = true;
        const validationController = new AbortController();
        autoStartedRef.current = false;
        setRestored(false);
        feedsRef.current = {};
        setFeeds({});
        const ids: string[] = JSON.parse(selection);
        const saved: Feeds = {};
        const restoreFeeds = async () => {
            await Promise.all(
                ids.map(async (id) => {
                    const feed = await loadFeed(prefix + id);
                    if (feed) {
                        saved[id] = feed;
                    }
                }),
            );
            if (!current) {
                return;
            }

            let resolvedFeeds = saved;
            const cachedMangaIds = Object.values(saved).flatMap((feed) =>
                feed.chunks.flatMap((chunk) => chunk.mangas.map((manga) => manga.id)),
            );
            if (cachedMangaIds.length > 0) {
                try {
                    const validationSignal = AbortSignal.any([validationController.signal, AbortSignal.timeout(2500)]);
                    const existingIds = await requestManager.getExistingMangaIds(cachedMangaIds, validationSignal);
                    if (!current) {
                        return;
                    }
                    resolvedFeeds = pruneMissingMangaIds(saved, existingIds, prefix).feeds;
                } catch {
                    // Fail open if the server is temporarily unreachable or times out.
                }
            }

            if (!current) {
                return;
            }
            order.current = Math.max(0, ...Object.values(resolvedFeeds).map((feed) => feed.chunks.at(-1)?.order ?? 0));
            feedsRef.current = resolvedFeeds;
            setFeeds(resolvedFeeds);
            setRestored(true);
        };
        void restoreFeeds();
        return () => {
            current = false;
            validationController.abort();
            run.current?.abort();
            run.current = null;
        };
    }, [selection, prefix]);

    const fetchPages = useCallback(
        async (initialBatch: Source[], refresh = false) => {
            if (run.current || !initialBatch.length) {
                return;
            }
            const controller = new AbortController();
            run.current = controller;
            setCancelled(false);
            setRetryState(null);

            const attemptedById = new Map<string, Source>();

            const fetchSource = async (source: Source, forceRefresh: boolean) => {
                attemptedById.set(source.id, source);
                const currentFeed = feedsRef.current[source.id];
                const page = forceRefresh ? 1 : (currentFeed?.next ?? 1);
                const timeout = AbortSignal.timeout(30000);
                const signal = AbortSignal.any([controller.signal, timeout]);
                try {
                    const data = await requestManager.getDiscoveryPage(
                        {
                            source: source.id,
                            type,
                            page,
                            ...(type === FetchSourceMangaType.Search && {
                                query: '',
                                filters: filters[source.id],
                            }),
                        },
                        signal,
                        forceRefresh,
                    );
                    if (controller.signal.aborted) {
                        return;
                    }
                    const nextFeed = appendPage(feedsRef.current[source.id], page, data, ++order.current);
                    feedsRef.current = { ...feedsRef.current, [source.id]: nextFeed };
                    setFeeds(feedsRef.current);
                    void saveFeed(prefix + source.id, nextFeed);
                } catch (e) {
                    if (controller.signal.aborted) {
                        return;
                    }
                    const rawError = getErrorMessage(e);
                    const primaryError = getPrimaryErrorMessage(rawError) || t`Unable to load data`;
                    if (isCloudflareErrorMessage(primaryError)) {
                        sourceChecks.markCloudflareRequired(
                            source.id,
                            primaryError,
                            extractCloudflareWebViewUrl(rawError),
                        );
                    }
                    const fallback = feedsRef.current[source.id] ?? { next: page, hasMore: true, chunks: [] };
                    const erroredFeed: Feed = {
                        ...fallback,
                        error: primaryError,
                    };
                    feedsRef.current = { ...feedsRef.current, [source.id]: erroredFeed };
                    setFeeds(feedsRef.current);
                } finally {
                    if (!controller.signal.aborted) {
                        setProgress((previous) => previous && { ...previous, done: previous.done + 1 });
                    }
                }
            };

            const runBatch = async (batch: Source[], attempt: number): Promise<void> => {
                const itemsBefore = groupSeriesPages(orderedSourcePages(feedsRef.current), hideLibrary).length;
                setProgress({ done: 0, total: batch.length });

                await loadSources(batch, controller.signal, (source) => fetchSource(source, refresh), batchSize);

                if (!controller.signal.aborted && !refresh && attempt + 1 < MAX_EMPTY_CONTINUATION_BATCHES) {
                    const itemsAfter = groupSeriesPages(orderedSourcePages(feedsRef.current), hideLibrary).length;
                    if (itemsAfter === itemsBefore) {
                        const followUp = nextBatch(sources, feedsRef.current, batchSize);
                        if (followUp.length) {
                            await runBatch(followUp, attempt + 1);
                        }
                    }
                }
            };

            try {
                await runBatch(initialBatch, 0);

                for (
                    let round = 1;
                    round <= MAX_DISCOVERY_ERROR_RETRY_ROUNDS && !controller.signal.aborted;
                    round += 1
                ) {
                    const retrySources = [...attemptedById.values()].filter((source) => {
                        const errorMessage = feedsRef.current[source.id]?.error;
                        return Boolean(errorMessage && isRetryableErrorMessage(errorMessage));
                    });

                    if (!retrySources.length) {
                        break;
                    }

                    const delayMs = Math.min(MAX_DISCOVERY_RETRY_DELAY_MS, DISCOVERY_RETRY_DELAY_MS * round);
                    // Retry rounds wait sequentially with brief backoff before re-querying errored sources.
                    // oxlint-disable-next-line no-await-in-loop
                    const waited = await waitWithSignal(delayMs, controller.signal);
                    if (!waited || controller.signal.aborted) {
                        break;
                    }

                    setRetryState({ round, maxRounds: MAX_DISCOVERY_ERROR_RETRY_ROUNDS });
                    setProgress({ done: 0, total: retrySources.length });

                    for (const source of retrySources) {
                        if (controller.signal.aborted) {
                            break;
                        }
                        // Retry one source at a time to avoid concurrent connection bursts.
                        // oxlint-disable-next-line no-await-in-loop
                        await fetchSource(source, refresh);
                    }
                }
            } finally {
                if (run.current === controller) {
                    run.current = null;
                    setProgress(undefined);
                    setRetryState(null);
                    setCancelled(controller.signal.aborted);
                }
            }
        },
        [batchSize, filters, hideLibrary, prefix, sources, t, type],
    );

    // Automatically load initial pages once cache restoration finishes.
    useEffect(() => {
        if (restored && !started && !cancelled && !progress && pending.length > 0 && !autoStartedRef.current) {
            autoStartedRef.current = true;
            void fetchPages(pending);
        }
    }, [restored, started, cancelled, progress, pending, fetchPages]);

    const canLoad = restored && started && !progress && !cancelled && !!pending.length;
    const loadMoreRef = useRef({ canLoad, pending, fetchPages });
    loadMoreRef.current = { canLoad, pending, fetchPages };

    const triggerLoadMore = useCallback(() => {
        const { canLoad: ready, pending: nextSources, fetchPages: runFetch } = loadMoreRef.current;
        if (!ready || !nextSources.length || run.current) {
            return;
        }
        const now = Date.now();
        if (now - lastLoadAtRef.current < 350) {
            return;
        }
        lastLoadAtRef.current = now;
        void runFetch(nextSources);
    }, []);

    useEffect(() => {
        const node = sentinelRef.current;
        if (!node) {
            return undefined;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                const isIntersecting = entries.some((entry) => entry.isIntersecting);
                isSentinelVisibleRef.current = isIntersecting;
                if (isIntersecting) {
                    triggerLoadMore();
                }
            },
            { rootMargin: '600px 0px' },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [triggerLoadMore, restored, items.length]);

    useEffect(() => {
        if (!canLoad || !isSentinelVisibleRef.current) {
            return undefined;
        }
        const timer = setTimeout(triggerLoadMore, 350);
        return () => clearTimeout(timer);
    }, [canLoad, triggerLoadMore]);

    if (!restored) {
        return <LoadingPlaceholder />;
    }

    const itemCount = items.length;
    const sourceCount = sources.length;
    const totalCount = progress?.total ?? 0;
    const doneCount = progress?.done ?? 0;

    return (
        <Stack sx={{ gap: 1.5, minWidth: 0, flex: 1 }}>
            <Stack sx={{ gap: 1 }}>
                <Stack
                    sx={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 1,
                    }}
                >
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        {isFilteredSearch && <Chip size="small" color="secondary" label={t`Filtered search`} />}
                        {itemCount > 0 && (
                            <Typography variant="body2" color="text.secondary">
                                {t`${itemCount} titles · ${sourceCount} sources`}
                            </Typography>
                        )}
                        {cancelled && (
                            <Typography variant="caption" color="warning.main" role="status">
                                {t`Cancelled`}
                            </Typography>
                        )}
                    </Stack>
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                        {progress ? (
                            <>
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    role="status"
                                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                                >
                                    {retryState
                                        ? t`Retrying (${retryState.round}/${retryState.maxRounds}) · ${doneCount} / ${totalCount}`
                                        : t`${doneCount} / ${totalCount}`}
                                </Typography>
                                <Button size="small" color="warning" onClick={() => run.current?.abort()}>
                                    {t`Cancel`}
                                </Button>
                            </>
                        ) : (
                            <>
                                {cancelled && !!pending.length && (
                                    <Button size="small" variant="contained" onClick={() => fetchPages(pending)}>
                                        {t`Resume`}
                                    </Button>
                                )}
                                <CustomTooltip title={t`Refresh`}>
                                    <span>
                                        <IconButton
                                            size="small"
                                            aria-label={t`Refresh`}
                                            disabled={!sources.length}
                                            onClick={() => fetchPages(sources, true)}
                                        >
                                            <RefreshIcon fontSize="small" />
                                        </IconButton>
                                    </span>
                                </CustomTooltip>
                            </>
                        )}
                    </Stack>
                </Stack>

                {progress && (
                    <LinearProgress
                        aria-label={t`Loading sources`}
                        variant="determinate"
                        value={(100 * progress.done) / progress.total}
                    />
                )}

                {!!failed.length && (
                    <Stack sx={{ flexDirection: 'row', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
                        <Typography variant="caption" color="warning.main">
                            {t`Failed:`}
                        </Typography>
                        {failed.map((source) => {
                            const errorMessage = feeds[source.id]?.error;
                            const isCloudflare = isCloudflareErrorMessage(errorMessage);
                            const tooltipTitle = isCloudflare
                                ? `${errorMessage ?? t`Cloudflare verification required`} — ${t`Click to verify in Cloudflare`}`
                                : (errorMessage ?? t`Retry`);

                            return (
                                <CustomTooltip key={source.id} title={tooltipTitle}>
                                    <Chip
                                        size="small"
                                        color="warning"
                                        variant="outlined"
                                        icon={isCloudflare ? <ShieldIcon sx={{ fontSize: 15 }} /> : undefined}
                                        label={source.displayName}
                                        onClick={() => {
                                            if (isCloudflare) {
                                                navigate(
                                                    `${AppRoutes.cloudflare.path}?q=${encodeURIComponent(source.name)}`,
                                                );
                                                return;
                                            }
                                            if (!progress) {
                                                void fetchPages([source]);
                                            }
                                        }}
                                        onDelete={!progress ? () => fetchPages([source]) : undefined}
                                        deleteIcon={<RefreshIcon />}
                                    />
                                </CustomTooltip>
                            );
                        })}
                    </Stack>
                )}

                {!progress && started && !items.length && !failed.length && (
                    <EmptyViewAbsoluteCentered
                        message={t`No manga found`}
                        retry={sources.length ? () => fetchPages(sources, true) : undefined}
                    />
                )}
            </Stack>

            {!!items.length && (
                <BaseMangaGrid
                    mangas={items}
                    mode="source"
                    inLibraryIndicator
                    isLoading={!!progress}
                    hasNextPage={!!pending.length}
                    loadMore={triggerLoadMore}
                    getSourceCount={handleGetSourceCount}
                    onOpenSourcePicker={handleOpenSourcePicker}
                />
            )}

            {progress && items.length > 0 && (
                <Stack sx={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 1.25, py: 2 }}>
                    <CircularProgress size={18} />
                    <Typography variant="body2" color="text.secondary">
                        {t`Loading more...`}
                    </Typography>
                </Stack>
            )}

            {started && !!pending.length && !progress && !!items.length && (
                <Stack sx={{ alignItems: 'center', py: 2 }}>
                    <Button variant="outlined" onClick={() => fetchPages(pending)}>
                        {t`Load more`}
                    </Button>
                </Stack>
            )}

            <Box ref={sentinelRef} sx={{ height: 1, width: '100%' }} />

            <SeriesSourcePickerDialog
                open={!!pickerGroup}
                onClose={() => setPickerGroup(null)}
                group={pickerGroup}
                allSources={allSources}
                sourceById={sourceById}
            />
        </Stack>
    );
}

type Catalogs = Record<string, GetSourceBrowseQuery['source']['filters']>;

type TagPair = {
    pairKey: string;
    groupName: string;
    shortLabel: string;
    include?: Choice;
    exclude?: Choice;
    sourceCount: number;
};

function canonicalPairKey(choice: Choice): string {
    try {
        const parsed = JSON.parse(choice.key);
        if (Array.isArray(parsed) && parsed.length > 1) {
            return JSON.stringify(parsed.slice(1));
        }
    } catch {
        // Fallback below when key format differs
    }
    return choice.label.toLowerCase();
}

function splitGroupAndLabel(fullLabel: string, fallbackGroup: string): { groupName: string; shortLabel: string } {
    const parts = fullLabel.split(' · ');
    if (parts.length >= 2) {
        return {
            groupName: parts[0].trim() || fallbackGroup,
            shortLabel: parts.slice(1).join(' · ').trim() || fullLabel,
        };
    }
    return { groupName: fallbackGroup, shortLabel: fullLabel };
}

type IndexedSortChoice = {
    choice: Choice;
    shortLabel: string;
    cleanLabel: string;
};

type IndexedTagPair = TagPair & {
    cleanLabel: string;
    searchKeys: string[];
};

type IndexedTagGroup = {
    title: string;
    items: IndexedTagPair[];
    totalSources: number;
};

type IndexedTextChoice = {
    choice: Choice;
    cleanLabel: string;
};

const FilterPanelContent = memo(function FilterPanelContent({
    sources,
    eligible,
    catalogs,
    catalogProgress,
    failed,
    choices,
    selected,
    setSelected,
    draftTexts,
    setDraftTexts,
    onRetryCatalogs,
    onClose,
}: {
    sources: Source[];
    eligible: Source[];
    catalogs?: Catalogs;
    catalogProgress?: { done: number; total: number };
    failed: string[];
    choices: Choice[];
    selected: Selection[];
    setSelected: (next: Selection[] | ((prev: Selection[]) => Selection[])) => void;
    draftTexts: Record<string, string>;
    setDraftTexts: (next: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>)) => void;
    onRetryCatalogs: () => void;
    onClose?: () => void;
}) {
    const { t } = useLingui();
    const [filterQuery, setFilterQuery] = useState('');
    const deferredQuery = useDeferredValue(filterQuery);
    const [showSources, setShowSources] = useState(false);
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
    const panelRef = useRef<HTMLDivElement>(null);
    const scrollBoxRef = useRef<HTMLDivElement>(null);
    const sourcesScrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const panel = panelRef.current;
        if (!panel) {
            return undefined;
        }
        const handleWheel = (event: WheelEvent) => {
            let { deltaY } = event;
            if (event.deltaMode === 1) {
                deltaY *= 16;
            } else if (event.deltaMode === 2) {
                deltaY *= window.innerHeight;
            }
            if (!deltaY) {
                return;
            }
            const sourcesBox = sourcesScrollRef.current;
            const target = event.target as Node | null;
            const scrollTarget =
                sourcesBox && target && sourcesBox.contains(target) && sourcesBox.scrollHeight > sourcesBox.clientHeight
                    ? sourcesBox
                    : scrollBoxRef.current;
            if (scrollTarget) {
                scrollTarget.scrollTop += deltaY;
            }
            event.preventDefault();
            event.stopPropagation();
        };
        panel.addEventListener('wheel', handleWheel, { passive: false });
        return () => panel.removeEventListener('wheel', handleWheel);
    }, []);

    const selectedByKey = useMemo(() => new Map(selected.map((item) => [item.key, item])), [selected]);
    const sortGroupLabel = t`Sort`;
    const generalGroupName = t`General`;

    const { allSortChoices, allTagGroups, allTextChoices } = useMemo(() => {
        const sorts: IndexedSortChoice[] = [];
        const texts: IndexedTextChoice[] = [];
        const pairsMap = new Map<string, IndexedTagPair>();

        for (const choice of choices) {
            if (choice.kind === 'asc' || choice.kind === 'desc') {
                sorts.push({
                    choice,
                    shortLabel: splitGroupAndLabel(choice.label, sortGroupLabel).shortLabel,
                    cleanLabel: cleanFilterText(choice.label),
                });
                continue;
            }
            if (choice.kind === 'text') {
                texts.push({
                    choice,
                    cleanLabel: cleanFilterText(choice.label),
                });
                continue;
            }

            const pKey = canonicalPairKey(choice);
            let pair = pairsMap.get(pKey);
            if (!pair) {
                const { groupName, shortLabel } = splitGroupAndLabel(choice.label, generalGroupName);
                pair = {
                    pairKey: pKey,
                    groupName,
                    shortLabel,
                    sourceCount: choice.targets.size,
                    cleanLabel: cleanFilterText(choice.label),
                    searchKeys: [choice.key],
                };
                pairsMap.set(pKey, pair);
            } else {
                pair.searchKeys.push(choice.key);
            }
            if (choice.kind === 'include') {
                pair.include = choice;
            } else {
                pair.exclude = choice;
            }
            pair.sourceCount = Math.max(pair.sourceCount, choice.targets.size);
        }

        const grouped = new Map<string, IndexedTagPair[]>();
        for (const pair of pairsMap.values()) {
            const list = grouped.get(pair.groupName);
            if (list) {
                list.push(pair);
            } else {
                grouped.set(pair.groupName, [pair]);
            }
        }

        const orderedGroups: IndexedTagGroup[] = [...grouped.entries()]
            .map(([title, items]) => {
                items.sort((a, b) => b.sourceCount - a.sourceCount || a.shortLabel.localeCompare(b.shortLabel));
                let maxSources = 0;
                for (const item of items) {
                    if (item.sourceCount > maxSources) {
                        maxSources = item.sourceCount;
                    }
                }
                return {
                    title,
                    items,
                    totalSources: maxSources,
                };
            })
            .sort((a, b) => b.totalSources - a.totalSources || b.items.length - a.items.length);

        return { allSortChoices: sorts, allTagGroups: orderedGroups, allTextChoices: texts };
    }, [choices, generalGroupName, sortGroupLabel]);

    const { sortChoices, tagGroups, textChoices } = useMemo(() => {
        const { term, normalized } = normalizeFilterQuery(deferredQuery);
        if (!term) {
            return { sortChoices: allSortChoices, tagGroups: allTagGroups, textChoices: allTextChoices };
        }
        const matchesKey = (key: string) => key.includes(normalized);
        const filteredSorts = allSortChoices.filter(
            ({ choice, cleanLabel }) => cleanLabel.includes(term) || choice.key.includes(normalized),
        );
        const filteredGroups: IndexedTagGroup[] = [];
        for (const group of allTagGroups) {
            const matchedItems = group.items.filter(
                (pair) => pair.cleanLabel.includes(term) || pair.searchKeys.some(matchesKey),
            );
            if (matchedItems.length) {
                filteredGroups.push({
                    title: group.title,
                    items: matchedItems,
                    totalSources: group.totalSources,
                });
            }
        }
        const filteredTexts = allTextChoices.filter(
            ({ choice, cleanLabel }) => cleanLabel.includes(term) || choice.key.includes(normalized),
        );
        return { sortChoices: filteredSorts, tagGroups: filteredGroups, textChoices: filteredTexts };
    }, [allSortChoices, allTagGroups, allTextChoices, deferredQuery]);

    const toggleSortChoice = (choice: Choice) => {
        setSelected((prev) =>
            prev.some((item) => item.key === choice.key)
                ? prev.filter((item) => item.key !== choice.key)
                : [...prev, { key: choice.key, label: choice.label }],
        );
    };

    const cycleTagPair = (pair: TagPair) => {
        const inc = pair.include;
        const exc = pair.exclude;
        const incActive = !!inc && selectedByKey.has(inc.key);
        const excActive = !!exc && selectedByKey.has(exc.key);

        setSelected((prev) => {
            const withoutPair = prev.filter((item) => item.key !== inc?.key && item.key !== exc?.key);
            if (!incActive && !excActive) {
                const nextChoice = inc ?? exc;
                return nextChoice ? [...withoutPair, { key: nextChoice.key, label: nextChoice.label }] : withoutPair;
            }
            if (incActive && exc) {
                return [...withoutPair, { key: exc.key, label: exc.label }];
            }
            return withoutPair;
        });
    };

    const compatibleCount = eligible.length;
    const totalSourcesCount = sources.length;
    const failedCount = failed.length;
    const activeCount = selected.length;
    const filterDone = catalogProgress?.done ?? 0;
    const filterTotal = catalogProgress?.total ?? 0;

    return (
        <Stack ref={panelRef} sx={{ flex: 1, minHeight: 0 }}>
            <Stack sx={{ p: 2, pb: 1.5, gap: 1.25, flexShrink: 0 }}>
                <Stack sx={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                            {t`Filters`}
                        </Typography>
                        {activeCount > 0 && <Chip size="small" color="primary" label={activeCount} />}
                    </Stack>
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                        {activeCount > 0 && (
                            <Button
                                size="small"
                                onClick={() => {
                                    setDraftTexts({});
                                    setSelected([]);
                                }}
                            >
                                {t`Clear`}
                            </Button>
                        )}
                        {onClose && (
                            <IconButton size="small" aria-label={t`Close`} onClick={onClose}>
                                <CloseIcon fontSize="small" />
                            </IconButton>
                        )}
                    </Stack>
                </Stack>

                <TextField
                    size="small"
                    fullWidth
                    placeholder={t`Search filters...`}
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    slotProps={{
                        htmlInput: {
                            'aria-label': t`Search filters...`,
                        },
                        input: {
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon fontSize="small" color="action" />
                                </InputAdornment>
                            ),
                            endAdornment: filterQuery ? (
                                <InputAdornment position="end">
                                    <IconButton
                                        size="small"
                                        aria-label={t`Clear`}
                                        onClick={() => setFilterQuery('')}
                                        edge="end"
                                    >
                                        <ClearIcon fontSize="small" />
                                    </IconButton>
                                </InputAdornment>
                            ) : undefined,
                        },
                    }}
                />

                {catalogProgress && filterTotal > 0 && (
                    <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {t`Loading filters: ${filterDone}/${filterTotal}`}
                    </Typography>
                )}
            </Stack>

            <Divider />

            <Box
                ref={scrollBoxRef}
                sx={{
                    flex: 1,
                    minHeight: 0,
                    overflowY: 'auto',
                    overscrollBehavior: 'contain',
                    p: 2,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                }}
            >
                {!catalogs ? (
                    <LoadingPlaceholder />
                ) : (
                    <>
                        {!!sortChoices.length && (
                            <Stack sx={{ gap: 1 }}>
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}
                                >
                                    {t`Sort`}
                                </Typography>
                                <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: 0.75 }}>
                                    {sortChoices.map(({ choice, shortLabel }) => {
                                        const isActive = selectedByKey.has(choice.key);
                                        const choiceLabel = choice.label;
                                        const count = choice.targets.size;
                                        return (
                                            <CustomTooltip
                                                key={choice.key}
                                                title={t`${choiceLabel} · ${count}/${totalSourcesCount}`}
                                                disableInteractive
                                                enterDelay={350}
                                                slotProps={TOOLTIP_NO_POINTER_SLOT_PROPS}
                                            >
                                                <Chip
                                                    size="small"
                                                    icon={
                                                        choice.kind === 'desc' ? (
                                                            <ArrowDownwardIcon fontSize="small" />
                                                        ) : (
                                                            <ArrowUpwardIcon fontSize="small" />
                                                        )
                                                    }
                                                    label={shortLabel}
                                                    color={isActive ? 'primary' : 'default'}
                                                    variant={isActive ? 'filled' : 'outlined'}
                                                    onClick={() => toggleSortChoice(choice)}
                                                    sx={{ maxWidth: '100%' }}
                                                />
                                            </CustomTooltip>
                                        );
                                    })}
                                </Stack>
                            </Stack>
                        )}

                        {!!tagGroups.length && (
                            <Stack sx={{ gap: 1.5 }}>
                                <Typography variant="caption" color="text.secondary">
                                    {t`Click to include · click again to exclude`}
                                </Typography>
                                {tagGroups.map((group) => {
                                    const groupCount = group.items.length;
                                    const hasMoreItems = groupCount > INITIAL_GROUP_TAG_LIMIT;
                                    const isExpanded = !!expandedGroups[group.title];
                                    const visibleItems = isExpanded
                                        ? group.items
                                        : group.items.slice(0, INITIAL_GROUP_TAG_LIMIT);

                                    return (
                                        <Box
                                            key={group.title}
                                            sx={{
                                                p: 1.25,
                                                borderRadius: '12px',
                                                border: 1,
                                                borderColor: 'divider',
                                                bgcolor: 'background.default',
                                            }}
                                        >
                                            <Stack
                                                sx={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    gap: 1,
                                                    mb: 1,
                                                }}
                                            >
                                                <Typography
                                                    variant="caption"
                                                    noWrap
                                                    sx={{
                                                        minWidth: 0,
                                                        fontWeight: 700,
                                                        textTransform: 'uppercase',
                                                        letterSpacing: 0.5,
                                                    }}
                                                >
                                                    {group.title}
                                                </Typography>
                                                <Typography
                                                    variant="caption"
                                                    color="text.secondary"
                                                    sx={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}
                                                >
                                                    {groupCount}
                                                </Typography>
                                            </Stack>
                                            <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: 0.75 }}>
                                                {visibleItems.map((pair) => {
                                                    const incActive =
                                                        !!pair.include && selectedByKey.has(pair.include.key);
                                                    const excActive =
                                                        !!pair.exclude && selectedByKey.has(pair.exclude.key);
                                                    const count = pair.sourceCount;
                                                    let chipIcon: React.ReactElement | undefined;
                                                    let chipColor: 'default' | 'primary' | 'error' = 'default';
                                                    if (excActive) {
                                                        chipIcon = <RemoveIcon fontSize="small" />;
                                                        chipColor = 'error';
                                                    } else if (incActive) {
                                                        chipIcon = <CheckIcon fontSize="small" />;
                                                        chipColor = 'primary';
                                                    }
                                                    return (
                                                        <CustomTooltip
                                                            key={pair.pairKey}
                                                            title={t`${count}/${totalSourcesCount} sources`}
                                                            disableInteractive
                                                            enterDelay={350}
                                                            slotProps={TOOLTIP_NO_POINTER_SLOT_PROPS}
                                                        >
                                                            <Chip
                                                                size="small"
                                                                icon={chipIcon}
                                                                label={pair.shortLabel}
                                                                color={chipColor}
                                                                variant={incActive || excActive ? 'filled' : 'outlined'}
                                                                onClick={() => cycleTagPair(pair)}
                                                                sx={{ maxWidth: '100%' }}
                                                            />
                                                        </CustomTooltip>
                                                    );
                                                })}
                                            </Stack>
                                            {hasMoreItems && (
                                                <Button
                                                    size="small"
                                                    onClick={() =>
                                                        setExpandedGroups((prev) => ({
                                                            ...prev,
                                                            [group.title]: !isExpanded,
                                                        }))
                                                    }
                                                    sx={{ mt: 1, px: 0.75 }}
                                                >
                                                    {isExpanded ? t`Show less` : t`Show all (${groupCount})`}
                                                </Button>
                                            )}
                                        </Box>
                                    );
                                })}
                            </Stack>
                        )}

                        {!!textChoices.length && (
                            <Stack sx={{ gap: 1.25 }}>
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}
                                >
                                    {t`Text`}
                                </Typography>
                                {textChoices.map(({ choice }) => {
                                    const currentVal =
                                        draftTexts[choice.key] ?? selectedByKey.get(choice.key)?.text ?? '';
                                    return (
                                        <TextField
                                            key={choice.key}
                                            size="small"
                                            fullWidth
                                            label={choice.label}
                                            value={currentVal}
                                            onChange={(event) => {
                                                const val = event.target.value;
                                                setDraftTexts((prev) => ({ ...prev, [choice.key]: val }));
                                            }}
                                        />
                                    );
                                })}
                            </Stack>
                        )}

                        {!sortChoices.length && !tagGroups.length && !textChoices.length && (
                            <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                                {t`No matching filters`}
                            </Typography>
                        )}
                    </>
                )}
            </Box>

            <Divider />

            <Stack sx={{ px: 2, py: 1.25, gap: 1, flexShrink: 0, bgcolor: 'background.paper' }}>
                {!!failed.length && (
                    <Button size="small" color="warning" variant="outlined" onClick={onRetryCatalogs}>
                        {t`Retry loading filters (${failedCount})`}
                    </Button>
                )}
                {catalogs && (
                    <>
                        <Stack
                            sx={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}
                        >
                            <Typography
                                variant="caption"
                                color={eligible.length ? 'text.secondary' : 'warning.main'}
                                sx={{ minWidth: 0, fontVariantNumeric: 'tabular-nums' }}
                            >
                                {eligible.length
                                    ? t`Matching sources: ${compatibleCount}/${totalSourcesCount}`
                                    : t`No sources match all selected filters (${compatibleCount}/${totalSourcesCount})`}
                            </Typography>
                            {!!eligible.length && (
                                <Button
                                    size="small"
                                    endIcon={showSources ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                                    onClick={() => setShowSources((open) => !open)}
                                    sx={{ minWidth: 'auto', px: 1, flexShrink: 0 }}
                                >
                                    {showSources ? t`Hide` : t`Show`}
                                </Button>
                            )}
                        </Stack>
                        <Collapse in={showSources}>
                            <Stack
                                ref={sourcesScrollRef}
                                sx={{
                                    flexDirection: 'row',
                                    flexWrap: 'wrap',
                                    gap: 0.5,
                                    maxHeight: 112,
                                    overflowY: 'auto',
                                    overscrollBehavior: 'contain',
                                    pt: 0.5,
                                }}
                            >
                                {eligible.map((source) => (
                                    <Chip key={source.id} size="small" variant="outlined" label={source.displayName} />
                                ))}
                            </Stack>
                        </Collapse>
                    </>
                )}
            </Stack>
        </Stack>
    );
});

function FilteredDiscovery({
    sources,
    allSources,
    sourceById,
    type,
    hideLibrary,
    scope,
    appBarHeight,
    filterOpen,
    onCloseFilters,
    onActiveFilterCountChange,
}: FeedProps & {
    allSources: Source[];
    sourceById: Map<string, Source>;
    appBarHeight: number;
    filterOpen: boolean;
    onCloseFilters: () => void;
    onActiveFilterCountChange: (count: number) => void;
}) {
    const { t } = useLingui();
    const theme = useTheme();
    const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
    const [selected, setSelected] = useLocalStorage<Selection[]>(`discover.filters.${scope}.${type}`, []);
    const [draftTexts, setDraftTexts] = useState<Record<string, string>>({});
    const [catalogs, setCatalogs] = useState<Catalogs>();
    const [catalogProgress, setCatalogProgress] = useState<{ done: number; total: number }>();
    const [failed, setFailed] = useState<string[]>([]);
    const [retry, setRetry] = useState(0);
    const loadedCatalogsKeyRef = useRef<string | null>(null);
    const sourceIds = JSON.stringify(sources.map((source) => source.id));
    const needsCatalogs = filterOpen || selected.length > 0;

    const choices = useMemo(() => mergeFilters(catalogs ?? {}), [catalogs]);
    const byKey = useMemo(() => new Map(choices.map((option) => [option.key, option])), [choices]);

    useEffect(() => {
        onActiveFilterCountChange(selected.length);
    }, [selected.length, onActiveFilterCountChange]);

    useEffect(() => {
        const draftEntries = Object.entries(draftTexts);
        if (!draftEntries.length) {
            return undefined;
        }
        const timer = setTimeout(() => {
            setSelected((prev) => {
                let next = [...prev];
                for (const [key, value] of draftEntries) {
                    const trimmed = value.trim();
                    const existingIndex = next.findIndex((item) => item.key === key);
                    if (!trimmed) {
                        if (existingIndex >= 0) {
                            next = next.filter((item) => item.key !== key);
                        }
                    } else if (existingIndex >= 0) {
                        next[existingIndex] = { ...next[existingIndex], text: value };
                    } else {
                        const label = byKey.get(key)?.label ?? key;
                        next.push({ key, label, text: value });
                    }
                }
                return next;
            });
            setDraftTexts({});
        }, 400);
        return () => clearTimeout(timer);
    }, [draftTexts, byKey, setSelected]);

    useEffect(() => {
        if (!needsCatalogs) {
            return undefined;
        }
        const fetchKey = `${sourceIds}:${retry}`;
        if (loadedCatalogsKeyRef.current === fetchKey) {
            return undefined;
        }
        const controller = new AbortController();
        const loaded: Catalogs = {};
        const errors: string[] = [];
        const ids: string[] = JSON.parse(sourceIds);

        if (!ids.length) {
            loadedCatalogsKeyRef.current = fetchKey;
            setCatalogs({});
            setFailed([]);
            setCatalogProgress(undefined);
            return undefined;
        }

        let done = 0;
        const total = ids.length;
        setCatalogs(undefined);
        setFailed([]);
        setCatalogProgress({ done: 0, total });

        const timer = setTimeout(() => {
            void loadSources(
                ids,
                controller.signal,
                async (id) => {
                    try {
                        const { data, error } = await requestManager.graphQLClient.client.query<
                            GetSourceBrowseQuery,
                            GetSourceBrowseQueryVariables
                        >({
                            query: GET_SOURCE_BROWSE,
                            variables: { id },
                            fetchPolicy: retry ? 'network-only' : 'cache-first',
                            context: {
                                queryDeduplication: false,
                                fetchOptions: {
                                    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
                                },
                            },
                        });
                        if (error || !data?.source) {
                            errors.push(id);
                            return;
                        }
                        loaded[id] = data.source.filters;
                    } catch {
                        errors.push(id);
                    } finally {
                        done += 1;
                        if (!controller.signal.aborted) {
                            setCatalogProgress({ done, total });
                        }
                    }
                },
                4,
            ).then(() => {
                if (controller.signal.aborted) {
                    return;
                }
                loadedCatalogsKeyRef.current = fetchKey;
                setCatalogs({ ...loaded });
                setFailed(errors);
                setCatalogProgress(undefined);
            });
        }, 150);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [sourceIds, retry, needsCatalogs]);

    const { eligible, filters } = useMemo(() => {
        const changes: Record<string, FilterChangeInput[]> = {};
        const compatible = sources.filter(({ id }) => {
            const input = changesFor(id, byKey, selected);
            if (!input) {
                return false;
            }
            changes[id] = input;
            return true;
        });
        return { eligible: compatible, filters: changes };
    }, [sources, byKey, selected]);

    const activeSelections = useMemo(
        () =>
            selected.filter((item) => {
                const option = byKey.get(item.key);
                return option?.kind !== 'text' || !!item.text?.trim();
            }),
        [selected, byKey],
    );
    const filtered = activeSelections.length > 0;
    const feedScope = filtered
        ? JSON.stringify([scope, type, activeSelections.map(({ key, text }) => [key, text?.trim()]).sort()])
        : scope;

    const handleRetryCatalogs = useCallback(() => setRetry((n) => n + 1), []);

    const filterPanel = (
        <FilterPanelContent
            sources={sources}
            eligible={eligible}
            catalogs={catalogs}
            catalogProgress={catalogProgress}
            failed={failed}
            choices={choices}
            selected={selected}
            setSelected={setSelected}
            draftTexts={draftTexts}
            setDraftTexts={setDraftTexts}
            onRetryCatalogs={handleRetryCatalogs}
            onClose={onCloseFilters}
        />
    );

    return (
        <Stack sx={{ flexDirection: 'row', alignItems: 'flex-start', gap: 2 }}>
            <Stack sx={{ flex: 1, minWidth: 0, gap: 1.5 }}>
                {!!selected.length && (
                    <Paper
                        variant="outlined"
                        sx={{
                            p: 1.25,
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 0.75,
                        }}
                    >
                        {selected.map((item) => {
                            const kind = byKey.get(item.key)?.kind;
                            let { label } = item;
                            if (kind === 'exclude') {
                                label = `− ${item.label}`;
                            } else if (item.text?.trim()) {
                                label = `${item.label}: ${item.text.trim()}`;
                            }
                            return (
                                <Chip
                                    key={item.key}
                                    size="small"
                                    color={kind === 'exclude' ? 'error' : 'primary'}
                                    label={label}
                                    onDelete={() =>
                                        setSelected((prev) => prev.filter((existing) => existing.key !== item.key))
                                    }
                                />
                            );
                        })}
                        <Button
                            size="small"
                            onClick={() => {
                                setDraftTexts({});
                                setSelected([]);
                            }}
                            sx={{ ml: 'auto' }}
                        >
                            {t`Clear filters`}
                        </Button>
                    </Paper>
                )}

                {eligible.length ? (
                    <DiscoveryFeed
                        key={feedScope}
                        scope={feedScope}
                        type={filtered ? FetchSourceMangaType.Search : type}
                        sources={eligible}
                        allSources={allSources}
                        sourceById={sourceById}
                        filters={filters}
                        hideLibrary={hideLibrary}
                        isFilteredSearch={filtered}
                    />
                ) : (
                    <EmptyViewAbsoluteCentered
                        message={t`No sources support the selected filters`}
                        retry={
                            selected.length
                                ? () => {
                                      setDraftTexts({});
                                      setSelected([]);
                                  }
                                : undefined
                        }
                    />
                )}
            </Stack>

            {isDesktop && filterOpen && (
                <Paper
                    variant="outlined"
                    sx={{
                        width: 340,
                        flexShrink: 0,
                        position: 'sticky',
                        top: appBarHeight + 16,
                        maxHeight: `calc(100dvh - ${appBarHeight + 32}px)`,
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                    }}
                >
                    {filterPanel}
                </Paper>
            )}

            {!isDesktop && (
                <Drawer
                    anchor="right"
                    open={filterOpen}
                    onClose={onCloseFilters}
                    slotProps={{ paper: { sx: { width: 340, maxWidth: '90vw' } } }}
                >
                    {filterPanel}
                </Drawer>
            )}
        </Stack>
    );
}

export function Discover() {
    const { t } = useLingui();
    useAppTitle(t`Discover`);

    const theme = useTheme();
    const { appBarHeight } = useNavBarContext();
    const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
    const {
        settings: { browseLanguages, showNsfw, hideLibraryEntries },
        loading: settingsLoading,
    } = useMetadataServerSettings();
    const { data, loading, error, refetch } = requestManager.useGetSourceList();
    const { accessToken } = AuthManager.useSession();
    const scope = JSON.stringify([requestManager.getBaseUrl(), accessToken?.subject ?? 'local']);
    const [type, setType] = useLocalStorage<FetchSourceMangaType>(
        `discover.mode.${scope}`,
        FetchSourceMangaType.Popular,
    );
    const [ids, setIds] = useLocalStorage<string[]>(`discover.sources.${scope}`, []);
    const [filterOpen, setFilterOpen] = useState(() => isDesktop);
    const [activeFilterCount, setActiveFilterCount] = useState(0);

    const options = useMemo(
        () =>
            Sources.filter(data?.sources.nodes ?? [], {
                isNsfw: showNsfw ? undefined : false,
                languages: browseLanguages,
                enabled: true,
                removeLocalSource: true,
            }).filter((source) => type !== FetchSourceMangaType.Latest || source.supportsLatest),
        [data, showNsfw, browseLanguages, type],
    );
    const selected = useMemo(() => {
        const idSet = new Set(ids);
        return options.filter((source) => idSet.has(source.id));
    }, [options, ids]);
    const sourceById = useMemo(() => new Map((data?.sources.nodes ?? []).map((source) => [source.id, source])), [data]);
    const handleCloseFilters = useCallback(() => setFilterOpen(false), []);

    if (loading || settingsLoading) {
        return <LoadingPlaceholder />;
    }
    if (error) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load data`}
                messageExtra={getErrorMessage(error)}
                retry={() => void refetch()}
            />
        );
    }

    return (
        <Stack sx={{ gap: 2, p: 2 }}>
            <Paper variant="outlined" sx={{ p: 1.5 }}>
                <Stack
                    sx={{
                        flexDirection: { xs: 'column', md: 'row' },
                        alignItems: { xs: 'stretch', md: 'center' },
                        gap: 1.5,
                    }}
                >
                    <ToggleButtonGroup
                        size="small"
                        exclusive
                        value={type}
                        onChange={(_, value: FetchSourceMangaType | null) => {
                            if (value) {
                                setType(value);
                            }
                        }}
                        sx={{
                            flexShrink: 0,
                            '& .MuiToggleButton-root': {
                                px: 1.75,
                            },
                        }}
                    >
                        <ToggleButton value={FetchSourceMangaType.Popular}>{t`Popular`}</ToggleButton>
                        <ToggleButton value={FetchSourceMangaType.Latest}>{t`Latest`}</ToggleButton>
                    </ToggleButtonGroup>

                    <Autocomplete
                        multiple
                        size="small"
                        disableCloseOnSelect
                        limitTags={3}
                        options={options}
                        value={selected}
                        getOptionLabel={(source) => source.displayName}
                        getOptionKey={(source) => source.id}
                        isOptionEqualToValue={(a, b) => a.id === b.id}
                        onChange={(_, values) => setIds(values.map((source) => source.id))}
                        sx={{ flex: 1, minWidth: 220 }}
                        renderInput={(params) => <TextField {...params} size="small" label={t`Sources`} />}
                    />

                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap', flexShrink: 0 }}>
                        <Button
                            size="small"
                            variant="outlined"
                            disabled={!options.length || selected.length === options.length}
                            onClick={() => setIds(options.map((source) => source.id))}
                        >
                            {t`Select all`}
                        </Button>
                        {!!selected.length && (
                            <Button size="small" onClick={() => setIds([])}>
                                {t`Clear`}
                            </Button>
                        )}
                        <Badge badgeContent={activeFilterCount} color="primary" invisible={!activeFilterCount}>
                            <Button
                                size="small"
                                variant={filterOpen ? 'contained' : 'outlined'}
                                startIcon={<FilterListIcon />}
                                disabled={!selected.length}
                                onClick={() => setFilterOpen((open) => !open)}
                            >
                                {t`Filters`}
                            </Button>
                        </Badge>
                    </Stack>
                </Stack>
            </Paper>

            {!options.length && <EmptyViewAbsoluteCentered message={t`No matching sources`} />}

            {!!options.length && !selected.length && (
                <EmptyViewAbsoluteCentered
                    message={t`Choose sources to browse their titles together.`}
                    retry={() => setIds(options.map((source) => source.id))}
                />
            )}

            {!!selected.length && (
                <FilteredDiscovery
                    scope={scope}
                    key={JSON.stringify([scope, type, selected.map((source) => source.id)])}
                    type={type}
                    sources={selected}
                    allSources={options}
                    sourceById={sourceById}
                    hideLibrary={hideLibraryEntries}
                    appBarHeight={appBarHeight}
                    filterOpen={filterOpen}
                    onCloseFilters={handleCloseFilters}
                    onActiveFilterCountChange={setActiveFilterCount}
                />
            )}
        </Stack>
    );
}
