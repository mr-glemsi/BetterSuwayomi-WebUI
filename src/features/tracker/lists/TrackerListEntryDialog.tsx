/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputLabel from '@mui/material/InputLabel';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import AutoStoriesOutlinedIcon from '@mui/icons-material/AutoStoriesOutlined';
import DeleteIcon from '@mui/icons-material/Delete';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import SearchIcon from '@mui/icons-material/Search';
import { Link as RouterLink } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import type { TrackerListEntryItem, TrackerListMeta } from '@/features/tracker/lists/TrackerLists.types.ts';
import { formatMediaTypeLabel, formatPublishingStatusLabel } from '@/features/tracker/lists/TrackerListFilterPanel.tsx';

interface TrackerListEntryDialogProps {
    open: boolean;
    entry: TrackerListEntryItem | null;
    tracker: TrackerListMeta | null;
    initialConfirmDelete?: boolean;
    onClose: () => void;
    onSave: (patch: {
        status: number;
        lastChapterRead: number;
        scoreString: string | null;
        private?: boolean;
    }) => Promise<void>;
    onDelete: () => Promise<void>;
}

function resolveInitialScoreString(entry: TrackerListEntryItem, tracker: TrackerListMeta): string {
    if (tracker.scores.includes(entry.displayScore)) {
        return entry.displayScore;
    }
    if (entry.score <= 0 && tracker.scores.length > 0) {
        return tracker.scores[0];
    }
    return '';
}

