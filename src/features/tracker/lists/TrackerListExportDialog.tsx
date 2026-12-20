/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DownloadIcon from '@mui/icons-material/Download';
import { useLingui } from '@lingui/react/macro';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type { TrackerListEntryItem, TrackerListMeta } from '@/features/tracker/lists/TrackerLists.types.ts';
import {
    buildExportFilename,
    downloadTextFile,
    formatTrackerListExport,
    type TrackerExportFormat,
    type TrackerExportScope,
} from '@/features/tracker/lists/TrackerListExport.ts';

const PREVIEW_MAX_LINES = 30;

interface TrackerListExportDialogProps {
    open: boolean;
    onClose: () => void;
    tracker: TrackerListMeta;
    allEntries: TrackerListEntryItem[];
    filteredEntries: TrackerListEntryItem[];
    statusLabelMap: Map<number, string>;
    hasActiveFilterOrTab: boolean;
}

async function copyTextToClipboard(text: string): Promise<void> {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    if (!ok) {
        throw new Error('Clipboard copy failed');
    }
}

export function TrackerListExportDialog({
    open,
    onClose,
    tracker,
    allEntries,
    filteredEntries,
    statusLabelMap,
    hasActiveFilterOrTab,
}: TrackerListExportDialogProps) {
    const { t } = useLingui();
    const [scope, setScope] = useState<TrackerExportScope>('all');
    const [format, setFormat] = useState<TrackerExportFormat>('ai');
    const [includeGenres, setIncludeGenres] = useState<boolean>(true);
    const [includeCommunityScore, setIncludeCommunityScore] = useState<boolean>(true);

    useEffect(() => {
        if (!open) {
            return;
        }
        if (hasActiveFilterOrTab && filteredEntries.length !== allEntries.length) {
            setScope('filtered');
        } else {
            setScope('all');
        }
    }, [open, hasActiveFilterOrTab, filteredEntries.length, allEntries.length]);

    const targetEntries = scope === 'filtered' ? filteredEntries : allEntries;

    const outputText = useMemo(
        () =>
            formatTrackerListExport({
                tracker,
                entries: targetEntries,
                statusLabelMap,
                format,
                includeGenres,
                includeCommunityScore,
            }),
        [tracker, targetEntries, statusLabelMap, format, includeGenres, includeCommunityScore],
    );

    const previewText = useMemo(() => {
        const clean = outputText.startsWith('\uFEFF') ? outputText.slice(1) : outputText;
        const lines = clean.split(/\r?\n/);
        if (lines.length <= PREVIEW_MAX_LINES) {
            return clean;
        }
        return `${lines.slice(0, PREVIEW_MAX_LINES).join('\n')}\n…`;
    }, [outputText]);

    const handleCopy = async () => {
        try {
            await copyTextToClipboard(outputText);
            Notifications.success(t`Copied to clipboard`);
        } catch (e) {
            Notifications.error(t`Failed to copy to clipboard`, getErrorMessage(e));
        }
    };

    const handleDownload = () => {
        const filename = buildExportFilename(tracker.name, scope, format);
        const mimeType = format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8';
        downloadTextFile(outputText, filename, mimeType);
        Notifications.success(t`Downloaded ${filename}`);
    };

    return (
        <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
            <DialogTitle>{t`Export ${tracker.name} list`}</DialogTitle>
            <DialogContent dividers>
                <Stack spacing={2}>
                    <Box>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                            {t`Scope`}
                        </Typography>
                        <ToggleButtonGroup
                            exclusive
                            fullWidth
                            size="small"
                            value={scope}
                            onChange={(_, next: TrackerExportScope | null) => {
                                if (next) {
                                    setScope(next);
                                }
                            }}
                        >
                            <ToggleButton value="all" sx={{ textTransform: 'none' }}>
                                {t`All (${allEntries.length})`}
                            </ToggleButton>
                            <ToggleButton value="filtered" sx={{ textTransform: 'none' }}>
                                {t`Current view (${filteredEntries.length})`}
                            </ToggleButton>
                        </ToggleButtonGroup>
                    </Box>

                    <Box>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                            {t`Format`}
                        </Typography>
                        <ToggleButtonGroup
                            exclusive
                            fullWidth
                            size="small"
                            value={format}
                            onChange={(_, next: TrackerExportFormat | null) => {
                                if (next) {
                                    setFormat(next);
                                }
                            }}
                        >
                            <ToggleButton value="ai" sx={{ textTransform: 'none' }}>
                                {t`AI / Recommendations (.txt)`}
                            </ToggleButton>
                            <ToggleButton value="compact" sx={{ textTransform: 'none' }}>
                                {t`Compact (.txt)`}
                            </ToggleButton>
                            <ToggleButton value="csv" sx={{ textTransform: 'none' }}>
                                {t`CSV (.csv)`}
                            </ToggleButton>
                        </ToggleButtonGroup>
                    </Box>

                    {format === 'ai' && (
                        <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap' }}>
                            <FormControlLabel
                                control={
                                    <Checkbox
                                        size="small"
                                        checked={includeGenres}
                                        onChange={(_, checked) => setIncludeGenres(checked)}
                                    />
                                }
                                label={t`Include genres`}
                            />
                            <FormControlLabel
                                control={
                                    <Checkbox
                                        size="small"
                                        checked={includeCommunityScore}
                                        onChange={(_, checked) => setIncludeCommunityScore(checked)}
                                    />
                                }
                                label={t`Include community rating`}
                            />
                        </Stack>
                    )}

                    <Box>
                        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                            <Typography variant="caption" color="text.secondary">
                                {t`Preview`}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                                {t`${targetEntries.length} titles · ${outputText.length} chars`}
                            </Typography>
                        </Stack>
                        <Box
                            component="pre"
                            sx={{
                                m: 0,
                                p: 1.5,
                                maxHeight: 220,
                                overflow: 'auto',
                                overscrollBehavior: 'contain',
                                borderRadius: 1,
                                border: 1,
                                borderColor: 'divider',
                                bgcolor: 'action.hover',
                                fontFamily: 'monospace',
                                fontSize: 11.5,
                                lineHeight: 1.45,
                                whiteSpace: 'pre',
                            }}
                        >
                            {previewText}
                        </Box>
                    </Box>
                </Stack>
            </DialogContent>
            <DialogActions sx={{ px: 3, py: 1.5, justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                <Button onClick={onClose}>{t`Close`}</Button>
                <Stack direction="row" spacing={1}>
                    <Button
                        variant="outlined"
                        startIcon={<ContentCopyIcon />}
                        disabled={targetEntries.length === 0}
                        onClick={() => void handleCopy()}
                    >
                        {t`Copy to clipboard`}
                    </Button>
                    <Button
                        variant="contained"
                        startIcon={<DownloadIcon />}
                        disabled={targetEntries.length === 0}
                        onClick={handleDownload}
                    >
                        {t`Download`}
                    </Button>
                </Stack>
            </DialogActions>
        </Dialog>
    );
}
