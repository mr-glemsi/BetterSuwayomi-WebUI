/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import FormControl from '@mui/material/FormControl';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ClearIcon from '@mui/icons-material/Clear';
import DownloadIcon from '@mui/icons-material/Download';
import FilterListIcon from '@mui/icons-material/FilterList';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import { Link as RouterLink } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { EmptyView } from '@/base/components/feedback/EmptyView.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { useLocalStorage } from '@/base/hooks/useStorage.tsx';
import { Notifications } from '@/base/notification/Notifications.ts';
import { useAppTitle } from '@/features/navigation-bar/hooks/useAppTitle.ts';
import { Trackers } from '@/features/tracker/services/Trackers.ts';
import {
    DEFAULT_TRACKER_LIST_FILTERS,
    type TrackerListEntryItem,
    type TrackerListFilters,
    type TrackerListMeta,
    type TrackerListSortBy,
    type TrackerListSortDir,
} from '@/features/tracker/lists/TrackerLists.types.ts';
import {
    countActiveFilters,
    extractAvailableFacets,
    filterTrackerEntries,
    sortTrackerEntries,
    STATUS_TAB_ALL,
} from '@/features/tracker/lists/TrackerListsFilters.ts';
import { TrackerListCard } from '@/features/tracker/lists/TrackerListCard.tsx';
import { TrackerListEntryDialog } from '@/features/tracker/lists/TrackerListEntryDialog.tsx';
import { TrackerListExportDialog } from '@/features/tracker/lists/TrackerListExportDialog.tsx';
import { TrackerListQuickImportDialog } from '@/features/tracker/lists/TrackerListQuickImportDialog.tsx';
import { TrackerListFilterPanel } from '@/features/tracker/lists/TrackerListFilterPanel.tsx';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';

const PAGE_CHUNK_SIZE = 60;

