/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CleaningServicesIcon from '@mui/icons-material/CleaningServices';
import CompressIcon from '@mui/icons-material/Compress';
import DeleteForeverIcon from '@mui/icons-material/DeleteForever';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { ListSubheader } from '@/base/components/lists/ListSubheader.tsx';
import { Notifications } from '@/base/notification/Notifications.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type { GetNonLibraryMangaDataQuery } from '@/lib/graphql/generated/graphql.ts';
import { DatabaseType, NonLibraryDataFilter, ResidualMangaStatus } from '@/lib/graphql/generated/graphql-base.types.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import {
    createUpdateMetadataServerSettings,
    useMetadataServerSettings,
} from '@/features/settings/services/ServerSettingsMetadata.ts';
import type { MetadataHistorySettings } from '@/features/history/History.types.ts';
import { useAppTitle } from '@/features/navigation-bar/hooks/useAppTitle.ts';

type ResidualItem = GetNonLibraryMangaDataQuery['nonLibraryMangaData']['items'][number];
const PAGE_SIZE = 60;

const formatBytes = (rawBytes: string | number | undefined): string => {
    const bytes = typeof rawBytes === 'string' ? Number(rawBytes) : (rawBytes ?? 0);
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return '0 B';
    }
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
        value /= 1024;
        unitIndex += 1;
    }
    const digits = unitIndex === 0 || value >= 100 ? 0 : 1;
    return `${value.toFixed(digits)} ${units[unitIndex]}`;
};

