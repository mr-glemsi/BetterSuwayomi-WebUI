/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CleaningServicesIcon from '@mui/icons-material/CleaningServices';
import SpeedIcon from '@mui/icons-material/Speed';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { AiCatalogPayload, AiModelEntryPayload } from '@/lib/graphql/generated/graphql-base.types.ts';
import { AiModelKind, AiUpscaleTier } from '@/lib/graphql/generated/graphql-base.types.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import type { AiForwardBufferSize } from '@/features/reader/services/ReaderAiPreferences.ts';
import {
    getAiUpscaleForwardBuffer,
    setAiUpscaleForwardBuffer,
} from '@/features/reader/services/ReaderAiPreferences.ts';
import { clearAiUpscaleClientCache } from '@/features/reader/services/ReaderAiUpscaleService.ts';

interface ReaderAiUpscaleDialogProps {
    open: boolean;
    activeModelId: string;
    catalog: AiCatalogPayload | null;
    isEnabled: boolean;
    onClose: () => void;
    onCatalogChange: (catalog: AiCatalogPayload) => void;
    onEnable: () => void;
}

const getTierSeverity = (tier: AiUpscaleTier): 'success' | 'info' | 'warning' | 'error' => {
    switch (tier) {
        case AiUpscaleTier.Excellent:
            return 'success';
        case AiUpscaleTier.Good:
            return 'info';
        case AiUpscaleTier.Slow:
            return 'warning';
        case AiUpscaleTier.Unsupported:
            return 'error';
        default:
            return 'info';
    }
};