export function TrackerLists() {
    const { t } = useLingui();
    useAppTitle(t`Tracker Lists`);

    const [selectedTrackerId, setSelectedTrackerId] = useLocalStorage<number | null>('trackerLists:selectedId', null);
    const [sortBy, setSortBy] = useLocalStorage<TrackerListSortBy>('trackerLists:sortBy', 'updatedAt');
    const [sortDir, setSortDir] = useLocalStorage<TrackerListSortDir>('trackerLists:sortDir', 'desc');
    const [filterPanelOpen, setFilterPanelOpen] = useLocalStorage<boolean>('trackerLists:filterOpen', true);

    const [statusTab, setStatusTab] = useState<number>(STATUS_TAB_ALL);
    const [searchQuery, setSearchQuery] = useState<string>('');
    const deferredSearch = useDeferredValue(searchQuery);
    const [filters, setFilters] = useState<TrackerListFilters>(DEFAULT_TRACKER_LIST_FILTERS);
    const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_CHUNK_SIZE);

    const [entries, setEntries] = useState<TrackerListEntryItem[]>([]);
    const [loadingList, setLoadingList] = useState<boolean>(false);
    const [listError, setListError] = useState<string | null>(null);

    const [dialogEntry, setDialogEntry] = useState<TrackerListEntryItem | null>(null);
    const [dialogConfirmDelete, setDialogConfirmDelete] = useState<boolean>(false);
    const [exportOpen, setExportOpen] = useState<boolean>(false);
    const [quickImportEntry, setQuickImportEntry] = useState<TrackerListEntryItem | null>(null);

    const sentinelRef = useRef<HTMLDivElement | null>(null);
    const activeRequestRef = useRef<number>(0);

    const metaQuery = requestManager.useGetTrackersUserListMeta({ fetchPolicy: 'network-only' });

    const supportedTrackers: TrackerListMeta[] = useMemo(() => {
        const nodes = metaQuery.data?.trackers.nodes ?? [];
        return Trackers.getLoggedIn(nodes).filter((tracker) => tracker.supportsUserList);
    }, [metaQuery.data]);

    const activeTracker = useMemo(() => {
        if (supportedTrackers.length === 0) {
            return null;
        }
        return supportedTrackers.find((tr) => tr.id === selectedTrackerId) ?? supportedTrackers[0];
    }, [supportedTrackers, selectedTrackerId]);

    const loadList = useCallback(async (trackerId: number, forceRefresh = false) => {
        const reqId = ++activeRequestRef.current;
        setLoadingList(true);
        setListError(null);
        try {
            const { data } = await requestManager.getTrackerUserList(trackerId, forceRefresh).response;
            if (reqId !== activeRequestRef.current) {
                return;
            }
            setEntries(data?.trackerUserList.entries ?? []);
        } catch (e) {
            if (reqId !== activeRequestRef.current) {
                return;
            }
            setListError(getErrorMessage(e));
            setEntries([]);
        } finally {
            if (reqId === activeRequestRef.current) {
                setLoadingList(false);
            }
        }
    }, []);

    useEffect(() => {
        if (!activeTracker) {
            return;
        }
        setStatusTab(STATUS_TAB_ALL);
        setFilters(DEFAULT_TRACKER_LIST_FILTERS);
        setVisibleLimit(PAGE_CHUNK_SIZE);
        void loadList(activeTracker.id, false);
    }, [activeTracker?.id, loadList]);

    const statusLabelMap = useMemo(() => {
        const map = new Map<number, string>();
        for (const st of activeTracker?.statuses ?? []) {
            map.set(st.value, st.name);
        }
        return map;
    }, [activeTracker]);

    const facets = useMemo(() => extractAvailableFacets(entries), [entries]);
    const activeFilterCount = useMemo(() => countActiveFilters(filters), [filters]);

    const filteredEntries = useMemo(
        () => filterTrackerEntries(entries, filters, deferredSearch, statusTab),
        [entries, filters, deferredSearch, statusTab],
    );

    const sortedEntries = useMemo(
        () => sortTrackerEntries(filteredEntries, sortBy, sortDir),
        [filteredEntries, sortBy, sortDir],
    );

    const visibleEntries = useMemo(() => sortedEntries.slice(0, visibleLimit), [sortedEntries, visibleLimit]);
    const hasMore = visibleLimit < sortedEntries.length;

    useEffect(() => {
        setVisibleLimit(PAGE_CHUNK_SIZE);
    }, [statusTab, deferredSearch, filters, sortBy, sortDir]);

    useEffect(() => {
        if (!hasMore || !sentinelRef.current) {
            return;
        }
        const observer = new IntersectionObserver(
            (obs) => {
                if (obs.some((o) => o.isIntersecting)) {
                    setVisibleLimit((prev) => prev + PAGE_CHUNK_SIZE);
                }
            },
            { rootMargin: '400px' },
        );
        observer.observe(sentinelRef.current);
        return () => observer.disconnect();
    }, [hasMore, visibleEntries.length]);

    const handleOpenEdit = useCallback((entry: TrackerListEntryItem) => {
        setDialogConfirmDelete(false);
        setDialogEntry(entry);
    }, []);

    const handleOpenDelete = useCallback((entry: TrackerListEntryItem) => {
        setDialogConfirmDelete(true);
        setDialogEntry(entry);
    }, []);

    const handleSaveEntry = useCallback(
        async (patch: { status: number; lastChapterRead: number; scoreString: string | null; private?: boolean }) => {
            if (!dialogEntry || !activeTracker) {
                return;
            }
            try {
                const { data } = await requestManager.updateTrackerUserListEntry({
                    trackerId: activeTracker.id,
                    remoteId: dialogEntry.remoteId,
                    libraryId: dialogEntry.libraryId,
                    status: patch.status,
                    lastChapterRead: patch.lastChapterRead,
                    scoreString: patch.scoreString,
                    private: patch.private,
                }).response;
                const updated = data?.updateTrackerUserListEntry.entry;
                if (updated) {
                    setEntries((prev) => prev.map((item) => (item.remoteId === updated.remoteId ? updated : item)));
                }
                Notifications.success(t`Updated "${dialogEntry.title}"`);
            } catch (e) {
                Notifications.error(t`Could not update tracker entry`, getErrorMessage(e));
                throw e;
            }
        },
        [dialogEntry, activeTracker, t],
    );

    const handleDeleteEntry = useCallback(async () => {
        if (!dialogEntry || !activeTracker) {
            return;
        }
        try {
            await requestManager.deleteTrackerUserListEntry({
                trackerId: activeTracker.id,
                remoteId: dialogEntry.remoteId,
                libraryId: dialogEntry.libraryId,
                unbindLocal: true,
            }).response;
            setEntries((prev) => prev.filter((item) => item.remoteId !== dialogEntry.remoteId));
            Notifications.success(t`Removed "${dialogEntry.title}" from ${activeTracker.name}`);
        } catch (e) {
            Notifications.error(t`Could not remove tracker entry`, getErrorMessage(e));
            throw e;
        }
    }, [dialogEntry, activeTracker, t]);

    const handleOpenQuickImport = useCallback((entry: TrackerListEntryItem) => {
        setQuickImportEntry(entry);
    }, []);

    const handleQuickImported = useCallback((importedEntry: TrackerListEntryItem, localMangaId: number) => {
        setEntries((prev) =>
            prev.map((item) =>
                item.remoteId === importedEntry.remoteId ? { ...item, inLibrary: true, localMangaId } : item,
            ),
        );
    }, []);

    if (metaQuery.loading && !metaQuery.data) {
        return <LoadingPlaceholder />;
    }

    if (metaQuery.error && !metaQuery.data) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Could not load tracker accounts`}
                messageExtra={getErrorMessage(metaQuery.error)}
                retry={() => void metaQuery.refetch()}
            />
        );
    }

    if (!activeTracker) {
        return (
            <Stack
                spacing={2}
                sx={{
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 'calc(100vh - 120px)',
                    p: 3,
                    textAlign: 'center',
                }}
            >
                <Typography variant="h6">{t`No supported tracker connected`}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 460 }}>
                    {t`Sign in to AniList, MyAnimeList, Kitsu, or MangaUpdates in Tracking settings to browse your lists.`}
                </Typography>
                <Button variant="contained" component={RouterLink} to={AppRoutes.settings.children.tracking.path}>
                    {t`Open Tracking Settings`}
                </Button>
            </Stack>
        );
    }

    return (
        <Box sx={{ display: 'flex', width: '100%', minHeight: 'calc(100vh - 64px)', alignItems: 'flex-start' }}>
            <Box sx={{ flex: 1, minWidth: 0, p: { xs: 1.5, md: 2.5 } }}>
                {/* Top toolbar */}
                <Stack spacing={1.5} sx={{ mb: 2 }}>
                    <Stack
                        direction={{ xs: 'column', md: 'row' }}
                        spacing={1.25}
                        sx={{ alignItems: { xs: 'stretch', md: 'center' }, justifyContent: 'space-between' }}
                    >
                        {/* Tracker switcher */}
                        <ToggleButtonGroup
                            exclusive
                            size="small"
                            value={activeTracker.id}
                            onChange={(_, id: number | null) => {
                                if (id !== null) {
                                    setSelectedTrackerId(id);
                                }
                            }}
                            sx={{ flexWrap: 'wrap' }}
                        >
                            {supportedTrackers.map((tr) => (
                                <ToggleButton key={tr.id} value={tr.id} sx={{ gap: 1, textTransform: 'none', px: 1.5 }}>
                                    <Box
                                        component="img"
                                        src={requestManager.getValidImgUrlFor(tr.icon)}
                                        alt={tr.name}
                                        sx={{ width: 18, height: 18, borderRadius: 0.5 }}
                                    />
                                    <span>{tr.name}</span>
                                </ToggleButton>
                            ))}
                        </ToggleButtonGroup>

                        {/* Search / Sort / Refresh / Filter */}
                        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
                            <TextField
                                size="small"
                                placeholder={t`Search your list…`}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                sx={{ minWidth: { xs: '100%', sm: 220 }, flex: { xs: 1, sm: 'initial' } }}
                                slotProps={{
                                    input: {
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <SearchIcon fontSize="small" />
                                            </InputAdornment>
                                        ),
                                        endAdornment: searchQuery ? (
                                            <InputAdornment position="end">
                                                <IconButton
                                                    size="small"
                                                    aria-label={t`Clear`}
                                                    onClick={() => setSearchQuery('')}
                                                >
                                                    <ClearIcon fontSize="small" />
                                                </IconButton>
                                            </InputAdornment>
                                        ) : null,
                                    },
                                }}
                            />

                            <FormControl size="small" sx={{ minWidth: 160 }}>
                                <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as TrackerListSortBy)}>
                                    <MenuItem value="updatedAt">{t`Last updated`}</MenuItem>
                                    <MenuItem value="userScore">{t`My score`}</MenuItem>
                                    <MenuItem value="communityScore">{t`Community rating`}</MenuItem>
                                    <MenuItem value="title">{t`Title`}</MenuItem>
                                    <MenuItem value="progress">{t`Reading progress`}</MenuItem>
                                    <MenuItem value="totalChapters">{t`Chapter count`}</MenuItem>
                                </Select>
                            </FormControl>

                            <CustomTooltip title={sortDir === 'desc' ? t`Descending` : t`Ascending`}>
                                <IconButton
                                    size="small"
                                    aria-label={sortDir === 'desc' ? t`Descending` : t`Ascending`}
                                    onClick={() => setSortDir(sortDir === 'desc' ? 'asc' : 'desc')}
                                    sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
                                >
                                    {sortDir === 'desc' ? (
                                        <ArrowDownwardIcon fontSize="small" />
                                    ) : (
                                        <ArrowUpwardIcon fontSize="small" />
                                    )}
                                </IconButton>
                            </CustomTooltip>

                            <CustomTooltip title={t`Refresh from ${activeTracker.name}`}>
                                <span>
                                    <IconButton
                                        size="small"
                                        aria-label={t`Refresh from ${activeTracker.name}`}
                                        disabled={loadingList}
                                        onClick={() => void loadList(activeTracker.id, true)}
                                        sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
                                    >
                                        {loadingList ? (
                                            <CircularProgress size={18} />
                                        ) : (
                                            <RefreshIcon fontSize="small" />
                                        )}
                                    </IconButton>
                                </span>
                            </CustomTooltip>

                            <CustomTooltip title={t`Export`}>
                                <span>
                                    <IconButton
                                        size="small"
                                        disabled={entries.length === 0}
                                        onClick={() => setExportOpen(true)}
                                        aria-label={t`Export`}
                                        sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
                                    >
                                        <DownloadIcon fontSize="small" />
                                    </IconButton>
                                </span>
                            </CustomTooltip>

                            <Badge badgeContent={activeFilterCount} color="primary">
                                <Button
                                    size="small"
                                    variant={filterPanelOpen ? 'contained' : 'outlined'}
                                    startIcon={<FilterListIcon />}
                                    onClick={() => setFilterPanelOpen(!filterPanelOpen)}
                                >
                                    {t`Filters`}
                                </Button>
                            </Badge>
                        </Stack>
                    </Stack>

                    {/* Status tabs */}
                    <Tabs
                        value={statusTab}
                        onChange={(_, next: number) => setStatusTab(next)}
                        variant="scrollable"
                        scrollButtons="auto"
                        sx={{ borderBottom: 1, borderColor: 'divider', minHeight: 40 }}
                    >
                        <Tab
                            value={STATUS_TAB_ALL}
                            label={`${t`All`} (${facets.totalCount})`}
                            sx={{ minHeight: 40, textTransform: 'none' }}
                        />
                        {activeTracker.statuses.map((st) => (
                            <Tab
                                key={st.value}
                                value={st.value}
                                label={`${st.name} (${facets.statusCounts[st.value] ?? 0})`}
                                sx={{ minHeight: 40, textTransform: 'none' }}
                            />
                        ))}
                    </Tabs>

                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                        <Typography variant="caption" color="text.secondary">
                            {t`${sortedEntries.length} / ${entries.length} titles`}
                        </Typography>
                        {activeFilterCount > 0 && (
                            <Chip
                                size="small"
                                label={t`Clear filters`}
                                onDelete={() => setFilters(DEFAULT_TRACKER_LIST_FILTERS)}
                                onClick={() => setFilters(DEFAULT_TRACKER_LIST_FILTERS)}
                            />
                        )}
                    </Stack>
                </Stack>

                {/* Grid content */}
                {(() => {
                    if (loadingList && entries.length === 0) {
                        return <LoadingPlaceholder />;
                    }
                    if (listError) {
                        return (
                            <EmptyView
                                message={t`Could not load ${activeTracker.name} list`}
                                messageExtra={listError}
                                retry={() => void loadList(activeTracker.id, true)}
                                sx={{ minHeight: 360, px: 2 }}
                            />
                        );
                    }
                    if (sortedEntries.length === 0) {
                        return (
                            <EmptyView
                                message={entries.length === 0 ? t`Your list is empty` : t`No matching entries`}
                                messageExtra={
                                    activeFilterCount > 0 || searchQuery.trim()
                                        ? t`Try clearing your search or filters.`
                                        : undefined
                                }
                                sx={{ minHeight: 360, px: 2 }}
                            />
                        );
                    }
                    return (
                        <>
                            <Box
                                sx={{
                                    display: 'grid',
                                    gap: 1.75,
                                    gridTemplateColumns: {
                                        xs: 'repeat(2, minmax(0, 1fr))',
                                        sm: 'repeat(3, minmax(0, 1fr))',
                                        md: 'repeat(4, minmax(0, 1fr))',
                                        lg: filterPanelOpen ? 'repeat(4, minmax(0, 1fr))' : 'repeat(5, minmax(0, 1fr))',
                                        xl: filterPanelOpen ? 'repeat(5, minmax(0, 1fr))' : 'repeat(6, minmax(0, 1fr))',
                                    },
                                }}
                            >
                                {visibleEntries.map((entry) => (
                                    <TrackerListCard
                                        key={`${entry.trackerId}-${entry.remoteId}`}
                                        entry={entry}
                                        statusLabel={statusLabelMap.get(entry.status) ?? ''}
                                        canDelete={activeTracker.supportsTrackDeletion}
                                        onEdit={handleOpenEdit}
                                        onDelete={handleOpenDelete}
                                        onQuickImport={handleOpenQuickImport}
                                    />
                                ))}
                            </Box>
                            {hasMore && (
                                <Box ref={sentinelRef} sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
                                    <CircularProgress size={24} />
                                </Box>
                            )}
                        </>
                    );
                })()}
            </Box>

            <TrackerListFilterPanel
                open={filterPanelOpen}
                onClose={() => setFilterPanelOpen(false)}
                filters={filters}
                onChange={setFilters}
                facets={facets}
                activeFilterCount={activeFilterCount}
            />

            <TrackerListEntryDialog
                open={dialogEntry !== null}
                entry={dialogEntry}
                tracker={activeTracker}
                initialConfirmDelete={dialogConfirmDelete}
                onClose={() => setDialogEntry(null)}
                onSave={handleSaveEntry}
                onDelete={handleDeleteEntry}
            />

            <TrackerListExportDialog
                open={exportOpen}
                onClose={() => setExportOpen(false)}
                tracker={activeTracker}
                allEntries={entries}
                filteredEntries={sortedEntries}
                statusLabelMap={statusLabelMap}
                hasActiveFilterOrTab={
                    statusTab !== STATUS_TAB_ALL || activeFilterCount > 0 || searchQuery.trim().length > 0
                }
            />

            <TrackerListQuickImportDialog
                open={quickImportEntry !== null}
                entry={quickImportEntry}
                tracker={activeTracker}
                onClose={() => setQuickImportEntry(null)}
                onImported={handleQuickImported}
            />
        </Box>
    );
}
