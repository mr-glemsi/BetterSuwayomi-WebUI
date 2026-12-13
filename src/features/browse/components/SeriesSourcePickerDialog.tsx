/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CloseIcon from '@mui/icons-material/Close';
import StopIcon from '@mui/icons-material/Stop';
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { SpinnerImage } from '@/base/components/SpinnerImage.tsx';
import { loadSources } from '@/features/browse/discover/Discovery.ts';
import {
    canonicalSeriesKey,
    fetchAlternativeTitles,
    isTitleMatch,
    type GroupableManga,
    type SeriesGroup,
} from '@/features/browse/discover/SeriesGrouping.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import { FetchSourceMangaType } from '@/lib/graphql/generated/graphql-base.types.ts';
import type { GetSourcesListQuery } from '@/lib/graphql/generated/graphql.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';

type Source = GetSourcesListQuery['sources']['nodes'][number];

export function SeriesSourcePickerDialog({
    open,
    onClose,
    group,
    allSources,
    sourceById,
}: {
    open: boolean;
    onClose: () => void;
    group: SeriesGroup<GroupableManga> | null;
    allSources: Source[];
    sourceById: Map<string, Source>;
}) {
    const { t } = useLingui();
    const navigate = useNavigate();
    const scanAbortRef = useRef<AbortController | null>(null);
    const [extraEntries, setExtraEntries] = useState<GroupableManga[]>([]);
    const [altTitles, setAltTitles] = useState<string[]>([]);
    const [scanning, setScanning] = useState(false);
    const [searchedOnce, setSearchedOnce] = useState(false);
    const [foundExtraCount, setFoundExtraCount] = useState(0);
    const [scanProgress, setScanProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });

    const groupResetKey = group ? `${group.key}:${group.primary.id}` : '';

    useEffect(() => {
        scanAbortRef.current?.abort();
        scanAbortRef.current = null;
        setExtraEntries([]);
        setAltTitles([]);
        setScanning(false);
        setSearchedOnce(false);
        setFoundExtraCount(0);
        setScanProgress({ done: 0, total: 0 });

        return () => {
            scanAbortRef.current?.abort();
            scanAbortRef.current = null;
        };
    }, [open, groupResetKey]);

    const combinedEntries = useMemo(() => {
        const merged: GroupableManga[] = [];
        const seen = new Set<string>();
        for (const entry of [...(group?.entries ?? []), ...extraEntries]) {
            const uid = `${entry.sourceId}:${entry.id}`;
            if (seen.has(uid)) {
                continue;
            }
            seen.add(uid);
            merged.push(entry);
        }
        return [...merged.filter((entry) => entry.inLibrary), ...merged.filter((entry) => !entry.inLibrary)];
    }, [group, extraEntries]);

    const existingSourceIds = useMemo(() => new Set(combinedEntries.map((entry) => entry.sourceId)), [combinedEntries]);
    const remainingSources = useMemo(
        () => allSources.filter((src) => !existingSourceIds.has(src.id)),
        [allSources, existingSourceIds],
    );

    const stopScan = () => {
        scanAbortRef.current?.abort();
        scanAbortRef.current = null;
        setScanning(false);
    };

    const startOtherExtensionsScan = async () => {
        if (!group || scanning) {
            return;
        }
        scanAbortRef.current?.abort();
        const controller = new AbortController();
        scanAbortRef.current = controller;
        setScanning(true);
        setSearchedOnce(true);
        setFoundExtraCount(0);

        const targetSources = allSources.filter((src) => !existingSourceIds.has(src.id));
        setScanProgress({ done: 0, total: targetSources.length });

        try {
            const discoveredAltTitles = await fetchAlternativeTitles(group.primary.title, controller.signal);
            if (controller.signal.aborted) {
                return;
            }
            setAltTitles(discoveredAltTitles);

            const referenceTitles = [
                ...new Set([group.primary.title, ...group.entries.map((entry) => entry.title), ...discoveredAltTitles]),
            ].filter(Boolean);

            const queryPool: string[] = [];
            const seenQueries = new Set<string>();
            for (const candidate of [group.primary.title, ...discoveredAltTitles]) {
                const qKey = canonicalSeriesKey(candidate);
                if (qKey && !seenQueries.has(qKey)) {
                    seenQueries.add(qKey);
                    queryPool.push(candidate);
                }
                if (queryPool.length >= 3) {
                    break;
                }
            }

            if (!targetSources.length || !queryPool.length) {
                return;
            }

            await loadSources(
                targetSources,
                controller.signal,
                async (source) => {
                    const tryQueryAt = async (queryIndex: number): Promise<void> => {
                        if (controller.signal.aborted || queryIndex >= queryPool.length) {
                            return;
                        }
                        try {
                            const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
                            const page = await requestManager.getDiscoveryPage(
                                {
                                    source: source.id,
                                    type: FetchSourceMangaType.Search,
                                    page: 1,
                                    query: queryPool[queryIndex],
                                },
                                signal,
                                false,
                            );
                            if (controller.signal.aborted) {
                                return;
                            }
                            const matches = page.mangas.filter((candidate) =>
                                isTitleMatch(candidate.title, referenceTitles),
                            );
                            if (matches.length) {
                                setExtraEntries((prev) => [...prev, ...matches]);
                                setFoundExtraCount((count) => count + matches.length);
                                return;
                            }
                        } catch {
                            // Try next alternative title or skip failing source
                        }
                        await tryQueryAt(queryIndex + 1);
                    };

                    try {
                        await tryQueryAt(0);
                    } finally {
                        if (!controller.signal.aborted) {
                            setScanProgress((prev) => ({ ...prev, done: prev.done + 1 }));
                        }
                    }
                },
                3,
            );
        } finally {
            if (scanAbortRef.current === controller) {
                scanAbortRef.current = null;
                setScanning(false);
            }
        }
    };

    const entryCount = combinedEntries.length;
    const progressPercent = scanProgress.total > 0 ? (100 * scanProgress.done) / scanProgress.total : 0;

    return (
        <Dialog open={open && !!group} onClose={onClose} maxWidth="sm" fullWidth>
            <DialogTitle sx={{ pb: 1.5 }}>
                <Stack sx={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, minWidth: 0, flex: 1 }}>
                        <Typography variant="h6" noWrap sx={{ fontWeight: 700 }}>
                            {group?.primary.title}
                        </Typography>
                        <Chip
                            size="small"
                            color="primary"
                            label={t`${entryCount} sources`}
                            sx={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}
                        />
                    </Stack>
                    <IconButton size="small" aria-label={t`Close`} onClick={onClose} sx={{ flexShrink: 0 }}>
                        <CloseIcon fontSize="small" />
                    </IconButton>
                </Stack>
            </DialogTitle>

            <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Stack sx={{ gap: 1 }}>
                    {combinedEntries.map((entry) => {
                        const src = sourceById.get(entry.sourceId);
                        const sourceLabel = src?.displayName ?? entry.sourceId;
                        return (
                            <Card key={`${entry.sourceId}:${entry.id}`} variant="outlined">
                                <CardActionArea
                                    component={Link}
                                    to={AppRoutes.manga.path(entry.id)}
                                    onClick={onClose}
                                    sx={{ p: 1 }}
                                >
                                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1.5 }}>
                                        <Box
                                            sx={{
                                                width: 48,
                                                height: 68,
                                                flexShrink: 0,
                                                borderRadius: '6px',
                                                overflow: 'hidden',
                                                bgcolor: 'action.hover',
                                            }}
                                        >
                                            <SpinnerImage
                                                alt={entry.title}
                                                src={Mangas.getThumbnailUrl(entry)}
                                                imgSx={{
                                                    width: '100%',
                                                    height: '100%',
                                                    objectFit: 'cover',
                                                }}
                                                spinnerSx={{
                                                    width: '100%',
                                                    height: '100%',
                                                    display: 'grid',
                                                    placeItems: 'center',
                                                }}
                                            />
                                        </Box>
                                        <Stack sx={{ flex: 1, minWidth: 0, gap: 0.75 }}>
                                            <Typography
                                                variant="subtitle2"
                                                sx={{
                                                    fontWeight: 600,
                                                    display: '-webkit-box',
                                                    WebkitLineClamp: 2,
                                                    WebkitBoxOrient: 'vertical',
                                                    overflow: 'hidden',
                                                    overflowWrap: 'anywhere',
                                                }}
                                            >
                                                {entry.title}
                                            </Typography>
                                            <Stack
                                                sx={{
                                                    flexDirection: 'row',
                                                    flexWrap: 'wrap',
                                                    alignItems: 'center',
                                                    gap: 0.75,
                                                }}
                                            >
                                                <Typography
                                                    variant="caption"
                                                    color="text.secondary"
                                                    noWrap
                                                    sx={{ minWidth: 0 }}
                                                >
                                                    {sourceLabel}
                                                </Typography>
                                                {src?.lang && (
                                                    <Chip
                                                        size="small"
                                                        variant="outlined"
                                                        label={src.lang.toUpperCase()}
                                                    />
                                                )}
                                                {entry.inLibrary && (
                                                    <Chip size="small" color="primary" label={t`In Library`} />
                                                )}
                                            </Stack>
                                        </Stack>
                                    </Stack>
                                </CardActionArea>
                            </Card>
                        );
                    })}
                </Stack>

                <Divider />

                <Stack sx={{ gap: 1.25 }}>
                    <Stack
                        sx={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 1,
                        }}
                    >
                        <Typography variant="caption" color="text.secondary" sx={{ flex: '1 1 12rem' }}>
                            {t`Check remaining enabled sources using primary and AniList alternative titles.`}
                        </Typography>
                        <Button
                            size="small"
                            variant={scanning ? 'outlined' : 'contained'}
                            color={scanning ? 'warning' : 'primary'}
                            startIcon={scanning ? <StopIcon /> : <TravelExploreIcon />}
                            disabled={!scanning && !remainingSources.length}
                            onClick={scanning ? stopScan : () => void startOtherExtensionsScan()}
                            sx={{ flexShrink: 0 }}
                        >
                            {scanning ? t`Stop` : t`Search other extensions`}
                        </Button>
                    </Stack>

                    {scanning && (
                        <Stack sx={{ gap: 0.5 }}>
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                                {t`Scanning ${scanProgress.done} / ${scanProgress.total} sources...`}
                            </Typography>
                            <LinearProgress
                                variant={scanProgress.total ? 'determinate' : 'indeterminate'}
                                value={progressPercent}
                            />
                        </Stack>
                    )}

                    {searchedOnce && !scanning && (
                        <Typography variant="caption" color="text.secondary">
                            {foundExtraCount > 0
                                ? t`Scan finished · ${foundExtraCount} additional entries found`
                                : t`No additional sources found`}
                        </Typography>
                    )}

                    {!!altTitles.length && (
                        <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 0.75 }}>
                            <Typography variant="caption" color="text.secondary">
                                {t`Alternative titles:`}
                            </Typography>
                            {altTitles.map((alt) => (
                                <Chip
                                    key={alt}
                                    size="small"
                                    variant="outlined"
                                    clickable
                                    label={alt}
                                    sx={{ maxWidth: '100%' }}
                                    onClick={() => {
                                        onClose();
                                        navigate(AppRoutes.sources.children.searchAll.path(alt));
                                    }}
                                />
                            ))}
                        </Stack>
                    )}
                </Stack>
            </DialogContent>

            <DialogActions>
                <Button onClick={onClose}>{t`Close`}</Button>
            </DialogActions>
        </Dialog>
    );
}
