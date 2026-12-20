/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import DeleteIcon from '@mui/icons-material/Delete';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import RefreshIcon from '@mui/icons-material/Refresh';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { useAppTitle } from '@/features/navigation-bar/hooks/useAppTitle.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { EmptyView } from '@/base/components/feedback/EmptyView.tsx';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { MigrationManager } from '@/features/migration/MigrationManager.ts';
import type { LibraryHealthMangaType } from '@/lib/graphql/generated/graphql-base.types.ts';

type HealthTab = 'broken' | 'stale' | 'duplicates';

const STALE_DAY_OPTIONS = [90, 180, 365] as const;

const formatUploadDate = (rawMs: string): string => {
    const ms = Number(rawMs);
    if (!Number.isFinite(ms) || ms <= 0) {
        return '—';
    }
    return new Date(ms).toLocaleDateString();
};

const toMigratableManga = (item: LibraryHealthMangaType) => ({
    id: item.id,
    title: item.title,
    artist: null,
    author: null,
    thumbnailUrl: item.thumbnailUrl,
    sourceId: item.sourceId,
    source: item.sourceName ? { name: item.sourceName, displayName: item.sourceName } : null,
    highestNumberedChapter: item.chapterCount > 0 ? { id: 0, chapterNumber: item.chapterCount } : null,
});