const formatBytes = (raw: string | number): string => {
    const bytes = Number(raw) || 0;
    if (bytes <= 0) {
        return '0 MB';
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const ReaderAiUpscaleDialog = ({
    open,
    activeModelId,
    catalog,
    isEnabled,
    onClose,
    onCatalogChange,
    onEnable,
}: ReaderAiUpscaleDialogProps) => {
    const { t } = useLingui();
    const navigate = useNavigate();
    const [busyStep, setBusyStep] = useState<'benchmark' | 'cache' | null>(null);
    const [localError, setLocalError] = useState<string | null>(null);
    const [forwardBuffer, setForwardBuffer] = useState<AiForwardBufferSize>(() => getAiUpscaleForwardBuffer());

    useEffect(() => {
        if (open) {
            setLocalError(null);
            setForwardBuffer(getAiUpscaleForwardBuffer());
        }
    }, [open]);

    const upscaleModels = catalog?.models.filter((m) => m.kind === AiModelKind.Upscale) ?? [];
    const activeModel: AiModelEntryPayload | null =
        upscaleModels.find((m) => m.id === activeModelId) ?? upscaleModels.find((m) => m.installed) ?? null;
    const isInstalled = Boolean(activeModel?.installed);

    const handleRunBenchmark = useCallback(async () => {
        if (!activeModel) {
            return;
        }
        setBusyStep('benchmark');
        setLocalError(null);
        try {
            const res = await requestManager.benchmarkAiModel(activeModel.id).response;
            if (res.data?.benchmarkAiModel.catalog) {
                onCatalogChange(res.data.benchmarkAiModel.catalog);
                Notifications.success(t`GPU benchmark completed`);
            }
        } catch (e) {
            setLocalError(getErrorMessage(e));
        } finally {
            setBusyStep(null);
        }
    }, [activeModel, onCatalogChange]);

    const handleClearCache = async () => {
        setBusyStep('cache');
        setLocalError(null);
        try {
            await requestManager.clearAiUpscaleCache().response;
            clearAiUpscaleClientCache();
            const res = await requestManager.getAiCatalog(false).response;
            if (res.data?.aiCatalog) {
                onCatalogChange(res.data.aiCatalog);
            }
            Notifications.success(t`AI cache cleared`);
        } catch (e) {
            Notifications.error(t`Failed to clear AI cache`, getErrorMessage(e));
        } finally {
            setBusyStep(null);
        }
    };

    const handleOpenAiSettings = () => {
        onClose();
        navigate(AppRoutes.settings.children.ai.path);
    };

    const getTierLabel = (tier: AiUpscaleTier): string => {
        switch (tier) {
            case AiUpscaleTier.Excellent:
                return t`GPU Ready — Very Fast`;
            case AiUpscaleTier.Good:
                return t`GPU Ready — Smooth`;
            case AiUpscaleTier.Slow:
                return t`Usable — Slower GPU`;
            case AiUpscaleTier.Unsupported:
                return t`Not Recommended — GPU Too Slow or Unsupported`;
            default:
                return t`Not Tested Yet`;
        }
    };

    return (
        <Dialog open={open} onClose={busyStep ? undefined : onClose} fullWidth maxWidth="sm">
            <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <AutoAwesomeIcon color="primary" />
                <span>{t`AI Upscale`}</span>
            </DialogTitle>
            <DialogContent dividers>
                <Stack spacing={2}>
                    <Typography variant="body2" color="text.secondary">
                        {t`Enhances blurry or low-resolution manga and webtoon pages locally on your GPU. Original files and downloads are never modified.`}
                    </Typography>

                    {!isInstalled && (
                        <Alert severity="info">
                            {t`No AI upscale model is installed yet. Open Settings → AI to download a model matched to your GPU.`}
                        </Alert>
                    )}

                    {busyStep === 'benchmark' && (
                        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', py: 1 }}>
                            <CircularProgress size={20} />
                            <Typography variant="body2">{t`Testing your GPU with a 720×1080 sample page…`}</Typography>
                        </Stack>
                    )}

                    {localError && <Alert severity="error">{localError}</Alert>}

                    {isInstalled && activeModel && (
                        <Alert severity={getTierSeverity(activeModel.compatibilityTier)}>
                            <Stack spacing={0.75}>
                                <Typography variant="subtitle2">
                                    {getTierLabel(activeModel.compatibilityTier)}
                                </Typography>
                                <Stack
                                    direction="row"
                                    spacing={1}
                                    sx={{ flexWrap: 'wrap', alignItems: 'center', gap: 0.75 }}
                                >
                                    <Chip size="small" color="secondary" label={activeModel.name} />
                                    {catalog?.hardware.gpuName && (
                                        <Chip size="small" label={catalog.hardware.gpuName} />
                                    )}
                                    {activeModel.benchmarkMs && (
                                        <Chip
                                            size="small"
                                            variant="outlined"
                                            label={t`${activeModel.benchmarkMs} ms / page`}
                                        />
                                    )}
                                </Stack>
                            </Stack>
                        </Alert>
                    )}

                    <Box>
                        <Stack
                            direction={{ xs: 'column', sm: 'row' }}
                            spacing={1.5}
                            sx={{ alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: 'space-between' }}
                        >
                            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                    {t`Upscale lookahead buffer:`}
                                </Typography>
                                <Select
                                    size="small"
                                    value={forwardBuffer}
                                    onChange={(e) => {
                                        const next = Number(e.target.value) as AiForwardBufferSize;
                                        setForwardBuffer(next);
                                        setAiUpscaleForwardBuffer(next);
                                    }}
                                >
                                    <MenuItem value={3}>{t`3 pages (Low RAM)`}</MenuItem>
                                    <MenuItem value={6}>{t`6 pages (Recommended)`}</MenuItem>
                                    <MenuItem value={10}>{t`10 pages (Fast Scroll)`}</MenuItem>
                                </Select>
                            </Stack>

                            {catalog && (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<CleaningServicesIcon />}
                                    disabled={busyStep !== null || catalog.cacheFileCount === 0}
                                    onClick={() => {
                                        void handleClearCache();
                                    }}
                                >
                                    {t`Clear cache`} ({formatBytes(catalog.cacheSizeBytes)})
                                </Button>
                            )}
                        </Stack>
                    </Box>
                </Stack>
            </DialogContent>
            <DialogActions sx={{ justifyContent: 'space-between', px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
                <Stack direction="row" spacing={1}>
                    {isInstalled && (
                        <Button
                            size="small"
                            variant="outlined"
                            startIcon={<SpeedIcon />}
                            disabled={busyStep !== null}
                            onClick={() => {
                                void handleRunBenchmark();
                            }}
                        >
                            {t`Re-test GPU`}
                        </Button>
                    )}
                    <Button size="small" onClick={handleOpenAiSettings} disabled={busyStep !== null}>
                        {t`All AI Models`}
                    </Button>
                </Stack>
                <Stack direction="row" spacing={1}>
                    <Button onClick={onClose} disabled={busyStep !== null}>
                        {t`Close`}
                    </Button>
                    {isInstalled && !isEnabled && (
                        <Button
                            variant="contained"
                            color="secondary"
                            disabled={busyStep !== null}
                            onClick={() => {
                                onEnable();
                                onClose();
                            }}
                        >
                            {t`Apply`}
                        </Button>
                    )}
                </Stack>
            </DialogActions>
        </Dialog>
    );
};
