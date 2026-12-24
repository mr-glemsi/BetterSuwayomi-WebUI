/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CleaningServicesIcon from '@mui/icons-material/CleaningServices';
import ColorLensIcon from '@mui/icons-material/ColorLens';
import DeleteIcon from '@mui/icons-material/Delete';
import DownloadIcon from '@mui/icons-material/Download';
import MemoryIcon from '@mui/icons-material/Memory';
import RefreshIcon from '@mui/icons-material/Refresh';
import SpeedIcon from '@mui/icons-material/Speed';
import TranslateIcon from '@mui/icons-material/Translate';
import { useLingui } from '@lingui/react/macro';
import { useAppTitle } from '@/features/navigation-bar/hooks/useAppTitle.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { AiCatalogPayload, AiModelEntryPayload } from '@/lib/graphql/generated/graphql-base.types.ts';
import { AiModelKind, AiModelSpeedTier, AiUpscaleTier } from '@/lib/graphql/generated/graphql-base.types.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type { AiColorizeBufferSize, AiForwardBufferSize } from '@/features/reader/services/ReaderAiPreferences.ts';
import {
    getAiColorizeForwardBuffer,
    getAiUpscaleForwardBuffer,
    setAiColorizeForwardBuffer,
    setAiUpscaleForwardBuffer,
    setModelVisibleInReader,
    useHiddenReaderAiModels,
} from '@/features/reader/services/ReaderAiPreferences.ts';
import {
    clearAiUpscaleClientCache,
    setActiveUpscaleModelId,
} from '@/features/reader/services/ReaderAiUpscaleService.ts';
import {
    clearAiColorizeClientCache,
    setActiveColorizeModelId,
} from '@/features/reader/services/ReaderAiColorizeService.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { LiveTranslationSettingsSection } from '@/features/settings/components/LiveTranslationSettingsSection.tsx';