export const LibraryHealth = () => {
    const { t } = useLingui();
    const navigate = useNavigate();

    useAppTitle(t`Library health & audit`);

    const [staleDays, setStaleDays] = useState<number>(180);
    const [tab, setTab] = useState<HealthTab>('broken');
    const [removingId, setRemovingId] = useState<number | null>(null);

    const { data, loading, error, refetch } = requestManager.useGetLibraryHealth(staleDays, {
        fetchPolicy: 'network-only',
    });

    const handleStartSmartMigrate = (items: LibraryHealthMangaType[]) => {
        if (items.length === 0) {
            return;
        }
        const sourceIds = Array.from(new Set(items.map((item) => item.sourceId)));
        MigrationManager.reset();
        MigrationManager.selectSources(sourceIds);
        MigrationManager.selectMangas(
            items.map(toMigratableManga),
            AppRoutes.settings.children.library.children.health.path,
            AppRoutes.settings.children.library.children.health.path,
        );
        navigate(AppRoutes.migrate.path);
    };

    const handleRemoveFromLibrary = async (item: LibraryHealthMangaType) => {
        try {
            await Confirmation.show({
                title: t`Remove from library?`,
                message: t`Remove "${item.title}" (${item.sourceName ?? item.sourceId}) from your library?`,
                actions: {
                    confirm: {
                        title: t`Remove`,
                    },
                },
            });
        } catch {
            return;
        }

        setRemovingId(item.id);
        try {
            await requestManager.updateManga(item.id, { updateManga: { inLibrary: false } }).response;
            Notifications.success(t`Removed "${item.title}" from library`);
            await refetch();
        } catch (e) {
            Notifications.error(t`Failed to remove entry from library`, getErrorMessage(e));
        } finally {
            setRemovingId(null);
        }
    };

    if (loading && !data) {
        return <LoadingPlaceholder />;
    }

    if (error && !data) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load library health report`}
                messageExtra={getErrorMessage(error)}
                retry={() => void refetch()}
            />
        );
    }

    const report = data!.libraryHealth;
    const brokenCount = report.brokenSourceMangas.length;
    const staleCount = report.staleMangas.length;
    const duplicateCount = report.duplicateGroups.length;

    const renderMangaRow = (item: LibraryHealthMangaType, showRemoveAction: boolean) => {
        const sourceLabel = item.sourceName ? `${item.sourceName}` : t`Unknown source (${item.sourceId})`;
        const isNoChapters = item.reason === 'NO_CHAPTERS';
        const isStale = item.reason === 'STALE_UPDATES';

        return (
            <Card
                key={item.id}
                variant="outlined"
                sx={{
                    p: 1.25,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    borderRadius: 2,
                }}
            >
                <Box
                    component="img"
                    src={requestManager.getValidImgUrlFor(item.thumbnailUrl)}
                    alt={item.title}
                    loading="lazy"
                    sx={{
                        width: 44,
                        height: 64,
                        borderRadius: 1,
                        objectFit: 'cover',
                        flexShrink: 0,
                        bgcolor: 'action.hover',
                    }}
                />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="subtitle2" noWrap>
                        {item.title}
                    </Typography>
                    <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', alignItems: 'center', mt: 0.5 }}>
                        <Chip size="small" label={sourceLabel} variant="outlined" />
                        <Chip size="small" label={t`${item.chapterCount} ch`} />
                        {item.unreadCount > 0 && (
                            <Chip
                                size="small"
                                color="primary"
                                variant="outlined"
                                label={t`${item.unreadCount} unread`}
                            />
                        )}
                        {item.trackCount > 0 && (
                            <Chip size="small" color="success" variant="outlined" label={t`Tracked`} />
                        )}
                        {isNoChapters && <Chip size="small" color="warning" label={t`No chapters`} />}
                        {isStale && (
                            <Typography variant="caption" color="text.secondary">
                                {t`Last upload: ${formatUploadDate(item.latestUploadDate)}`}
                            </Typography>
                        )}
                    </Stack>
                </Box>
                <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
                    <CustomTooltip title={t`Smart migrate`}>
                        <IconButton
                            size="small"
                            color="primary"
                            onClick={() => handleStartSmartMigrate([item])}
                            aria-label={t`Smart migrate`}
                        >
                            <SwapHorizIcon fontSize="small" />
                        </IconButton>
                    </CustomTooltip>
                    <CustomTooltip title={t`Open in Library`}>
                        <IconButton
                            size="small"
                            component={RouterLink}
                            to={AppRoutes.manga.path(item.id)}
                            aria-label={t`Open in Library`}
                        >
                            <OpenInNewIcon fontSize="small" />
                        </IconButton>
                    </CustomTooltip>
                    {showRemoveAction && (
                        <CustomTooltip title={t`Remove from library`}>
                            <IconButton
                                size="small"
                                color="error"
                                disabled={removingId === item.id}
                                onClick={() => void handleRemoveFromLibrary(item)}
                                aria-label={t`Remove from library`}
                            >
                                <DeleteIcon fontSize="small" />
                            </IconButton>
                        </CustomTooltip>
                    )}
                </Stack>
            </Card>
        );
    };

    return (
        <Box sx={{ p: { xs: 1.5, md: 2.5 }, maxWidth: 1100, mx: 'auto' }}>
            <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                sx={{ alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between', mb: 2 }}
            >
                <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
                    <Chip label={t`Library: ${report.totalLibraryCount}`} />
                    <Chip
                        color={brokenCount > 0 ? 'error' : 'default'}
                        variant={brokenCount > 0 ? 'filled' : 'outlined'}
                        label={t`Missing sources: ${brokenCount}`}
                    />
                    <Chip
                        color={staleCount > 0 ? 'warning' : 'default'}
                        variant={staleCount > 0 ? 'filled' : 'outlined'}
                        label={t`Stale / empty: ${staleCount}`}
                    />
                    <Chip
                        color={duplicateCount > 0 ? 'info' : 'default'}
                        variant={duplicateCount > 0 ? 'filled' : 'outlined'}
                        label={t`Duplicates: ${duplicateCount}`}
                    />
                </Stack>

                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Select
                        size="small"
                        value={staleDays}
                        onChange={(e) => setStaleDays(Number(e.target.value))}
                        aria-label={t`Stale threshold`}
                    >
                        {STALE_DAY_OPTIONS.map((days) => (
                            <MenuItem key={days} value={days}>
                                {t`Stale after ${days}d`}
                            </MenuItem>
                        ))}
                    </Select>
                    <Button
                        size="small"
                        variant="outlined"
                        startIcon={<RefreshIcon />}
                        disabled={loading}
                        onClick={() => void refetch()}
                    >
                        {t`Refresh`}
                    </Button>
                </Stack>
            </Stack>

            {report.completedStillUpdatingCount > 0 && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    {t`${report.completedStillUpdatingCount} completed entries are still included in global updates. You can skip completed entries under Library Settings → Global update to save bandwidth and time.`}
                </Alert>
            )}

            <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                <Tabs value={tab} onChange={(_, next: HealthTab) => setTab(next)} variant="scrollable">
                    <Tab value="broken" label={t`Missing sources (${brokenCount})`} />
                    <Tab value="stale" label={t`Stale / empty (${staleCount})`} />
                    <Tab value="duplicates" label={t`Duplicates (${duplicateCount})`} />
                </Tabs>
            </Box>

            {tab === 'broken' && (
                <Stack spacing={1.5}>
                    {brokenCount > 0 && (
                        <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
                            <Button
                                variant="contained"
                                size="small"
                                startIcon={<SwapHorizIcon />}
                                onClick={() => handleStartSmartMigrate(report.brokenSourceMangas)}
                            >
                                {t`Smart migrate all (${brokenCount})`}
                            </Button>
                        </Stack>
                    )}
                    {brokenCount === 0 ? (
                        <EmptyView message={t`No missing or uninstalled sources found in your library.`} />
                    ) : (
                        report.brokenSourceMangas.map((item) => renderMangaRow(item, true))
                    )}
                </Stack>
            )}

            {tab === 'stale' && (
                <Stack spacing={1.5}>
                    {staleCount > 0 && (
                        <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
                            <Button
                                variant="contained"
                                size="small"
                                startIcon={<SwapHorizIcon />}
                                onClick={() => handleStartSmartMigrate(report.staleMangas)}
                            >
                                {t`Smart migrate all (${staleCount})`}
                            </Button>
                        </Stack>
                    )}
                    {staleCount === 0 ? (
                        <EmptyView message={t`No stale or empty entries detected.`} />
                    ) : (
                        report.staleMangas.map((item) => renderMangaRow(item, false))
                    )}
                </Stack>
            )}

            {tab === 'duplicates' && (
                <Stack spacing={2}>
                    {duplicateCount === 0 ? (
                        <EmptyView message={t`No duplicate titles detected in your library.`} />
                    ) : (
                        report.duplicateGroups.map((group) => (
                            <Card key={group.normalizedTitle} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                                <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
                                    {group.displayTitle} ({group.mangas.length})
                                </Typography>
                                <Stack spacing={1}>{group.mangas.map((item) => renderMangaRow(item, true))}</Stack>
                            </Card>
                        ))
                    )}
                </Stack>
            )}
        </Box>
    );
};
