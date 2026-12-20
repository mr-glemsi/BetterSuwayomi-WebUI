/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import LibraryAddIcon from '@mui/icons-material/LibraryAdd';
import SearchIcon from '@mui/icons-material/Search';
import pLimit from 'p-limit';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { FetchSourceMangaType } from '@/lib/graphql/generated/graphql-base.types.ts';
import { Sources } from '@/features/source/services/Sources.ts';
import type { TrackerListEntryItem, TrackerListMeta } from '@/features/tracker/lists/TrackerLists.types.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';

const QUICK_IMPORT_SOURCES_STORAGE_KEY = 'betterSuwayomi.trackerQuickImport.sources.v1';
const DEFAULT_MAX_AUTO_SOURCES = 6;
const SEARCH_CONCURRENCY = 3;

interface QuickImportCandidate {
    mangaId: number;
    title: string;
    thumbnailUrl: string;
    inLibrary: boolean;
    sourceId: string;
    sourceName: string;
    sourceLang: string;
    score: number;
}

interface TrackerListQuickImportDialogProps {
    open: boolean;
    entry: TrackerListEntryItem | null;
    tracker: TrackerListMeta;
    onClose: () => void;
    onImported: (entry: TrackerListEntryItem, localMangaId: number) => void;
}

const normalizeForScore = (raw: string): string =>
    raw
        .toLowerCase()
        .replaceAll(/['’`]/g, '')
        .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();

const computeTitleSimilarity = (query: string, candidateTitle: string): number => {
    const q = normalizeForScore(query);
    const c = normalizeForScore(candidateTitle);
    if (!q || !c) {
        return 0;
    }
    if (q === c) {
        return 100;
    }
    if (c.startsWith(q) || q.startsWith(c)) {
        return 85;
    }
    if (c.includes(q) || q.includes(c)) {
        return 70;
    }
    const qTokens = new Set(q.split(' ').filter((tok) => tok.length > 1));
    const cTokens = new Set(c.split(' ').filter((tok) => tok.length > 1));
    if (qTokens.size === 0 || cTokens.size === 0) {
        return 0;
    }
    let overlap = 0;
    qTokens.forEach((tok) => {
        if (cTokens.has(tok)) {
            overlap += 1;
        }
    });
    return Math.round((overlap / Math.max(qTokens.size, cTokens.size)) * 65);
};

const readStoredSourceIds = (): string[] | null => {
    try {
        const raw = localStorage.getItem(QUICK_IMPORT_SOURCES_STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return parsed.filter((id): id is string => typeof id === 'string');
        }
    } catch {
        // ignore storage read errors
    }
    return null;
};

const saveStoredSourceIds = (ids: string[]) => {
    try {
        localStorage.setItem(QUICK_IMPORT_SOURCES_STORAGE_KEY, JSON.stringify(ids));
    } catch {
        // ignore storage write errors
    }
};

export const TrackerListQuickImportDialog = ({
    open,
    entry,
    tracker,
    onClose,
    onImported,
}: TrackerListQuickImportDialogProps) => {
    const { t } = useLingui();
    const sourcesQuery = requestManager.useGetSourceList({ skip: !open });

    const searchableSources = useMemo(() => {
        const list = sourcesQuery.data?.sources.nodes ?? [];
        return list
            .filter((src) => src.id !== Sources.LOCAL_SOURCE_ID)
            .slice()
            .sort((a, b) => a.displayName.localeCompare(b.displayName));
    }, [sourcesQuery.data]);

    const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [searching, setSearching] = useState(false);
    const [candidates, setCandidates] = useState<QuickImportCandidate[]>([]);
    const [importingMangaId, setImportingMangaId] = useState<number | null>(null);
    const abortRef = useRef<AbortController | null>(null);

    useEffect(() => {
        if (!open || searchableSources.length === 0) {
            return;
        }
        const availableIds = new Set(searchableSources.map((s) => s.id));
        const stored = readStoredSourceIds()?.filter((id) => availableIds.has(id));
        if (stored && stored.length > 0) {
            setSelectedSourceIds(stored);
            return;
        }
        const preferred = searchableSources
            .filter((s) => s.lang === 'en' || s.lang === 'tr' || s.lang === 'all')
            .slice(0, DEFAULT_MAX_AUTO_SOURCES);
        const fallback = preferred.length > 0 ? preferred : searchableSources.slice(0, DEFAULT_MAX_AUTO_SOURCES);
        setSelectedSourceIds(fallback.map((s) => s.id));
    }, [open, searchableSources]);

    useEffect(() => {
        if (open && entry) {
            setSearchTerm(entry.title);
            setCandidates([]);
        }
        if (!open) {
            abortRef.current?.abort();
            abortRef.current = null;
            setSearching(false);
            setImportingMangaId(null);
        }
    }, [open, entry]);

    const runSearch = useCallback(
        async (queryText: string, sourceIds: string[]) => {
            const trimmed = queryText.trim();
            if (!trimmed || sourceIds.length === 0) {
                setCandidates([]);
                return;
            }

            abortRef.current?.abort();
            const controller = new AbortController();
            abortRef.current = controller;

            setSearching(true);
            setCandidates([]);

            const sourceMap = new Map(searchableSources.map((s) => [s.id, s]));
            const limiter = pLimit(SEARCH_CONCURRENCY);
            const found: QuickImportCandidate[] = [];

            await Promise.allSettled(
                sourceIds.map((sourceId) =>
                    limiter(async () => {
                        if (controller.signal.aborted) {
                            return;
                        }
                        const src = sourceMap.get(sourceId);
                        if (!src) {
                            return;
                        }
                        try {
                            const page = await requestManager.getDiscoveryPage(
                                {
                                    source: sourceId,
                                    type: FetchSourceMangaType.Search,
                                    page: 1,
                                    query: trimmed,
                                },
                                controller.signal,
                            );
                            if (controller.signal.aborted) {
                                return;
                            }
                            const topMangas = page.mangas.slice(0, 4);
                            for (const manga of topMangas) {
                                found.push({
                                    mangaId: manga.id,
                                    title: manga.title,
                                    thumbnailUrl: manga.thumbnailUrl ?? '',
                                    inLibrary: manga.inLibrary,
                                    sourceId: src.id,
                                    sourceName: src.displayName,
                                    sourceLang: src.lang,
                                    score: computeTitleSimilarity(trimmed, manga.title),
                                });
                            }
                        } catch {
                            // Ignore per-source search error so other sources still surface matches.
                        }
                    }),
                ),
            );

            if (!controller.signal.aborted) {
                found.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
                setCandidates(found);
                setSearching(false);
            }
        },
        [searchableSources],
    );

    useEffect(() => {
        if (!open || !entry || selectedSourceIds.length === 0) {
            return;
        }
        void runSearch(entry.title, selectedSourceIds);
    }, [open, entry, selectedSourceIds, runSearch]);

    const handleToggleSource = (sourceId: string) => {
        setSelectedSourceIds((prev) => {
            const exists = prev.includes(sourceId);
            const next = exists ? prev.filter((id) => id !== sourceId) : [...prev, sourceId];
            saveStoredSourceIds(next);
            return next;
        });
    };

    const handleImportAndBind = async (candidate: QuickImportCandidate) => {
        if (!entry) {
            return;
        }
        setImportingMangaId(candidate.mangaId);
        try {
            if (!candidate.inLibrary) {
                await requestManager.updateManga(candidate.mangaId, {
                    updateManga: { inLibrary: true },
                }).response;
            }
            await requestManager.bindTracker(candidate.mangaId, tracker.id, entry.remoteId, entry.private).response;
            Notifications.success(t`Added "${candidate.title}" to library and bound ${tracker.name}`);
            onImported(entry, candidate.mangaId);
            onClose();
        } catch (e) {
            Notifications.error(t`Failed to add and bind entry`, getErrorMessage(e));
        } finally {
            setImportingMangaId(null);
        }
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
            <DialogTitle>{t`Quick add to library`}</DialogTitle>
            <DialogContent dividers>
                <Stack spacing={2}>
                    {entry && (
                        <Typography variant="body2" color="text.secondary">
                            {t`Search installed sources for "${entry.title}", add to your library, and automatically bind ${tracker.name}.`}
                        </Typography>
                    )}

                    <Stack direction="row" spacing={1}>
                        <TextField
                            fullWidth
                            size="small"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    void runSearch(searchTerm, selectedSourceIds);
                                }
                            }}
                            placeholder={t`Search title…`}
                            slotProps={{
                                input: {
                                    startAdornment: (
                                        <InputAdornment position="start">
                                            <SearchIcon fontSize="small" />
                                        </InputAdornment>
                                    ),
                                },
                            }}
                        />
                        <Button
                            variant="contained"
                            disabled={searching || selectedSourceIds.length === 0 || !searchTerm.trim()}
                            onClick={() => void runSearch(searchTerm, selectedSourceIds)}
                        >
                            {t`Search`}
                        </Button>
                    </Stack>

                    <Box>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                            {t`Sources to search (${selectedSourceIds.length} selected)`}
                        </Typography>
                        <Stack
                            direction="row"
                            spacing={0.75}
                            sx={{ flexWrap: 'wrap', gap: 0.75, maxHeight: 110, overflowY: 'auto' }}
                        >
                            {searchableSources.map((src) => {
                                const isSelected = selectedSourceIds.includes(src.id);
                                return (
                                    <Chip
                                        key={src.id}
                                        size="small"
                                        label={`${src.displayName} (${src.lang.toUpperCase()})`}
                                        color={isSelected ? 'primary' : 'default'}
                                        variant={isSelected ? 'filled' : 'outlined'}
                                        onClick={() => handleToggleSource(src.id)}
                                    />
                                );
                            })}
                        </Stack>
                    </Box>

                    {searching && (
                        <Stack
                            direction="row"
                            spacing={1.5}
                            sx={{ alignItems: 'center', justifyContent: 'center', py: 3 }}
                        >
                            <CircularProgress size={20} />
                            <Typography variant="body2" color="text.secondary">
                                {t`Searching selected sources…`}
                            </Typography>
                        </Stack>
                    )}

                    {!searching && candidates.length === 0 && (
                        <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>
                            {searchableSources.length === 0
                                ? t`No installed sources available.`
                                : t`No matches found. Try editing the search title or selecting more sources.`}
                        </Typography>
                    )}

                    {!searching && candidates.length > 0 && (
                        <Stack spacing={1} sx={{ maxHeight: 380, overflowY: 'auto' }}>
                            {candidates.map((candidate) => (
                                <Card
                                    key={`${candidate.sourceId}-${candidate.mangaId}`}
                                    variant="outlined"
                                    sx={{ p: 1, display: 'flex', alignItems: 'center', gap: 1.5, borderRadius: 2 }}
                                >
                                    <Box
                                        component="img"
                                        src={requestManager.getValidImgUrlFor(candidate.thumbnailUrl)}
                                        alt={candidate.title}
                                        loading="lazy"
                                        sx={{
                                            width: 40,
                                            height: 58,
                                            borderRadius: 1,
                                            objectFit: 'cover',
                                            flexShrink: 0,
                                            bgcolor: 'action.hover',
                                        }}
                                    />
                                    <Box sx={{ flex: 1, minWidth: 0 }}>
                                        <Typography variant="subtitle2" noWrap>
                                            {candidate.title}
                                        </Typography>
                                        <Stack direction="row" spacing={0.75} sx={{ mt: 0.25, flexWrap: 'wrap' }}>
                                            <Chip size="small" variant="outlined" label={candidate.sourceName} />
                                            {candidate.inLibrary && (
                                                <Chip size="small" color="success" label={t`In Library`} />
                                            )}
                                        </Stack>
                                    </Box>
                                    <Button
                                        size="small"
                                        variant="contained"
                                        startIcon={
                                            importingMangaId === candidate.mangaId ? (
                                                <CircularProgress size={14} color="inherit" />
                                            ) : (
                                                <LibraryAddIcon />
                                            )
                                        }
                                        disabled={importingMangaId !== null}
                                        onClick={() => void handleImportAndBind(candidate)}
                                        sx={{ flexShrink: 0 }}
                                    >
                                        {candidate.inLibrary ? t`Bind tracker` : t`Add & bind`}
                                    </Button>
                                </Card>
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
};
