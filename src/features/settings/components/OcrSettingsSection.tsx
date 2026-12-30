/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DeleteIcon from '@mui/icons-material/Delete';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import DownloadIcon from '@mui/icons-material/Download';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type { OcrModelStatus } from '@/features/reader/services/ReaderOcrService.ts';
import {
    clearAllOcrCache,
    deleteOcrModel,
    downloadOcrModel,
    fetchOcrModels,
    OCR_LANGUAGES,
    setDefaultOcrLang,
    useDefaultOcrLang,
} from '@/features/reader/services/ReaderOcrService.ts';

const formatMb = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export function OcrSettingsSection() {
    const [models, setModels] = useState<OcrModelStatus[]>([]);
    const [loading, setLoading] = useState(true);
    const [busyModelId, setBusyModelId] = useState<string | null>(null);
    const [clearingCache, setClearingCache] = useState(false);

    const defaultLang = useDefaultOcrLang();

    const loadModels = useCallback(async () => {
        try {
            const list = await fetchOcrModels();
            setModels(list);
        } catch (e) {
            Notifications.error('Failed to load OCR models', getErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadModels();
    }, [loadModels]);

    const anyDownloading = Boolean(busyModelId || models.some((m) => m.downloading));

    useEffect(() => {
        if (!anyDownloading) {
            return undefined;
        }
        const timer = window.setInterval(() => {
            void loadModels();
        }, 700);
        return () => window.clearInterval(timer);
    }, [anyDownloading, loadModels]);

    const handleDownload = async (modelId: string) => {
        setBusyModelId(modelId);
        try {
            await downloadOcrModel(modelId);
            await loadModels();
            Notifications.success('OCR model downloaded');
        } catch (e) {
            Notifications.error('Download failed', getErrorMessage(e));
        } finally {
            setBusyModelId(null);
        }
    };

    const handleDelete = async (modelId: string) => {
        setBusyModelId(modelId);
        try {
            await deleteOcrModel(modelId);
            await loadModels();
            Notifications.success('OCR model removed');
        } catch (e) {
            Notifications.error('Failed to remove model', getErrorMessage(e));
        } finally {
            setBusyModelId(null);
        }
    };

    const handleClearCache = async () => {
        setClearingCache(true);
        try {
            await clearAllOcrCache();
            Notifications.success('OCR text cache cleared');
        } catch (e) {
            Notifications.error('Failed to clear OCR cache', getErrorMessage(e));
        } finally {
            setClearingCache(false);
        }
    };

    return (
        <Stack sx={{ gap: 2.5 }}>
            <Alert severity="info">
                Enable <strong>Selectable Text</strong> inside the reader to place local OCR text layers over speech
                bubbles. Select text in any browser tab to use DeepL, Google Translate, or dictionary extensions — no
                API keys or quotas needed. Toggle <strong>Visible text mode</strong> in the reader sidebar when you want
                your browser&apos;s built-in &quot;Translate page&quot; feature to translate a whole chapter at once.
            </Alert>

            <Card variant="outlined">
                <CardContent>
                    <Stack sx={{ gap: 2 }}>
                        <Stack
                            sx={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: 1,
                            }}
                        >
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                <TextFieldsIcon color="primary" />
                                <Typography variant="h6">Text Layer Preferences</Typography>
                            </Stack>
                            <Button
                                size="small"
                                variant="outlined"
                                color="inherit"
                                startIcon={<DeleteSweepIcon />}
                                disabled={clearingCache}
                                onClick={() => void handleClearCache()}
                            >
                                {clearingCache ? 'Clearing...' : 'Clear OCR Cache'}
                            </Button>
                        </Stack>

                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                            <Stack sx={{ gap: 0.5, minWidth: 260 }}>
                                <Typography variant="caption" color="text.secondary">
                                    Default OCR language
                                </Typography>
                                <Select
                                    size="small"
                                    value={defaultLang}
                                    onChange={(e) => setDefaultOcrLang(String(e.target.value))}
                                >
                                    {OCR_LANGUAGES.map((l) => (
                                        <MenuItem key={l.code} value={l.code}>
                                            {l.label}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </Stack>
                        </Stack>
                    </Stack>
                </CardContent>
            </Card>

            <Stack sx={{ gap: 1.5 }}>
                <Typography variant="h6">Local OCR Models (100% Offline)</Typography>
                <Typography variant="body2" color="text.secondary">
                    Install <strong>Comic Text Detector</strong> plus at least one <strong>PP-OCRv5</strong> language
                    pack for your manga/webtoon language. Optionally install <strong>LaMa Background Cleaner</strong> so
                    browser page translations erase only letters while preserving stamps, paper borders, and background
                    artwork.
                </Typography>

                {loading && <LinearProgress />}

                {models.map((model) => {
                    const isBusy = busyModelId === model.id || model.downloading;
                    return (
                        <Card key={model.id} variant="outlined">
                            <CardContent>
                                <Stack sx={{ gap: 1 }}>
                                    <Stack
                                        sx={{
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: 1,
                                            flexWrap: 'wrap',
                                        }}
                                    >
                                        <Stack sx={{ gap: 0.25, minWidth: 0, flex: 1 }}>
                                            <Stack
                                                sx={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    gap: 1,
                                                    flexWrap: 'wrap',
                                                }}
                                            >
                                                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                                                    {model.name}
                                                </Typography>
                                                {model.required && (
                                                    <Chip size="small" label="Required" color="warning" />
                                                )}
                                                {model.installed && (
                                                    <Chip
                                                        size="small"
                                                        icon={<CheckCircleIcon />}
                                                        label={`Installed (${formatMb(model.sizeBytes)})`}
                                                        color="success"
                                                        variant="outlined"
                                                    />
                                                )}
                                                {!model.installed && (
                                                    <Chip
                                                        size="small"
                                                        label={formatMb(model.expectedSizeBytes)}
                                                        variant="outlined"
                                                    />
                                                )}
                                            </Stack>
                                            <Typography variant="body2" color="text.secondary">
                                                {model.description}
                                            </Typography>
                                            {model.lastError && (
                                                <Typography variant="caption" color="error">
                                                    {model.lastError}
                                                </Typography>
                                            )}
                                        </Stack>

                                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                            {!model.installed ? (
                                                <Button
                                                    variant="contained"
                                                    size="small"
                                                    startIcon={<DownloadIcon />}
                                                    disabled={isBusy}
                                                    onClick={() => void handleDownload(model.id)}
                                                >
                                                    {isBusy ? `${model.downloadProgress}%` : 'Download'}
                                                </Button>
                                            ) : (
                                                <IconButton
                                                    color="error"
                                                    disabled={isBusy}
                                                    onClick={() => void handleDelete(model.id)}
                                                    aria-label="Remove model"
                                                >
                                                    <DeleteIcon />
                                                </IconButton>
                                            )}
                                        </Stack>
                                    </Stack>

                                    {isBusy && !model.installed && (
                                        <LinearProgress
                                            variant={model.downloadProgress > 0 ? 'determinate' : 'indeterminate'}
                                            value={model.downloadProgress}
                                        />
                                    )}
                                </Stack>
                            </CardContent>
                        </Card>
                    );
                })}
            </Stack>
        </Stack>
    );
}
