/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import DownloadIcon from '@mui/icons-material/Download';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import UploadIcon from '@mui/icons-material/Upload';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type { GlossaryEntry, SeriesMemoryPayload } from '@/features/reader/services/ReaderTranslationService.ts';
import {
    deleteGlossaryTerm,
    fetchSeriesMemory,
    importSeriesMemory,
    upsertGlossaryTerm,
} from '@/features/reader/services/ReaderTranslationService.ts';

interface SeriesGlossaryModalProps {
    open: boolean;
    onClose: () => void;
    mangaId: number;
    targetLang: string;
}

const TERM_TYPES = ['CHARACTER', 'SKILL', 'LOCATION', 'HONORIFIC', 'TERM'] as const;

export const SeriesGlossaryModal = ({ open, onClose, mangaId, targetLang }: SeriesGlossaryModalProps) => {
    const [tab, setTab] = useState(0);
    const [loading, setLoading] = useState(false);
    const [memory, setMemory] = useState<SeriesMemoryPayload | null>(null);
    const [search, setSearch] = useState('');
    const [newSource, setNewSource] = useState('');
    const [newTranslated, setNewTranslated] = useState('');
    const [newType, setNewType] = useState<string>('CHARACTER');
    const [newNotes, setNewNotes] = useState('');
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const loadMemory = useCallback(async () => {
        if (!mangaId) {
            return;
        }
        setLoading(true);
        try {
            const data = await fetchSeriesMemory(mangaId, targetLang);
            setMemory(data);
        } catch (e) {
            Notifications.error('Failed to load series glossary', getErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }, [mangaId, targetLang]);

    useEffect(() => {
        if (open) {
            void loadMemory();
        }
    }, [open, loadMemory]);

    const filteredGlossary = useMemo(() => {
        const list = memory?.glossary ?? [];
        const q = search.trim().toLowerCase();
        if (!q) {
            return list;
        }
        return list.filter(
            (g) =>
                g.sourceTerm.toLowerCase().includes(q) ||
                g.translatedTerm.toLowerCase().includes(q) ||
                g.termType.toLowerCase().includes(q),
        );
    }, [memory, search]);

    const handleAddTerm = async () => {
        if (!newSource.trim() || !newTranslated.trim()) {
            return;
        }
        try {
            await upsertGlossaryTerm(mangaId, {
                targetLang,
                sourceTerm: newSource.trim(),
                translatedTerm: newTranslated.trim(),
                termType: newType,
                notes: newNotes.trim(),
                isLocked: true,
            });
            setNewSource('');
            setNewTranslated('');
            setNewNotes('');
            await loadMemory();
            Notifications.success('Glossary rule added & locked');
        } catch (e) {
            Notifications.error('Failed to add glossary term', getErrorMessage(e));
        }
    };

    const handleToggleLock = async (entry: GlossaryEntry) => {
        try {
            await upsertGlossaryTerm(mangaId, {
                targetLang,
                sourceTerm: entry.sourceTerm,
                translatedTerm: entry.translatedTerm,
                termType: entry.termType,
                notes: entry.notes,
                isLocked: !entry.isLocked,
            });
            await loadMemory();
        } catch (e) {
            Notifications.error('Failed to update lock state', getErrorMessage(e));
        }
    };

    const handleDelete = async (entryId: number) => {
        try {
            await deleteGlossaryTerm(mangaId, entryId);
            await loadMemory();
        } catch (e) {
            Notifications.error('Failed to delete glossary term', getErrorMessage(e));
        }
    };

    const handleExportJson = () => {
        if (!memory) {
            return;
        }
        const blob = new Blob([JSON.stringify(memory, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `series-glossary-manga-${mangaId}-${targetLang}.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleImportFile = async (file: File | undefined) => {
        if (!file) {
            return;
        }
        try {
            const text = await file.text();
            const parsed = JSON.parse(text) as Partial<SeriesMemoryPayload>;
            const updated = await importSeriesMemory(mangaId, {
                targetLang,
                glossary: Array.isArray(parsed.glossary) ? parsed.glossary : [],
                characters: Array.isArray(parsed.characters) ? parsed.characters : [],
            });
            setMemory(updated);
            Notifications.success('Series glossary imported');
        } catch (e) {
            Notifications.error('Failed to import JSON', getErrorMessage(e));
        }
    };

    return (
        <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
            <DialogTitle>
                <Stack sx={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                    <Typography variant="h6">Series Living Memory & Glossary ({targetLang.toUpperCase()})</Typography>
                    <Stack sx={{ flexDirection: 'row', gap: 1 }}>
                        <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={handleExportJson}>
                            Export JSON
                        </Button>
                        <Button
                            size="small"
                            variant="outlined"
                            startIcon={<UploadIcon />}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            Import JSON
                        </Button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="application/json"
                            hidden
                            onChange={(e) => {
                                const input = e.currentTarget;
                                void handleImportFile(input.files?.[0]);
                                input.value = '';
                            }}
                        />
                    </Stack>
                </Stack>
            </DialogTitle>
            <DialogContent dividers>
                <Stack sx={{ gap: 2 }}>
                    <Tabs value={tab} onChange={(_, v: number) => setTab(v)}>
                        <Tab label={`Glossary (${memory?.glossary.length ?? 0})`} />
                        <Tab label={`Characters (${memory?.characters.length ?? 0})`} />
                        <Tab label={`Story Summaries (${memory?.summaries.length ?? 0})`} />
                    </Tabs>

                    {loading && <LinearProgress />}

                    {tab === 0 && (
                        <Stack sx={{ gap: 1.5 }}>
                            <Stack sx={{ flexDirection: { xs: 'column', sm: 'row' }, gap: 1 }}>
                                <TextField
                                    size="small"
                                    label="Source Term"
                                    placeholder="e.g. 게이트"
                                    value={newSource}
                                    onChange={(e) => setNewSource(e.target.value)}
                                    fullWidth
                                />
                                <TextField
                                    size="small"
                                    label="Translated Term"
                                    placeholder="e.g. Geçit"
                                    value={newTranslated}
                                    onChange={(e) => setNewTranslated(e.target.value)}
                                    fullWidth
                                />
                                <Select
                                    size="small"
                                    value={newType}
                                    onChange={(e) => setNewType(e.target.value)}
                                    sx={{ minWidth: 135 }}
                                >
                                    {TERM_TYPES.map((t) => (
                                        <MenuItem key={t} value={t}>
                                            {t}
                                        </MenuItem>
                                    ))}
                                </Select>
                                <Button
                                    size="small"
                                    variant="contained"
                                    startIcon={<AddIcon />}
                                    onClick={() => {
                                        void handleAddTerm();
                                    }}
                                    sx={{ flexShrink: 0 }}
                                >
                                    Add & Lock
                                </Button>
                            </Stack>

                            <TextField
                                size="small"
                                placeholder="Search glossary terms…"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                fullWidth
                            />

                            {filteredGlossary.length === 0 && !loading && (
                                <Alert severity="info">
                                    No glossary terms yet. Terms are learned automatically as you read, or you can add &
                                    lock rules above so the AI never changes them.
                                </Alert>
                            )}

                            <Stack sx={{ gap: 0.75, maxHeight: 340, overflowY: 'auto' }}>
                                {filteredGlossary.map((entry) => (
                                    <Box
                                        key={entry.id}
                                        sx={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: 1,
                                            px: 1.5,
                                            py: 0.75,
                                            borderRadius: 1,
                                            border: 1,
                                            borderColor: entry.isLocked ? 'primary.main' : 'divider',
                                        }}
                                    >
                                        <Stack sx={{ minWidth: 0, flex: 1 }}>
                                            <Stack
                                                sx={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    gap: 1,
                                                    flexWrap: 'wrap',
                                                }}
                                            >
                                                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                                                    {entry.sourceTerm}
                                                </Typography>
                                                <Typography variant="body2" color="text.secondary">
                                                    →
                                                </Typography>
                                                <Typography variant="body2" color="primary" sx={{ fontWeight: 700 }}>
                                                    {entry.translatedTerm}
                                                </Typography>
                                                <Chip size="small" label={entry.termType} variant="outlined" />
                                                {entry.isLocked && <Chip size="small" color="primary" label="Locked" />}
                                            </Stack>
                                            {entry.notes && (
                                                <Typography variant="caption" color="text.secondary">
                                                    {entry.notes}
                                                </Typography>
                                            )}
                                        </Stack>
                                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                                            <IconButton
                                                size="small"
                                                color={entry.isLocked ? 'primary' : 'default'}
                                                onClick={() => {
                                                    void handleToggleLock(entry);
                                                }}
                                                title={entry.isLocked ? 'Unlock term' : 'Lock term'}
                                            >
                                                {entry.isLocked ? (
                                                    <LockIcon fontSize="small" />
                                                ) : (
                                                    <LockOpenIcon fontSize="small" />
                                                )}
                                            </IconButton>
                                            <IconButton
                                                size="small"
                                                color="error"
                                                onClick={() => {
                                                    void handleDelete(entry.id);
                                                }}
                                                title="Delete term"
                                            >
                                                <DeleteIcon fontSize="small" />
                                            </IconButton>
                                        </Stack>
                                    </Box>
                                ))}
                            </Stack>
                        </Stack>
                    )}

                    {tab === 1 && (
                        <Stack sx={{ gap: 1, maxHeight: 380, overflowY: 'auto' }}>
                            {(memory?.characters ?? []).length === 0 && (
                                <Alert severity="info">
                                    Character voice profiles and formality rules will appear here automatically as
                                    chapters are translated.
                                </Alert>
                            )}
                            {(memory?.characters ?? []).map((ch) => (
                                <Box
                                    key={ch.speakerName}
                                    sx={{ p: 1.25, borderRadius: 1, border: 1, borderColor: 'divider' }}
                                >
                                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                                            {ch.speakerName}
                                        </Typography>
                                        <Chip size="small" label={ch.gender} variant="outlined" />
                                        {ch.speechStyle && <Typography variant="caption">{ch.speechStyle}</Typography>}
                                    </Stack>
                                    {Object.keys(ch.relations).length > 0 && (
                                        <Typography
                                            variant="caption"
                                            color="text.secondary"
                                            sx={{ display: 'block', mt: 0.5 }}
                                        >
                                            Addresses:{' '}
                                            {Object.entries(ch.relations)
                                                .map(([k, v]) => `${k} (${v})`)
                                                .join(', ')}
                                        </Typography>
                                    )}
                                </Box>
                            ))}
                        </Stack>
                    )}

                    {tab === 2 && (
                        <Stack sx={{ gap: 1, maxHeight: 380, overflowY: 'auto' }}>
                            {(memory?.summaries ?? []).length === 0 && (
                                <Alert severity="info">
                                    Chapter summaries and compressed Arc Summaries are generated automatically in the
                                    background as you finish chapters.
                                </Alert>
                            )}
                            {(memory?.summaries ?? []).map((s) => (
                                <Box
                                    key={s.id}
                                    sx={{
                                        p: 1.25,
                                        borderRadius: 1,
                                        border: 1,
                                        borderColor: s.isArcCompressed ? 'secondary.main' : 'divider',
                                    }}
                                >
                                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, mb: 0.5 }}>
                                        <Chip
                                            size="small"
                                            color={s.isArcCompressed ? 'secondary' : 'default'}
                                            label={
                                                s.isArcCompressed
                                                    ? `Arc Summary (up to Ch.${s.chapterNumber})`
                                                    : `Chapter ${s.chapterNumber}`
                                            }
                                        />
                                    </Stack>
                                    <Typography variant="body2">{s.summaryText}</Typography>
                                </Box>
                            ))}
                        </Stack>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
    );
};