export const HistorySettings = () => {
    const { t } = useLingui();

    useAppTitle(t`History & Data`);

    const {
        settings: { hideHistory },
        request: { loading, error, refetch },
    } = useMetadataServerSettings();
    const updateMetadataServerSettings = createUpdateMetadataServerSettings<keyof MetadataHistorySettings>((e) =>
        Notifications.error(t`Failed to save changes`, getErrorMessage(e)),
    );

    const serverSettingsRequest = requestManager.useGetServerSettings();
    const [mutateServerSettings, { loading: savingAutoClean }] = requestManager.useUpdateServerSettings();
    const rawAutoCleanDays = serverSettingsRequest.data?.settings.autoCleanBrowseDataDays;
    const autoCleanBrowseDataDays =
        rawAutoCleanDays === 0 || rawAutoCleanDays === 3 || rawAutoCleanDays === 7 ? rawAutoCleanDays : 7;

    const handleAutoCleanDaysChange = useCallback(
        async (days: number) => {
            try {
                await mutateServerSettings({
                    variables: { input: { settings: { autoCleanBrowseDataDays: days } } },
                });
            } catch (e) {
                Notifications.error(t`Failed to save changes`, getErrorMessage(e));
            }
        },
        [mutateServerSettings, t],
    );

    const [filter, setFilter] = useState<NonLibraryDataFilter>(NonLibraryDataFilter.HasDataNeverInLibrary);
    const [searchInput, setSearchInput] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [extraItems, setExtraItems] = useState<ResidualItem[]>([]);
    const [hasMoreOverride, setHasMoreOverride] = useState<boolean | null>(null);
    const [loadingMore, setLoadingMore] = useState(false);
    const [selectedMangaIds, setSelectedMangaIds] = useState<Set<number>>(() => new Set());
    const [selectAllMatching, setSelectAllMatching] = useState(false);
    const [busyAction, setBusyAction] = useState<'purge' | 'logs' | 'compact' | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchInput.trim());
        }, 250);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const queryVars = useMemo(
        () => ({
            filter,
            search: debouncedSearch || null,
            offset: 0,
            limit: PAGE_SIZE,
        }),
        [filter, debouncedSearch],
    );

    const {
        data: residualData,
        loading: residualLoading,
        refetch: refetchResidual,
    } = requestManager.useGetNonLibraryMangaData(queryVars);

    useEffect(() => {
        setExtraItems([]);
        setHasMoreOverride(null);
        setSelectedMangaIds(new Set());
        setSelectAllMatching(false);
    }, [filter, debouncedSearch]);

    const summary = residualData?.nonLibraryMangaData;
    const visibleItems = useMemo(() => {
        const base = summary?.items ?? [];
        if (!extraItems.length) {
            return base;
        }
        const seen = new Set(base.map((item) => item.mangaId));
        return [...base, ...extraItems.filter((item) => !seen.has(item.mangaId))];
    }, [summary?.items, extraItems]);

    const hasMore = hasMoreOverride ?? summary?.hasMore ?? false;
    const isH2 = summary?.databaseType === DatabaseType.H2;

    const refreshCurrentList = useCallback(async () => {
        setExtraItems([]);
        setHasMoreOverride(null);
        await refetchResidual(queryVars);
    }, [refetchResidual, queryVars]);

    const handleLoadMore = useCallback(async () => {
        if (loadingMore || !hasMore) {
            return;
        }
        setLoadingMore(true);
        try {
            const res = await requestManager.getNonLibraryMangaData({
                filter,
                search: debouncedSearch || null,
                offset: visibleItems.length,
                limit: PAGE_SIZE,
            }).response;
            const nextPayload = res.data?.nonLibraryMangaData;
            if (nextPayload) {
                setExtraItems((prev) => [...prev, ...nextPayload.items]);
                setHasMoreOverride(nextPayload.hasMore);
            }
        } catch (e) {
            Notifications.error(t`Failed to load more items`, getErrorMessage(e));
        } finally {
            setLoadingMore(false);
        }
    }, [loadingMore, hasMore, filter, debouncedSearch, visibleItems.length, t]);

    const visibleSelectedCount = useMemo(
        () => visibleItems.filter((item) => selectedMangaIds.has(item.mangaId)).length,
        [visibleItems, selectedMangaIds],
    );
    const allVisibleSelected = visibleItems.length > 0 && visibleSelectedCount === visibleItems.length;

    const toggleSelect = useCallback((mangaId: number) => {
        setSelectAllMatching(false);
        setSelectedMangaIds((prev) => {
            const next = new Set(prev);
            if (next.has(mangaId)) {
                next.delete(mangaId);
            } else {
                next.add(mangaId);
            }
            return next;
        });
    }, []);

    const toggleSelectAllVisible = useCallback(() => {
        if (allVisibleSelected || selectAllMatching) {
            setSelectAllMatching(false);
            setSelectedMangaIds((prev) => {
                const next = new Set(prev);
                for (const item of visibleItems) {
                    next.delete(item.mangaId);
                }
                return next;
            });
            return;
        }
        setSelectedMangaIds((prev) => {
            const next = new Set(prev);
            for (const item of visibleItems) {
                next.add(item.mangaId);
            }
            return next;
        });
    }, [allVisibleSelected, selectAllMatching, visibleItems]);

    const runPurge = useCallback(
        async (opts: {
            mangaIds?: number[];
            purgeAllNonLibrary?: boolean;
            filter?: NonLibraryDataFilter;
            search?: string | null;
            title: string;
            message: string;
        }) => {
            try {
                await Confirmation.show({
                    title: opts.title,
                    message: opts.message,
                    actions: {
                        confirm: {
                            title: t`Delete all data`,
                        },
                    },
                });
            } catch {
                return;
            }

            setBusyAction('purge');
            try {
                const res = await requestManager.purgeMangaData({
                    mangaIds: opts.mangaIds,
                    purgeAllNonLibrary: opts.purgeAllNonLibrary,
                    filter: opts.filter,
                    search: opts.search,
                }).response;
                if (res.error) {
                    throw res.error;
                }
                const payload = res.data?.purgeMangaData;
                const deletedCount = payload?.deletedMangaCount ?? 0;
                const freed = formatBytes(payload?.freedBytes);
                setSelectAllMatching(false);
                setSelectedMangaIds((prev) => {
                    if (opts.purgeAllNonLibrary) {
                        return new Set();
                    }
                    const next = new Set(prev);
                    for (const id of opts.mangaIds ?? []) {
                        next.delete(id);
                    }
                    return next;
                });
                await refreshCurrentList();
                Notifications.show(t`Deleted ${deletedCount} series (${freed} freed)`, {
                    variant: 'success',
                });
            } catch (e) {
                Notifications.error(t`Failed to delete manga data`, getErrorMessage(e));
            } finally {
                setBusyAction(null);
            }
        },
        [t, refreshCurrentList],
    );

    const handlePurgeCurrentCategory = useCallback(() => {
        const targetCount = summary?.filteredCount ?? 0;
        if (!targetCount) {
            return;
        }
        runPurge({
            purgeAllNonLibrary: true,
            filter,
            search: debouncedSearch || null,
            title: t`Delete all ${targetCount} series`,
            message: t`Permanently remove all ${targetCount} matching non-library series along with their database records, covers, page cache, OCR/AI cache, and downloads? Library series and their folders will not be touched.`,
        });
    }, [filter, debouncedSearch, summary?.filteredCount, runPurge, t]);

    const handlePurgeSelected = useCallback(() => {
        if (selectAllMatching) {
            handlePurgeCurrentCategory();
            return;
        }
        const ids = [...selectedMangaIds];
        if (!ids.length) {
            return;
        }
        runPurge({
            mangaIds: ids,
            title: t`Delete all data`,
            message: t`Permanently remove all database records, reading progress, covers, page cache, OCR/AI cache, and downloads for ${ids.length} selected series? This cannot be undone.`,
        });
    }, [selectAllMatching, handlePurgeCurrentCategory, selectedMangaIds, runPurge, t]);

    const handleClearLogs = useCallback(async () => {
        try {
            await Confirmation.show({
                title: t`Clear server logs?`,
                message: t`Clears application.log and removes archived log files from the logs folder.`,
                actions: {
                    confirm: {
                        title: t`Clear`,
                    },
                },
            });
        } catch {
            return;
        }

        setBusyAction('logs');
        try {
            const res = await requestManager.clearServerLogs().response;
            if (res.error) {
                throw res.error;
            }
            const freed = formatBytes(res.data?.clearServerLogs.freedBytes);
            await refreshCurrentList();
            Notifications.show(t`Server logs cleared (${freed} freed)`, { variant: 'success' });
        } catch (e) {
            Notifications.error(t`Failed to clear server logs`, getErrorMessage(e));
        } finally {
            setBusyAction(null);
        }
    }, [t, refreshCurrentList]);

    const handleCompactDatabase = useCallback(async () => {
        try {
            await Confirmation.show({
                title: t`Compact database?`,
                message: t`Rewrites unused space inside the H2 database file to reclaim disk space and remove leftover deleted blocks.`,
                actions: {
                    confirm: {
                        title: t`Compact`,
                    },
                },
            });
        } catch {
            return;
        }

        setBusyAction('compact');
        try {
            const res = await requestManager.compactDatabase().response;
            if (res.error) {
                throw res.error;
            }
            const payload = res.data?.compactDatabase;
            if (payload?.compacted) {
                const before = formatBytes(payload.sizeBeforeBytes);
                const after = formatBytes(payload.sizeAfterBytes);
                Notifications.show(t`Database compacted (${before} → ${after})`, { variant: 'success' });
            } else {
                Notifications.show(payload?.message ?? t`Database compaction skipped`, { variant: 'info' });
            }
            await refreshCurrentList();
        } catch (e) {
            Notifications.error(t`Failed to compact database`, getErrorMessage(e));
        } finally {
            setBusyAction(null);
        }
    }, [t, refreshCurrentList]);

    if (loading) {
        return <LoadingPlaceholder />;
    }

    if (error) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load data`}
                messageExtra={getErrorMessage(error)}
                retry={() => refetch().catch(defaultPromiseErrorHandler('HistorySettings::refetch'))}
            />
        );
    }

    const filterChips: { key: NonLibraryDataFilter; label: string }[] = [
        {
            key: NonLibraryDataFilter.HasDataNeverInLibrary,
            label: t`Has data · Never in library (${summary?.hasDataNeverInLibraryCount ?? 0})`,
        },
        {
            key: NonLibraryDataFilter.HiddenFromHistory,
            label: t`Hidden from history (${summary?.hiddenFromHistoryCount ?? 0})`,
        },
        {
            key: NonLibraryDataFilter.InHistory,
            label: t`In history (${summary?.inHistoryCount ?? 0})`,
        },
        {
            key: NonLibraryDataFilter.RemovedFromLibrary,
            label: t`Removed from library (${summary?.removedFromLibraryCount ?? 0})`,
        },
        {
            key: NonLibraryDataFilter.VisitedOnly,
            label: t`Visited only (${summary?.visitedOnlyCount ?? 0})`,
        },
        {
            key: NonLibraryDataFilter.All,
            label: t`All (${summary?.totalCount ?? 0})`,
        },
    ];

    const renderStatusChip = (item: ResidualItem) => {
        if (!item.neverInLibrary) {
            return <Chip size="small" color="secondary" variant="outlined" label={t`Removed from library`} />;
        }
        switch (item.status) {
            case ResidualMangaStatus.HiddenFromHistory:
                return <Chip size="small" color="warning" label={t`Hidden from history`} />;
            case ResidualMangaStatus.InHistory:
                return <Chip size="small" color="info" label={t`In history`} />;
            case ResidualMangaStatus.VisitedOnly:
            default:
                return <Chip size="small" variant="outlined" label={t`Visited only`} />;
        }
    };

    const currentCategoryCount = summary?.filteredCount ?? 0;

    return (
        <Box sx={{ pb: 4 }}>
            <List sx={{ pt: 0 }}>
                <ListItem>
                    <ListItemText primary={t`Hide history`} />
                    <Switch
                        edge="end"
                        checked={hideHistory}
                        onChange={() => updateMetadataServerSettings('hideHistory', !hideHistory)}
                    />
                </ListItem>
            </List>

            <Divider />

            <List subheader={<ListSubheader>{t`Database & Log Maintenance`}</ListSubheader>}>
                <ListItem sx={{ gap: 2, flexWrap: 'wrap', justifyContent: 'space-between' }}>
                    <ListItemText
                        primary={t`Auto-clean unvisited browse data`}
                        secondary={t`Periodically removes cached covers for unvisited Discover, Browse, or Search series, and deletes expired database entries after 14 days. Library, read, bookmarked, downloaded, and tracked series are never touched.`}
                        sx={{ flex: '1 1 260px', mr: 1 }}
                    />
                    <Select
                        size="small"
                        value={autoCleanBrowseDataDays}
                        disabled={serverSettingsRequest.loading || savingAutoClean}
                        aria-label={t`Auto-clean unvisited browse data`}
                        onChange={(e) => {
                            handleAutoCleanDaysChange(Number(e.target.value)).catch(() => {});
                        }}
                        sx={{ minWidth: 150 }}
                    >
                        <MenuItem value={0}>{t`Off`}</MenuItem>
                        <MenuItem value={3}>{t`Every 3 days`}</MenuItem>
                        <MenuItem value={7}>{t`Every 7 days`}</MenuItem>
                    </Select>
                </ListItem>
                <ListItem
                    secondaryAction={
                        <Button
                            size="small"
                            variant="outlined"
                            startIcon={busyAction === 'compact' ? <CircularProgress size={14} /> : <CompressIcon />}
                            disabled={!isH2 || busyAction !== null}
                            onClick={handleCompactDatabase}
                        >
                            {t`Compact`}
                        </Button>
                    }
                >
                    <ListItemText
                        primary={t`Compact database`}
                        secondary={
                            summary
                                ? t`Current size: ${formatBytes(summary.databaseSizeBytes)} — reclaims deleted blocks inside database.mv.db`
                                : t`Reclaims deleted blocks inside database.mv.db`
                        }
                    />
                </ListItem>
                <ListItem
                    secondaryAction={
                        <Button
                            size="small"
                            variant="outlined"
                            color="warning"
                            startIcon={
                                busyAction === 'logs' ? <CircularProgress size={14} /> : <CleaningServicesIcon />
                            }
                            disabled={busyAction !== null || (summary?.logsSizeBytes ?? '0') === '0'}
                            onClick={handleClearLogs}
                        >
                            {t`Clear logs`}
                        </Button>
                    }
                >
                    <ListItemText
                        primary={t`Server logs`}
                        secondary={
                            summary
                                ? t`${summary.logsFileCount} files (${formatBytes(summary.logsSizeBytes)})`
                                : t`Loading...`
                        }
                    />
                </ListItem>
                {summary && summary.backupsFileCount > 0 && (
                    <ListItem>
                        <ListItemText
                            primary={t`Automated backups`}
                            secondary={t`${summary.backupsFileCount} files (${formatBytes(summary.backupsSizeBytes)}) — older backups keep snapshots from when they were created`}
                        />
                    </ListItem>
                )}
            </List>

            <Divider />

            <Box sx={{ p: 2 }}>
                <Stack sx={{ gap: 2 }}>
                    <Stack
                        sx={{
                            flexDirection: { xs: 'column', sm: 'row' },
                            alignItems: { xs: 'flex-start', sm: 'center' },
                            justifyContent: 'space-between',
                            gap: 1.5,
                        }}
                    >
                        <Box>
                            <Typography variant="subtitle1">{t`Non-library & Residual Series Data`}</Typography>
                            <Typography variant="caption" color="text.secondary">
                                {summary
                                    ? t`${summary.filteredCount} series (${formatBytes(summary.filteredSizeBytes)}) · ${summary.totalCount} total non-library series (${formatBytes(summary.totalSizeBytes)})`
                                    : t`Inspect series visited or removed from history that still have database or cache leftovers`}
                            </Typography>
                        </Box>
                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                            <CustomTooltip title={t`Refresh`}>
                                <span>
                                    <IconButton
                                        size="small"
                                        disabled={residualLoading || busyAction !== null}
                                        onClick={() => refreshCurrentList().catch(() => {})}
                                        aria-label={t`Refresh`}
                                    >
                                        <RefreshIcon fontSize="small" />
                                    </IconButton>
                                </span>
                            </CustomTooltip>
                            {(selectedMangaIds.size > 0 || selectAllMatching) && (
                                <Button
                                    size="small"
                                    variant="contained"
                                    color="error"
                                    startIcon={
                                        busyAction === 'purge' ? (
                                            <CircularProgress size={14} color="inherit" />
                                        ) : (
                                            <DeleteForeverIcon />
                                        )
                                    }
                                    disabled={busyAction !== null}
                                    onClick={handlePurgeSelected}
                                >
                                    {selectAllMatching
                                        ? t`Delete all ${currentCategoryCount} series`
                                        : t`Delete selected (${selectedMangaIds.size} series)`}
                                </Button>
                            )}
                            {!selectAllMatching && (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="error"
                                    startIcon={
                                        busyAction === 'purge' ? (
                                            <CircularProgress size={14} color="inherit" />
                                        ) : (
                                            <DeleteSweepIcon />
                                        )
                                    }
                                    disabled={currentCategoryCount === 0 || busyAction !== null}
                                    onClick={handlePurgeCurrentCategory}
                                >
                                    {t`Delete all (${currentCategoryCount} series)`}
                                </Button>
                            )}
                        </Stack>
                    </Stack>

                    <Stack
                        sx={{
                            flexDirection: { xs: 'column', sm: 'row' },
                            alignItems: { xs: 'stretch', sm: 'center' },
                            justifyContent: 'space-between',
                            gap: 1.5,
                        }}
                    >
                        <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: 1 }}>
                            {filterChips.map(({ key, label }) => (
                                <Chip
                                    key={key}
                                    label={label}
                                    size="small"
                                    color={filter === key ? 'primary' : 'default'}
                                    variant={filter === key ? 'filled' : 'outlined'}
                                    onClick={() => setFilter(key)}
                                />
                            ))}
                        </Stack>
                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                            {visibleItems.length > 0 && (
                                <Button size="small" onClick={toggleSelectAllVisible} sx={{ flexShrink: 0 }}>
                                    {allVisibleSelected || selectAllMatching ? t`Deselect all` : t`Select all`}
                                </Button>
                            )}
                            <TextField
                                size="small"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                placeholder={t`Search series or source...`}
                                slotProps={{
                                    input: {
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <SearchIcon fontSize="small" />
                                            </InputAdornment>
                                        ),
                                    },
                                }}
                                sx={{ minWidth: { sm: 240 }, flex: 1 }}
                            />
                        </Stack>
                    </Stack>

                    {(allVisibleSelected || selectAllMatching) && currentCategoryCount > visibleItems.length && (
                        <Alert
                            severity={selectAllMatching ? 'warning' : 'info'}
                            action={
                                selectAllMatching ? (
                                    <Button
                                        color="inherit"
                                        size="small"
                                        onClick={() => {
                                            setSelectAllMatching(false);
                                            setSelectedMangaIds(new Set());
                                        }}
                                    >
                                        {t`Clear selection`}
                                    </Button>
                                ) : (
                                    <Button color="inherit" size="small" onClick={() => setSelectAllMatching(true)}>
                                        {t`Select all ${currentCategoryCount} series`}
                                    </Button>
                                )
                            }
                        >
                            {selectAllMatching
                                ? t`All ${currentCategoryCount} series in this category are selected.`
                                : t`${visibleItems.length} loaded series are selected out of ${currentCategoryCount} total in this category.`}
                        </Alert>
                    )}

                    {(() => {
                        if (residualLoading && !summary) {
                            return (
                                <Box sx={{ py: 4, display: 'flex', justifyContent: 'center' }}>
                                    <CircularProgress size={28} />
                                </Box>
                            );
                        }
                        if (!visibleItems.length) {
                            return (
                                <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
                                    {summary?.totalCount
                                        ? t`No entries match the current filter`
                                        : t`No non-library residual manga data found`}
                                </Typography>
                            );
                        }
                        return (
                            <Stack sx={{ gap: 1 }}>
                                {visibleItems.map((item) => {
                                    const isSelected = selectAllMatching || selectedMangaIds.has(item.mangaId);
                                    const totalBytes = Number(item.totalSizeBytes);
                                    const dlBytes = Number(item.downloadsSizeBytes);
                                    return (
                                        <Card key={item.mangaId} variant="outlined">
                                            <Stack
                                                sx={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    gap: 1.5,
                                                    p: 1.25,
                                                }}
                                            >
                                                <Checkbox
                                                    size="small"
                                                    checked={isSelected}
                                                    disabled={busyAction !== null}
                                                    onChange={() => toggleSelect(item.mangaId)}
                                                />
                                                <Avatar
                                                    variant="rounded"
                                                    src={
                                                        item.thumbnailUrl
                                                            ? requestManager.getValidImgUrlFor(item.thumbnailUrl)
                                                            : undefined
                                                    }
                                                    alt={item.title}
                                                    sx={{ width: 42, height: 56, flexShrink: 0 }}
                                                >
                                                    <MenuBookIcon fontSize="small" />
                                                </Avatar>
                                                <Stack sx={{ flex: 1, minWidth: 0, gap: 0.25 }}>
                                                    <Typography variant="subtitle2" noWrap>
                                                        {item.title}
                                                    </Typography>
                                                    <Typography variant="caption" color="text.secondary" noWrap>
                                                        {item.sourceName} ·{' '}
                                                        {t`${item.readChapterCount} read / ${item.chapterCount} chapters`}
                                                        {dlBytes > 0
                                                            ? ` · ${t`Downloads`}: ${formatBytes(dlBytes)}`
                                                            : ''}
                                                    </Typography>
                                                </Stack>
                                                <Stack
                                                    sx={{
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                        gap: 1,
                                                        flexShrink: 0,
                                                        flexWrap: 'wrap',
                                                        justifyContent: 'flex-end',
                                                    }}
                                                >
                                                    {renderStatusChip(item)}
                                                    <Chip
                                                        size="small"
                                                        variant="outlined"
                                                        label={totalBytes > 0 ? formatBytes(totalBytes) : t`DB only`}
                                                        sx={{ fontVariantNumeric: 'tabular-nums' }}
                                                    />
                                                    <CustomTooltip title={t`Delete all data`}>
                                                        <span>
                                                            <IconButton
                                                                size="small"
                                                                color="error"
                                                                disabled={busyAction !== null}
                                                                aria-label={t`Delete all data`}
                                                                onClick={() =>
                                                                    runPurge({
                                                                        mangaIds: [item.mangaId],
                                                                        title: t`Delete all data`,
                                                                        message: t`Permanently delete all records, progress, cover, page cache, OCR/AI cache, and downloads for "${item.title}"?`,
                                                                    })
                                                                }
                                                            >
                                                                <DeleteForeverIcon fontSize="small" />
                                                            </IconButton>
                                                        </span>
                                                    </CustomTooltip>
                                                </Stack>
                                            </Stack>
                                        </Card>
                                    );
                                })}

                                {hasMore && (
                                    <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1 }}>
                                        <Button
                                            variant="outlined"
                                            size="small"
                                            disabled={loadingMore}
                                            startIcon={loadingMore ? <CircularProgress size={14} /> : undefined}
                                            onClick={handleLoadMore}
                                        >
                                            {t`Load more (${visibleItems.length} / ${currentCategoryCount} series)`}
                                        </Button>
                                    </Box>
                                )}
                            </Stack>
                        );
                    })()}
                </Stack>
            </Box>
        </Box>
    );
};