export function TrackerListEntryDialog({
    open,
    entry,
    tracker,
    initialConfirmDelete = false,
    onClose,
    onSave,
    onDelete,
}: TrackerListEntryDialogProps) {
    const { t } = useLingui();
    const [status, setStatus] = useState<number>(0);
    const [scoreString, setScoreString] = useState<string>('');
    const [initialScoreString, setInitialScoreString] = useState<string>('');
    const [chapterRead, setChapterRead] = useState<string>('0');
    const [isPrivate, setIsPrivate] = useState<boolean>(false);
    const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
    const [saving, setSaving] = useState<boolean>(false);
    const [deleting, setDeleting] = useState<boolean>(false);

    useEffect(() => {
        if (!entry || !tracker || !open) {
            return;
        }
        setStatus(entry.status);
        const initScore = resolveInitialScoreString(entry, tracker);
        setScoreString(initScore);
        setInitialScoreString(initScore);
        setChapterRead(entry.lastChapterRead.toString());
        setIsPrivate(entry.private);
        setConfirmDelete(initialConfirmDelete);
        setSaving(false);
        setDeleting(false);
    }, [entry, tracker, open, initialConfirmDelete]);

    if (!entry || !tracker) {
        return null;
    }

    const handleSave = async () => {
        const parsedChapter = Number.parseFloat(chapterRead);
        const safeChapter =
            Number.isFinite(parsedChapter) && parsedChapter >= 0 ? parsedChapter : entry.lastChapterRead;
        const scoreChanged = scoreString !== '' && scoreString !== initialScoreString;

        setSaving(true);
        try {
            await onSave({
                status,
                lastChapterRead: safeChapter,
                scoreString: scoreChanged ? scoreString : null,
                private: tracker.supportsPrivateTracking ? isPrivate : undefined,
            });
            onClose();
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        setDeleting(true);
        try {
            await onDelete();
            onClose();
        } finally {
            setDeleting(false);
        }
    };

    const incrementChapter = () => {
        const curr = Number.parseFloat(chapterRead);
        const next = Number.isFinite(curr) ? Math.floor(curr) + 1 : 1;
        setChapterRead(entry.totalChapters > 0 ? Math.min(entry.totalChapters, next).toString() : next.toString());
    };

    return (
        <Dialog open={open} onClose={saving || deleting ? undefined : onClose} maxWidth="sm" fullWidth>
            <DialogTitle sx={{ pb: 1 }}>
                <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
                    <Box
                        sx={{
                            width: 64,
                            height: 96,
                            borderRadius: 1,
                            overflow: 'hidden',
                            bgcolor: 'action.hover',
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        {entry.coverUrl ? (
                            <Box
                                component="img"
                                src={entry.coverUrl}
                                alt={entry.title}
                                sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                        ) : (
                            <AutoStoriesOutlinedIcon color="disabled" />
                        )}
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="h6" sx={{ fontSize: 17, fontWeight: 700, lineHeight: 1.25 }}>
                            {entry.title}
                        </Typography>
                        <Stack direction="row" spacing={0.75} sx={{ mt: 0.75, flexWrap: 'wrap', rowGap: 0.5 }}>
                            {entry.format && (
                                <Chip label={formatMediaTypeLabel(entry.format, t)} size="small" variant="outlined" />
                            )}
                            {entry.publishingStatus && (
                                <Chip
                                    label={formatPublishingStatusLabel(entry.publishingStatus, t)}
                                    size="small"
                                    variant="outlined"
                                />
                            )}
                            {entry.communityScore !== null && entry.communityScore > 0 && (
                                <Chip label={`★ ${entry.communityScore.toFixed(2)}`} size="small" color="default" />
                            )}
                        </Stack>
                        {entry.trackingUrl && (
                            <Link
                                href={entry.trackingUrl}
                                target="_blank"
                                rel="noreferrer"
                                underline="hover"
                                sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mt: 0.75, fontSize: 12 }}
                            >
                                {t`Open on ${tracker.name}`}
                                <OpenInNewIcon sx={{ fontSize: 13 }} />
                            </Link>
                        )}
                    </Box>
                </Stack>
            </DialogTitle>

            <DialogContent dividers>
                <Stack spacing={2}>
                    <FormControl fullWidth size="small">
                        <InputLabel>{t`Status`}</InputLabel>
                        <Select value={status} label={t`Status`} onChange={(e) => setStatus(Number(e.target.value))}>
                            {tracker.statuses.map((st) => (
                                <MenuItem key={st.value} value={st.value}>
                                    {st.name}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>

                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                        <FormControl fullWidth size="small">
                            <InputLabel>{t`My Score`}</InputLabel>
                            <Select
                                value={scoreString}
                                label={t`My Score`}
                                onChange={(e) => setScoreString(e.target.value)}
                            >
                                {tracker.scores.map((s) => (
                                    <MenuItem key={s} value={s}>
                                        {s}
                                    </MenuItem>
                                ))}
                            </Select>
                        </FormControl>

                        <Stack direction="row" spacing={1} sx={{ width: '100%', alignItems: 'center' }}>
                            <TextField
                                size="small"
                                type="number"
                                fullWidth
                                label={
                                    entry.totalChapters > 0
                                        ? t`Chapters read (/ ${entry.totalChapters})`
                                        : t`Chapters read`
                                }
                                value={chapterRead}
                                onChange={(e) => setChapterRead(e.target.value)}
                                slotProps={{
                                    htmlInput: {
                                        min: 0,
                                        max: entry.totalChapters > 0 ? entry.totalChapters : undefined,
                                        step: 'any',
                                    },
                                }}
                            />
                            <Button
                                variant="outlined"
                                size="small"
                                onClick={incrementChapter}
                                startIcon={<AddIcon />}
                                sx={{ height: 40, flexShrink: 0 }}
                            >
                                1
                            </Button>
                        </Stack>
                    </Stack>

                    {tracker.supportsPrivateTracking && (
                        <FormControlLabel
                            control={<Checkbox checked={isPrivate} onChange={(_, checked) => setIsPrivate(checked)} />}
                            label={t`Private entry`}
                        />
                    )}

                    {entry.genres.length > 0 && (
                        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                            {entry.genres.slice(0, 12).map((genre) => (
                                <Chip key={genre} label={genre} size="small" variant="outlined" />
                            ))}
                        </Stack>
                    )}

                    <Stack direction="row" spacing={1} sx={{ pt: 0.5, flexWrap: 'wrap', rowGap: 1 }}>
                        {entry.inLibrary && entry.localMangaId ? (
                            <Button
                                size="small"
                                variant="outlined"
                                component={RouterLink}
                                to={AppRoutes.manga.path(entry.localMangaId)}
                                startIcon={<OpenInNewIcon />}
                                onClick={onClose}
                            >
                                {t`Open in Library`}
                            </Button>
                        ) : (
                            <Button
                                size="small"
                                variant="outlined"
                                component={RouterLink}
                                to={AppRoutes.sources.children.searchAll.path(entry.title)}
                                startIcon={<SearchIcon />}
                                onClick={onClose}
                            >
                                {t`Search in Sources`}
                            </Button>
                        )}
                    </Stack>

                    {confirmDelete && tracker.supportsTrackDeletion && (
                        <Box
                            sx={{
                                p: 1.5,
                                borderRadius: 1.5,
                                border: 1,
                                borderColor: 'error.main',
                                bgcolor: 'rgba(211, 47, 47, 0.08)',
                            }}
                        >
                            <Typography variant="body2" sx={{ mb: 1, fontWeight: 600 }}>
                                {t`Remove "${entry.title}" from your ${tracker.name} account?`}
                            </Typography>
                            <Stack direction="row" spacing={1}>
                                <Button
                                    size="small"
                                    variant="contained"
                                    color="error"
                                    disabled={deleting}
                                    onClick={handleDelete}
                                >
                                    {deleting ? t`Removing…` : t`Confirm remove`}
                                </Button>
                                <Button size="small" disabled={deleting} onClick={() => setConfirmDelete(false)}>
                                    {t`Cancel`}
                                </Button>
                            </Stack>
                        </Box>
                    )}
                </Stack>
            </DialogContent>

            <DialogActions sx={{ justifyContent: 'space-between', px: 3, py: 1.5 }}>
                <Box>
                    {tracker.supportsTrackDeletion && !confirmDelete && (
                        <Button
                            color="error"
                            startIcon={<DeleteIcon />}
                            disabled={saving || deleting}
                            onClick={() => setConfirmDelete(true)}
                        >
                            {t`Remove from ${tracker.name}`}
                        </Button>
                    )}
                </Box>
                <Stack direction="row" spacing={1}>
                    <Button disabled={saving || deleting} onClick={onClose}>
                        {t`Cancel`}
                    </Button>
                    <Button variant="contained" disabled={saving || deleting} onClick={handleSave}>
                        {saving ? t`Saving…` : t`Save`}
                    </Button>
                </Stack>
            </DialogActions>
        </Dialog>
    );
}