const formatBytes = (raw: string | number): string => {
    const bytes = Number(raw) || 0;
    if (bytes <= 0) {
        return '0 MB';
    }
    if (bytes >= 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatVram = (vramMb: number | null | undefined): string => {
    if (!vramMb || vramMb <= 0) {
        return '-';
    }
    if (vramMb >= 1024) {
        return `${(vramMb / 1024).toFixed(1)} GB`;
    }
    return `${vramMb} MB`;
};

const getTierChipColor = (tier: AiUpscaleTier): 'success' | 'info' | 'warning' | 'error' | 'default' => {
    if (tier === AiUpscaleTier.Excellent) {
        return 'success';
    }
    if (tier === AiUpscaleTier.Good) {
        return 'info';
    }
    if (tier === AiUpscaleTier.Slow) {
        return 'warning';
    }
    if (tier === AiUpscaleTier.Unsupported) {
        return 'error';
    }
    return 'default';
};

type AiSettingsTab = 'upscale' | 'colorize' | 'translation';
const AI_SETTINGS_TAB_STORAGE_KEY = 'betterSuwayomi.aiSettingsActiveTab.v1';

const parseAiSettingsTab = (raw: string | null | undefined): AiSettingsTab | null => {
    if (raw === 'upscale' || raw === 'colorize' || raw === 'translation') {
        return raw;
    }
    return null;
};

const getInitialAiSettingsTab = (): AiSettingsTab => {
    try {
        const hashTab = parseAiSettingsTab(window.location.hash.replace(/^#/, ''));
        if (hashTab) {
            return hashTab;
        }
        const savedTab = parseAiSettingsTab(window.sessionStorage.getItem(AI_SETTINGS_TAB_STORAGE_KEY));
        if (savedTab) {
            return savedTab;
        }
    } catch {
        // ignore storage errors
    }
    return 'upscale';
};

export function AiSettings() {
    const { t } = useLingui();
    useAppTitle(t`AI Models & GPU`);

    const [activeTab, setActiveTab] = useState<AiSettingsTab>(getInitialAiSettingsTab);
    const [catalog, setCatalog] = useState<AiCatalogPayload | null>(null);
    const [loading, setLoading] = useState(true);
    const [busyModelId, setBusyModelId] = useState<string | null>(null);
    const [benchmarkingModelId, setBenchmarkingModelId] = useState<string | null>(null);
    const [clearingCache, setClearingCache] = useState(false);
    const [refreshingHardware, setRefreshingHardware] = useState(false);
    const [forwardBuffer, setForwardBuffer] = useState<AiForwardBufferSize>(() => getAiUpscaleForwardBuffer());
    const [colorizeBuffer, setColorizeBuffer] = useState<AiColorizeBufferSize>(() => getAiColorizeForwardBuffer());
    const hiddenReaderModels = useHiddenReaderAiModels();

    const handleTabChange = (_: unknown, nextTab: AiSettingsTab) => {
        setActiveTab(nextTab);
        try {
            window.sessionStorage.setItem(AI_SETTINGS_TAB_STORAGE_KEY, nextTab);
            window.history.replaceState(null, '', `#${nextTab}`);
        } catch {
            // ignore storage/history errors
        }
    };

    const loadCatalog = useCallback(async (refreshHardware: boolean = false) => {
        try {
            const resp = await requestManager.getAiCatalog(refreshHardware).response;
            if (resp.data?.aiCatalog) {
                setCatalog(resp.data.aiCatalog);
            }
        } catch (e) {
            Notifications.error(t`Failed to load AI models`, getErrorMessage(e));
        } finally {
            setLoading(false);
            setRefreshingHardware(false);
        }
    }, []);

    useEffect(() => {
        void loadCatalog(false);
    }, [loadCatalog]);

    const anyModelInstalling = Boolean(busyModelId || catalog?.models.some((m) => m.installing));

    useEffect(() => {
        if (!anyModelInstalling) {
            return undefined;
        }
        const timer = window.setInterval(() => {
            void loadCatalog(false);
        }, 700);
        return () => window.clearInterval(timer);
    }, [anyModelInstalling, loadCatalog]);

    const getTierLabel = (tier: AiUpscaleTier): string => {
        if (tier === AiUpscaleTier.Excellent) {
            return t`Runs effortlessly`;
        }
        if (tier === AiUpscaleTier.Good) {
            return t`Smooth`;
        }
        if (tier === AiUpscaleTier.Slow) {
            return t`May be slow`;
        }
        if (tier === AiUpscaleTier.Unsupported) {
            return t`Not recommended`;
        }
        return t`Untested`;
    };

    const getSpeedTierLabel = (speedTier: AiModelSpeedTier): string => {
        if (speedTier === AiModelSpeedTier.Mini) {
            return t`Mini / Fast`;
        }
        if (speedTier === AiModelSpeedTier.Balanced) {
            return t`Balanced`;
        }
        if (speedTier === AiModelSpeedTier.Quality) {
            return t`High Quality`;
        }
        return t`4x Ultra`;
    };

    const handleInstall = async (model: AiModelEntryPayload) => {
        setBusyModelId(model.id);
        try {
            const resp = await requestManager.installAiModel(model.id).response;
            if (resp.data?.installAiModel.catalog) {
                setCatalog(resp.data.installAiModel.catalog);
                const updated = resp.data.installAiModel.catalog.models.find((m) => m.id === model.id);
                if (updated?.installError) {
                    Notifications.error(t`Failed to install model`, updated.installError);
                } else {
                    setModelVisibleInReader(model.id, true);
                    Notifications.success(t`Model installed`);
                }
            }
        } catch (e) {
            Notifications.error(t`Failed to install model`, getErrorMessage(e));
        } finally {
            setBusyModelId(null);
        }
    };

    const handleUninstall = async (model: AiModelEntryPayload) => {
        setBusyModelId(model.id);
        try {
            const resp = await requestManager.uninstallAiModel(model.id).response;
            if (resp.data?.uninstallAiModel.catalog) {
                setCatalog(resp.data.uninstallAiModel.catalog);
                Notifications.info(t`Model removed`);
            }
        } catch (e) {
            Notifications.error(t`Failed to remove model`, getErrorMessage(e));
        } finally {
            setBusyModelId(null);
        }
    };

    const handleSetActive = async (model: AiModelEntryPayload) => {
        try {
            const resp = await requestManager.setActiveAiModel(model.id).response;
            if (resp.data?.setActiveAiModel.catalog) {
                setCatalog(resp.data.setActiveAiModel.catalog);
                if (model.kind === AiModelKind.Upscale) {
                    setActiveUpscaleModelId(model.id, false);
                } else {
                    setActiveColorizeModelId(model.id, false);
                }
                clearAiUpscaleClientCache();
                clearAiColorizeClientCache();
                Notifications.success(t`Active model updated`);
            }
        } catch (e) {
            Notifications.error(t`Failed to update active model`, getErrorMessage(e));
        }
    };

    const handleBenchmark = async (model: AiModelEntryPayload) => {
        setBenchmarkingModelId(model.id);
        try {
            const resp = await requestManager.benchmarkAiModel(model.id).response;
            if (resp.data?.benchmarkAiModel.catalog) {
                setCatalog(resp.data.benchmarkAiModel.catalog);
                Notifications.success(t`GPU benchmark completed`);
            }
        } catch (e) {
            Notifications.error(t`GPU benchmark failed`, getErrorMessage(e));
        } finally {
            setBenchmarkingModelId(null);
        }
    };

    const handleClearCache = async () => {
        setClearingCache(true);
        try {
            await requestManager.clearAiUpscaleCache().response;
            clearAiUpscaleClientCache();
            clearAiColorizeClientCache();
            await loadCatalog(false);
            Notifications.success(t`AI cache cleared`);
        } catch (e) {
            Notifications.error(t`Failed to clear AI cache`, getErrorMessage(e));
        } finally {
            setClearingCache(false);
        }
    };

    const handleRefreshHardware = () => {
        setRefreshingHardware(true);
        void loadCatalog(true);
    };

    const upscaleModels = catalog?.models.filter((m) => m.kind === AiModelKind.Upscale) ?? [];
    const colorizeModels = catalog?.models.filter((m) => m.kind === AiModelKind.Colorize) ?? [];

    const renderModelCard = (model: AiModelEntryPayload) => {
        const isInstalling = model.installing || busyModelId === model.id;
        const isBenchmarking = benchmarkingModelId === model.id;
        const canBenchmark = model.installed;

        return (
            <Card
                key={model.id}
                variant="outlined"
                sx={{
                    borderColor: model.active && model.installed ? 'secondary.main' : 'divider',
                    borderWidth: model.active && model.installed ? 2 : 1,
                }}
            >
                <CardContent>
                    <Stack sx={{ gap: 1.25 }}>
                        <Stack
                            sx={{
                                flexDirection: { xs: 'column', sm: 'row' },
                                justifyContent: 'space-between',
                                alignItems: { xs: 'flex-start', sm: 'center' },
                                gap: 1,
                            }}
                        >
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                                    {model.name}
                                </Typography>
                                <Chip size="small" label={getSpeedTierLabel(model.speedTier)} variant="outlined" />
                                {model.usesCoverReference && (
                                    <Chip
                                        size="small"
                                        color="secondary"
                                        variant="outlined"
                                        label={t`Cover Reference`}
                                    />
                                )}
                                {model.active && model.installed && (
                                    <Chip size="small" color="secondary" icon={<CheckCircleIcon />} label={t`Active`} />
                                )}
                            </Stack>

                            <Chip
                                size="small"
                                color={getTierChipColor(model.compatibilityTier)}
                                label={
                                    model.benchmarkMs
                                        ? `${getTierLabel(model.compatibilityTier)} (${model.benchmarkMs} ms)`
                                        : getTierLabel(model.compatibilityTier)
                                }
                            />
                        </Stack>

                        <Typography variant="body2" color="text.secondary">
                            {model.description}
                        </Typography>

                        <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2 }}>
                            <Typography variant="caption" color="text.secondary">
                                {t`Download:`} ~{model.downloadSizeMb} MB
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                                {t`Min VRAM:`} {formatVram(model.minVramMb)}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                                {t`Recommended:`} {formatVram(model.recommendedVramMb)}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                                {t`License:`} {model.license}
                            </Typography>
                        </Stack>

                        {isInstalling && (
                            <Stack sx={{ gap: 0.5 }}>
                                <Typography variant="caption" color="text.secondary">
                                    {model.installStage === 'EXTRACTING'
                                        ? t`Extracting files...`
                                        : t`Downloading model...`}{' '}
                                    ({model.installProgress}%)
                                </Typography>
                                <LinearProgress
                                    variant={model.installProgress > 0 ? 'determinate' : 'indeterminate'}
                                    value={model.installProgress}
                                />
                            </Stack>
                        )}

                        {model.installError && !isInstalling && (
                            <Alert severity="error" variant="outlined">
                                {model.installError}
                            </Alert>
                        )}

                        <Stack sx={{ flexDirection: 'row', gap: 1, flexWrap: 'wrap', alignItems: 'center', pt: 0.5 }}>
                            {!model.installed ? (
                                <Button
                                    size="small"
                                    variant="contained"
                                    startIcon={<DownloadIcon />}
                                    disabled={isInstalling || Boolean(busyModelId)}
                                    onClick={() => {
                                        void handleInstall(model);
                                    }}
                                >
                                    {isInstalling ? t`Downloading...` : t`Download (${model.downloadSizeMb} MB)`}
                                </Button>
                            ) : (
                                <>
                                    {!model.active && (
                                        <Button
                                            size="small"
                                            variant="contained"
                                            color="secondary"
                                            onClick={() => {
                                                void handleSetActive(model);
                                            }}
                                        >
                                            {t`Use this model`}
                                        </Button>
                                    )}
                                    {canBenchmark && (
                                        <Button
                                            size="small"
                                            variant="outlined"
                                            startIcon={<SpeedIcon />}
                                            disabled={isBenchmarking}
                                            onClick={() => {
                                                void handleBenchmark(model);
                                            }}
                                        >
                                            {isBenchmarking ? t`Testing...` : t`Run GPU test`}
                                        </Button>
                                    )}
                                    <CustomTooltip title={t`Remove downloaded model`}>
                                        <IconButton
                                            size="small"
                                            color="error"
                                            disabled={isInstalling || Boolean(busyModelId)}
                                            onClick={() => {
                                                void handleUninstall(model);
                                            }}
                                            aria-label={t`Remove downloaded model`}
                                        >
                                            <DeleteIcon fontSize="small" />
                                        </IconButton>
                                    </CustomTooltip>
                                    <CustomTooltip title="Show or hide this model in the reader sidebar menu">
                                        <FormControlLabel
                                            sx={{ ml: 'auto', mr: 0 }}
                                            control={
                                                <Checkbox
                                                    size="small"
                                                    checked={!hiddenReaderModels.has(model.id)}
                                                    onChange={(_, checked) =>
                                                        setModelVisibleInReader(model.id, checked)
                                                    }
                                                />
                                            }
                                            label={
                                                <Typography variant="caption" color="text.secondary">
                                                    Show in reader
                                                </Typography>
                                            }
                                        />
                                    </CustomTooltip>
                                </>
                            )}
                        </Stack>
                    </Stack>
                </CardContent>
            </Card>
        );
    };

    return (
        <Box sx={{ p: 2, maxWidth: 980, mx: 'auto' }}>
            <Stack sx={{ gap: 2.5 }}>
                <Card variant="outlined">
                    <CardContent>
                        <Stack sx={{ gap: 1.5 }}>
                            <Stack
                                sx={{
                                    flexDirection: 'row',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: 1,
                                    flexWrap: 'wrap',
                                }}
                            >
                                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                    <MemoryIcon color="primary" />
                                    <Typography variant="h6">{t`Hardware & Compatibility`}</Typography>
                                </Stack>
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<RefreshIcon />}
                                    disabled={refreshingHardware}
                                    onClick={handleRefreshHardware}
                                >
                                    {t`Re-scan PC`}
                                </Button>
                            </Stack>

                            {loading && <LinearProgress />}

                            {catalog && (
                                <Stack sx={{ gap: 1 }}>
                                    <Typography variant="body2">
                                        <strong>{t`GPU:`}</strong> {catalog.hardware.gpuName ?? t`Not detected`}{' '}
                                        {catalog.hardware.vramMb ? `(${formatVram(catalog.hardware.vramMb)} VRAM)` : ''}
                                    </Typography>
                                    <Stack sx={{ flexDirection: 'row', gap: 1, flexWrap: 'wrap' }}>
                                        <Chip
                                            size="small"
                                            label={`${catalog.hardware.cpuCores} ${t`CPU threads`}`}
                                            variant="outlined"
                                        />
                                        {catalog.hardware.totalRamMb > 0 && (
                                            <Chip
                                                size="small"
                                                label={`${formatVram(catalog.hardware.totalRamMb)} RAM`}
                                                variant="outlined"
                                            />
                                        )}
                                        <Chip
                                            size="small"
                                            color={catalog.hardware.platformSupported ? 'success' : 'warning'}
                                            variant="outlined"
                                            label={t`Server Native AI (DirectML / CUDA / CPU)`}
                                        />
                                    </Stack>
                                </Stack>
                            )}
                        </Stack>
                    </CardContent>
                </Card>

                <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
                    <Tabs value={activeTab} onChange={handleTabChange} variant="scrollable" scrollButtons="auto">
                        <Tab
                            value="upscale"
                            icon={<AutoAwesomeIcon fontSize="small" />}
                            iconPosition="start"
                            label="Upscale"
                        />
                        <Tab
                            value="colorize"
                            icon={<ColorLensIcon fontSize="small" />}
                            iconPosition="start"
                            label="Colorize"
                        />
                        <Tab
                            value="translation"
                            icon={<TranslateIcon fontSize="small" />}
                            iconPosition="start"
                            label="Live Translation"
                        />
                    </Tabs>
                </Box>

                {activeTab === 'upscale' && (
                    <Stack sx={{ gap: 2 }}>
                        <Card variant="outlined">
                            <CardContent>
                                <Stack
                                    sx={{
                                        flexDirection: { xs: 'column', sm: 'row' },
                                        justifyContent: 'space-between',
                                        alignItems: { xs: 'flex-start', sm: 'center' },
                                        gap: 1.5,
                                    }}
                                >
                                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                        <Typography variant="body2">
                                            <strong>{t`Upscale lookahead buffer:`}</strong>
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
                                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                            <Typography variant="caption" color="text.secondary">
                                                {t`AI Cache:`} {formatBytes(catalog.cacheSizeBytes)} (
                                                {catalog.cacheFileCount})
                                            </Typography>
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                startIcon={<CleaningServicesIcon />}
                                                disabled={clearingCache || catalog.cacheFileCount === 0}
                                                onClick={() => {
                                                    void handleClearCache();
                                                }}
                                            >
                                                {t`Clear cache`}
                                            </Button>
                                        </Stack>
                                    )}
                                </Stack>
                            </CardContent>
                        </Card>

                        <Alert severity="info" variant="outlined">
                            {t`AI models are never bundled with the installer. Compatibility badges are calculated from your GPU and VRAM before downloading, so you only download models your PC can run smoothly.`}
                        </Alert>

                        <Stack sx={{ gap: 1.5 }}>
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                <AutoAwesomeIcon color="primary" />
                                <Typography variant="h6">{t`AI Upscale Models (Native Vulkan GPU)`}</Typography>
                            </Stack>
                            <Stack sx={{ gap: 1.5 }}>{upscaleModels.map(renderModelCard)}</Stack>
                        </Stack>
                    </Stack>
                )}

                {activeTab === 'colorize' && (
                    <Stack sx={{ gap: 2 }}>
                        <Card variant="outlined">
                            <CardContent>
                                <Stack
                                    sx={{
                                        flexDirection: { xs: 'column', sm: 'row' },
                                        justifyContent: 'space-between',
                                        alignItems: { xs: 'flex-start', sm: 'center' },
                                        gap: 1.5,
                                    }}
                                >
                                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                        <Typography variant="body2">
                                            <strong>{t`Colorize lookahead buffer:`}</strong>
                                        </Typography>
                                        <Select
                                            size="small"
                                            value={colorizeBuffer}
                                            onChange={(e) => {
                                                const next = Number(e.target.value) as AiColorizeBufferSize;
                                                setColorizeBuffer(next);
                                                setAiColorizeForwardBuffer(next);
                                            }}
                                        >
                                            <MenuItem value={2}>{t`2 pages (Low RAM)`}</MenuItem>
                                            <MenuItem value={4}>{t`4 pages (Recommended)`}</MenuItem>
                                            <MenuItem value={6}>{t`6 pages (Smooth)`}</MenuItem>
                                            <MenuItem value={10}>{t`10 pages (Fast Scroll)`}</MenuItem>
                                        </Select>
                                    </Stack>

                                    {catalog && (
                                        <Stack
                                            sx={{
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                gap: 1,
                                                flexWrap: 'wrap',
                                            }}
                                        >
                                            <Chip
                                                size="small"
                                                color={catalog.hardware.platformSupported ? 'success' : 'warning'}
                                                variant="outlined"
                                                label={t`DirectML / ONNX Native Runtime`}
                                            />
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                startIcon={<CleaningServicesIcon />}
                                                disabled={clearingCache || catalog.cacheFileCount === 0}
                                                onClick={() => {
                                                    void handleClearCache();
                                                }}
                                            >
                                                {t`Clear cache`}
                                            </Button>
                                        </Stack>
                                    )}
                                </Stack>
                            </CardContent>
                        </Card>

                        <Stack sx={{ gap: 1.5 }}>
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                <ColorLensIcon color="secondary" />
                                <Typography variant="h6">{t`AI Manga Colorization Models (B&W Manga)`}</Typography>
                            </Stack>
                            <Typography variant="body2" color="text.secondary">
                                {t`Automatically detects and skips already-colored manhwa/webtoon pages. Preserves original black ink and speech-bubble text crispness.`}
                            </Typography>
                            <Stack sx={{ gap: 1.5 }}>{colorizeModels.map(renderModelCard)}</Stack>
                        </Stack>
                    </Stack>
                )}

                {activeTab === 'translation' && <LiveTranslationSettingsSection />}
            </Stack>
        </Box>
    );
}
