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
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DeleteIcon from '@mui/icons-material/Delete';
import DownloadIcon from '@mui/icons-material/Download';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RefreshIcon from '@mui/icons-material/Refresh';
import SaveIcon from '@mui/icons-material/Save';
import TranslateIcon from '@mui/icons-material/Translate';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type {
    OllamaModelInfo,
    SaveProviderItem,
    TranslationFontChoice,
    TranslationModelStatus,
    TranslationProviderHealthState,
    TranslationProviderKind,
    TranslationProviderPublicView,
} from '@/features/reader/services/ReaderTranslationService.ts';
import {
    deleteTranslationModel,
    downloadTranslationModel,
    fetchOllamaModels,
    fetchTranslationModels,
    fetchTranslationProviders,
    saveTranslationProviders,
    setDefaultTranslationSourceLang,
    setDefaultTranslationTargetLang,
    setTranslationFontChoice,
    testTranslationProvider,
    TRANSLATION_FONT_STACKS,
    TRANSLATION_SOURCE_LANGUAGES,
    TRANSLATION_TARGET_LANGUAGES,
    useDefaultTranslationSourceLang,
    useDefaultTranslationTargetLang,
    useTranslationFontChoice,
} from '@/features/reader/services/ReaderTranslationService.ts';

interface PresetDef {
    preset: string;
    label: string;
    kind: TranslationProviderKind;
    baseUrl: string;
    model: string;
    keyHelpUrl?: string;
    keyHelpLabel?: string;
    isLocal?: boolean;
    supportsVision?: boolean;
}

const PROVIDER_PRESETS: PresetDef[] = [
    {
        preset: 'gemini',
        label: 'Google Gemini (Free / BYOK)',
        kind: 'GEMINI',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        model: 'gemini-3.5-flash-lite',
        keyHelpUrl: 'https://aistudio.google.com/apikey',
        keyHelpLabel: 'Get Free AI Studio Key',
        supportsVision: true,
    },
    {
        preset: 'openrouter',
        label: 'OpenRouter (:free Vision)',
        kind: 'OPENAI_COMPAT',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'openrouter/free',
        keyHelpUrl: 'https://openrouter.ai/keys',
        keyHelpLabel: 'Get Free OpenRouter Key',
        supportsVision: true,
    },
    {
        preset: 'groq',
        label: 'Groq (Fast Free Tier)',
        kind: 'OPENAI_COMPAT',
        baseUrl: 'https://api.groq.com/openai/v1',
        model: 'qwen/qwen3.8-27b',
        keyHelpUrl: 'https://console.groq.com/keys',
        keyHelpLabel: 'Get Free Groq Key',
        supportsVision: true,
    },
    {
        preset: 'cloudflare',
        label: 'Cloudflare Workers AI (Free 10K/day)',
        kind: 'OPENAI_COMPAT',
        baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1',
        model: '@cf/meta/llama-4-scout-17b-16e-instruct',
        supportsVision: true,
    },
    {
        preset: 'deepl',
        label: 'DeepL API (Free :fx / Pro — Local OCR)',
        kind: 'DEEPL',
        baseUrl: 'https://api-free.deepl.com/v2',
        model: 'deepl-v2',
        keyHelpUrl: 'https://www.deepl.com/pro-api',
        keyHelpLabel: 'Get Free DeepL Key',
        supportsVision: false,
    },
    {
        preset: 'ollama',
        label: 'Ollama (100% Local / Offline)',
        kind: 'OPENAI_COMPAT',
        baseUrl: 'http://localhost:11434/v1',
        model: 'qwen2.5vl:7b',
        isLocal: true,
        supportsVision: true,
    },
    {
        preset: 'lmstudio',
        label: 'LM Studio (100% Local / Offline)',
        kind: 'OPENAI_COMPAT',
        baseUrl: 'http://localhost:1234/v1',
        model: 'local-model',
        isLocal: true,
        supportsVision: true,
    },
    {
        preset: 'openai',
        label: 'OpenAI / DeepSeek / Compatible BYOK',
        kind: 'OPENAI_COMPAT',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        supportsVision: true,
    },
];

interface EditableProvider extends SaveProviderItem {
    maskedApiKey: string;
    hasApiKey: boolean;
    healthState: TranslationProviderHealthState;
    cooldownRemainingSec: number;
    lastError?: string | null;
}

const toEditable = (view: TranslationProviderPublicView): EditableProvider => ({
    id: view.id,
    name: view.name,
    preset: view.preset,
    kind: view.kind,
    baseUrl: view.baseUrl,
    model: view.model,
    apiKey: '',
    maskedApiKey: view.maskedApiKey,
    hasApiKey: view.hasApiKey,
    supportsVision: view.supportsVision,
    enabled: view.enabled,
    priority: view.priority,
    healthState: view.healthState,
    cooldownRemainingSec: view.cooldownRemainingSec,
    lastError: view.lastError,
});

const healthChipProps = (
    state: TranslationProviderHealthState,
    cooldownSec: number,
): { label: string; color: 'success' | 'warning' | 'error' | 'default' } => {
    switch (state) {
        case 'HEALTHY':
            return { label: 'Ready', color: 'success' };
        case 'COOLDOWN_MINUTE':
            return { label: `Cooldown (${cooldownSec}s)`, color: 'warning' };
        case 'EXHAUSTED_DAY':
            return { label: 'Daily quota exhausted', color: 'error' };
        case 'AUTH_ERROR':
            return { label: 'Auth error (check key)', color: 'error' };
        default:
            return { label: state, color: 'default' };
    }
};

export function LiveTranslationSettingsSection() {
    const [models, setModels] = useState<TranslationModelStatus[]>([]);
    const [providers, setProviders] = useState<EditableProvider[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testingId, setTestingId] = useState<string | null>(null);
    const [busyModelId, setBusyModelId] = useState<string | null>(null);
    const [selectedPresetToAdd, setSelectedPresetToAdd] = useState<string>('gemini');
    const [ollamaModels, setOllamaModels] = useState<OllamaModelInfo[]>([]);
    const [discoveringOllama, setDiscoveringOllama] = useState(false);
    const fontChoice = useTranslationFontChoice();
    const defaultTargetLang = useDefaultTranslationTargetLang();
    const defaultSourceLang = useDefaultTranslationSourceLang();

    const loadAll = useCallback(async () => {
        try {
            const [m, p] = await Promise.all([fetchTranslationModels(), fetchTranslationProviders()]);
            setModels(m);
            setProviders(p.map(toEditable));
        } catch (e) {
            Notifications.error('Failed to load Live Translation settings', getErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const anyDownloading = Boolean(busyModelId || models.some((m) => m.downloading));
    useEffect(() => {
        if (!anyDownloading) {
            return undefined;
        }
        const timer = window.setInterval(() => {
            void fetchTranslationModels()
                .then(setModels)
                .catch(() => {});
        }, 700);
        return () => window.clearInterval(timer);
    }, [anyDownloading]);

    const handleDownloadModel = async (modelId: string) => {
        setBusyModelId(modelId);
        try {
            const status = await downloadTranslationModel(modelId);
            setModels((prev) => prev.map((m) => (m.id === modelId ? status : m)));
            Notifications.success('Model installed');
        } catch (e) {
            Notifications.error('Failed to download model', getErrorMessage(e));
        } finally {
            setBusyModelId(null);
        }
    };

    const handleDeleteModel = async (modelId: string) => {
        setBusyModelId(modelId);
        try {
            const status = await deleteTranslationModel(modelId);
            setModels((prev) => prev.map((m) => (m.id === modelId ? status : m)));
            Notifications.info('Model removed');
        } catch (e) {
            Notifications.error('Failed to delete model', getErrorMessage(e));
        } finally {
            setBusyModelId(null);
        }
    };

    const handleAddPreset = () => {
        const presetDef = PROVIDER_PRESETS.find((p) => p.preset === selectedPresetToAdd) ?? PROVIDER_PRESETS[0];
        const nextId = `${presetDef.preset}-${Date.now().toString(36)}`;
        setProviders((prev) => [
            ...prev,
            {
                id: nextId,
                name: presetDef.label,
                preset: presetDef.preset,
                kind: presetDef.kind,
                baseUrl: presetDef.baseUrl,
                model: presetDef.model,
                apiKey: '',
                maskedApiKey: '',
                hasApiKey: false,
                supportsVision: presetDef.supportsVision ?? true,
                enabled: true,
                priority: prev.length,
                healthState: 'HEALTHY',
                cooldownRemainingSec: 0,
            },
        ]);
    };

    const handleUpdateProvider = (id: string, patch: Partial<EditableProvider>) => {
        setProviders((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    };

    const handleMoveProvider = (index: number, delta: -1 | 1) => {
        setProviders((prev) => {
            const target = index + delta;
            if (target < 0 || target >= prev.length) {
                return prev;
            }
            const copy = [...prev];
            const [item] = copy.splice(index, 1);
            copy.splice(target, 0, item);
            return copy.map((p, i) => ({ ...p, priority: i }));
        });
    };

    const handleRemoveProvider = (id: string) => {
        setProviders((prev) => prev.filter((p) => p.id !== id).map((p, i) => ({ ...p, priority: i })));
    };

    const handleSaveProviders = async () => {
        setSaving(true);
        try {
            const payload: SaveProviderItem[] = providers.map((p, idx) => ({
                id: p.id,
                name: p.name,
                preset: p.preset,
                kind: p.kind,
                baseUrl: p.baseUrl,
                model: p.model,
                apiKey: p.apiKey?.trim() ? p.apiKey.trim() : undefined,
                supportsVision: p.supportsVision,
                enabled: p.enabled,
                priority: idx,
            }));
            const saved = await saveTranslationProviders(payload);
            setProviders(saved.map(toEditable));
            Notifications.success('Translation providers saved');
        } catch (e) {
            Notifications.error('Failed to save translation providers', getErrorMessage(e));
        } finally {
            setSaving(false);
        }
    };

    const handleTestProvider = async (provider: EditableProvider) => {
        setTestingId(provider.id);
        try {
            await handleSaveProviders();
            const res = await testTranslationProvider(provider.id);
            if (res.ok) {
                Notifications.success(`${provider.name}: ${res.message} (${res.latencyMs} ms)`);
            } else {
                Notifications.error(`${provider.name} test failed`, res.message);
            }
            const refreshed = await fetchTranslationProviders();
            setProviders(refreshed.map(toEditable));
        } catch (e) {
            Notifications.error('Provider test failed', getErrorMessage(e));
        } finally {
            setTestingId(null);
        }
    };

    const handleDetectOllama = async (baseUrl: string) => {
        setDiscoveringOllama(true);
        try {
            const list = await fetchOllamaModels(baseUrl);
            setOllamaModels(list);
            if (list.length === 0) {
                Notifications.info('No local Ollama models found');
            } else {
                Notifications.success(`Found ${list.length} Ollama model(s)`);
            }
        } catch (e) {
            Notifications.error('Could not reach Ollama', getErrorMessage(e));
        } finally {
            setDiscoveringOllama(false);
        }
    };

    return (
        <Stack sx={{ gap: 1.5 }}>
            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                <TranslateIcon color="primary" />
                <Typography variant="h6">Live Manga / Manhwa Translation</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
                Detects speech bubbles locally on GPU/CPU with ONNX and renders crisp vector translations on top of
                reader pages. Hold <strong>T</strong> while reading to peek at the original page, or{' '}
                <strong>Alt + Double-Click</strong> a bubble to edit and lock terms to the series glossary.
            </Typography>

            {loading && <LinearProgress />}

            {/* 1. Local Bubble Detector & Optional OCR ONNX Models */}
            {models.map((model) => {
                const isBusy = busyModelId === model.id || model.downloading;
                return (
                    <Card key={model.id} variant="outlined">
                        <CardContent>
                            <Stack sx={{ gap: 1.25 }}>
                                <Stack
                                    sx={{
                                        flexDirection: 'row',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        gap: 1,
                                    }}
                                >
                                    <Stack
                                        sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}
                                    >
                                        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                            {model.name}
                                        </Typography>
                                        <Chip
                                            size="small"
                                            label={model.required ? 'Required' : 'Optional (Local OCR)'}
                                            variant="outlined"
                                        />
                                        {model.installed && (
                                            <Chip
                                                size="small"
                                                color="success"
                                                icon={<CheckCircleIcon />}
                                                label={`Installed (${model.executionProvider})`}
                                            />
                                        )}
                                    </Stack>
                                    <Typography variant="caption" color="text.secondary">
                                        {((model.sizeBytes || model.expectedSizeBytes) / (1024 * 1024)).toFixed(1)} MB
                                    </Typography>
                                </Stack>
                                <Typography variant="body2" color="text.secondary">
                                    {model.description}
                                </Typography>
                                {isBusy && (
                                    <Box>
                                        <LinearProgress
                                            variant={model.downloadProgress > 0 ? 'determinate' : 'indeterminate'}
                                            value={model.downloadProgress}
                                        />
                                        <Typography variant="caption" color="text.secondary">
                                            Downloading… {model.downloadProgress}%
                                        </Typography>
                                    </Box>
                                )}
                                {model.lastError && <Alert severity="error">{model.lastError}</Alert>}
                                <Stack sx={{ flexDirection: 'row', gap: 1 }}>
                                    {!model.installed ? (
                                        <Button
                                            size="small"
                                            variant="contained"
                                            startIcon={<DownloadIcon />}
                                            disabled={isBusy}
                                            onClick={() => {
                                                void handleDownloadModel(model.id);
                                            }}
                                        >
                                            {`Download (~${Math.round(model.expectedSizeBytes / (1024 * 1024))} MB)`}
                                        </Button>
                                    ) : (
                                        <Button
                                            size="small"
                                            color="error"
                                            variant="outlined"
                                            startIcon={<DeleteIcon />}
                                            disabled={isBusy}
                                            onClick={() => {
                                                void handleDeleteModel(model.id);
                                            }}
                                        >
                                            Remove Model
                                        </Button>
                                    )}
                                </Stack>
                            </Stack>
                        </CardContent>
                    </Card>
                );
            })}

            {/* 2. Provider Chain */}
            <Card variant="outlined">
                <CardContent>
                    <Stack sx={{ gap: 2 }}>
                        <Stack
                            sx={{
                                flexDirection: 'row',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 1,
                            }}
                        >
                            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                Translation Providers & Automatic Failover Chain
                            </Typography>
                            <Stack sx={{ flexDirection: 'row', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                                <Select
                                    size="small"
                                    value={selectedPresetToAdd}
                                    onChange={(e) => setSelectedPresetToAdd(e.target.value)}
                                    sx={{ minWidth: 240 }}
                                >
                                    {PROVIDER_PRESETS.map((p) => (
                                        <MenuItem key={p.preset} value={p.preset}>
                                            {p.label}
                                        </MenuItem>
                                    ))}
                                </Select>
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<AddIcon />}
                                    onClick={handleAddPreset}
                                >
                                    Add Provider
                                </Button>
                                <Button
                                    size="small"
                                    variant="contained"
                                    startIcon={<SaveIcon />}
                                    disabled={saving}
                                    onClick={() => {
                                        void handleSaveProviders();
                                    }}
                                >
                                    {saving ? 'Saving…' : 'Save Chain'}
                                </Button>
                            </Stack>
                        </Stack>

                        {providers.length === 0 && (
                            <Alert severity="info">
                                No translation providers configured yet. Add a free <strong>Google Gemini</strong>,{' '}
                                <strong>OpenRouter :free</strong>, <strong>Groq</strong>, <strong>DeepL</strong>, or
                                100% offline <strong>Ollama</strong> provider above.
                            </Alert>
                        )}

                        {providers.map((provider, idx) => {
                            const presetInfo = PROVIDER_PRESETS.find((p) => p.preset === provider.preset);
                            const chip = healthChipProps(provider.healthState, provider.cooldownRemainingSec);
                            return (
                                <Card key={provider.id} variant="outlined" sx={{ backgroundColor: 'action.hover' }}>
                                    <CardContent>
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
                                                <Stack
                                                    sx={{
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                        gap: 1,
                                                        flexWrap: 'wrap',
                                                    }}
                                                >
                                                    <Chip size="small" label={`#${idx + 1}`} variant="outlined" />
                                                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                                                        {provider.name}
                                                    </Typography>
                                                    <Chip size="small" color={chip.color} label={chip.label} />
                                                    {presetInfo?.keyHelpUrl && (
                                                        <Link
                                                            href={presetInfo.keyHelpUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            variant="caption"
                                                        >
                                                            {presetInfo.keyHelpLabel}
                                                        </Link>
                                                    )}
                                                </Stack>
                                                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                                                    <Switch
                                                        size="small"
                                                        checked={provider.enabled}
                                                        onChange={(_, checked) =>
                                                            handleUpdateProvider(provider.id, { enabled: checked })
                                                        }
                                                    />
                                                    <IconButton
                                                        size="small"
                                                        disabled={idx === 0}
                                                        onClick={() => handleMoveProvider(idx, -1)}
                                                    >
                                                        <ArrowUpwardIcon fontSize="small" />
                                                    </IconButton>
                                                    <IconButton
                                                        size="small"
                                                        disabled={idx === providers.length - 1}
                                                        onClick={() => handleMoveProvider(idx, 1)}
                                                    >
                                                        <ArrowDownwardIcon fontSize="small" />
                                                    </IconButton>
                                                    <Button
                                                        size="small"
                                                        variant="outlined"
                                                        startIcon={<PlayArrowIcon />}
                                                        disabled={testingId === provider.id}
                                                        onClick={() => {
                                                            void handleTestProvider(provider);
                                                        }}
                                                    >
                                                        {testingId === provider.id ? 'Testing…' : 'Test'}
                                                    </Button>
                                                    <IconButton
                                                        size="small"
                                                        color="error"
                                                        onClick={() => handleRemoveProvider(provider.id)}
                                                    >
                                                        <DeleteIcon fontSize="small" />
                                                    </IconButton>
                                                </Stack>
                                            </Stack>

                                            <Stack sx={{ flexDirection: { xs: 'column', sm: 'row' }, gap: 1.25 }}>
                                                {provider.kind !== 'DEEPL' && (
                                                    <TextField
                                                        size="small"
                                                        label="Model"
                                                        value={provider.model}
                                                        onChange={(e) =>
                                                            handleUpdateProvider(provider.id, { model: e.target.value })
                                                        }
                                                        fullWidth
                                                    />
                                                )}
                                                {!presetInfo?.isLocal && (
                                                    <TextField
                                                        size="small"
                                                        type="password"
                                                        label={
                                                            provider.hasApiKey
                                                                ? `API Key (saved: ${provider.maskedApiKey})`
                                                                : 'API Key'
                                                        }
                                                        placeholder={
                                                            provider.hasApiKey
                                                                ? 'Leave blank to keep saved key'
                                                                : 'Paste API key…'
                                                        }
                                                        value={provider.apiKey ?? ''}
                                                        onChange={(e) =>
                                                            handleUpdateProvider(provider.id, {
                                                                apiKey: e.target.value,
                                                            })
                                                        }
                                                        fullWidth
                                                    />
                                                )}
                                                <TextField
                                                    size="small"
                                                    label="Base URL"
                                                    value={provider.baseUrl}
                                                    title="API sunucu adresi — varsayılanı değiştirmenize gerek yok; yalnızca Ollama/LM Studio veya özel proxy için düzenleyin"
                                                    helperText="API sunucu adresi — varsayılanı değiştirmenize gerek yok; yalnızca Ollama/LM Studio veya özel proxy için düzenleyin"
                                                    onChange={(e) =>
                                                        handleUpdateProvider(provider.id, { baseUrl: e.target.value })
                                                    }
                                                    fullWidth
                                                />
                                            </Stack>

                                            <Stack
                                                sx={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    flexWrap: 'wrap',
                                                    gap: 1,
                                                }}
                                            >
                                                <FormControlLabel
                                                    control={
                                                        <Switch
                                                            size="small"
                                                            checked={provider.supportsVision}
                                                            disabled={provider.kind === 'DEEPL'}
                                                            onChange={(_, checked) =>
                                                                handleUpdateProvider(provider.id, {
                                                                    supportsVision: checked,
                                                                })
                                                            }
                                                        />
                                                    }
                                                    label={
                                                        <Typography variant="caption" color="text.secondary">
                                                            {provider.supportsVision
                                                                ? 'Vision Mode (Direct Bubble Collage)'
                                                                : 'Text-Only Mode (Uses Local ONNX OCR)'}
                                                        </Typography>
                                                    }
                                                />
                                                {provider.preset === 'ollama' && (
                                                    <Button
                                                        size="small"
                                                        variant="text"
                                                        startIcon={<RefreshIcon />}
                                                        disabled={discoveringOllama}
                                                        onClick={() => {
                                                            void handleDetectOllama(provider.baseUrl);
                                                        }}
                                                    >
                                                        {discoveringOllama
                                                            ? 'Scanning Ollama…'
                                                            : 'Detect Ollama Models'}
                                                    </Button>
                                                )}
                                            </Stack>

                                            {provider.preset === 'ollama' && ollamaModels.length > 0 && (
                                                <Stack sx={{ flexDirection: 'row', gap: 0.75, flexWrap: 'wrap' }}>
                                                    {ollamaModels.map((om) => (
                                                        <Chip
                                                            key={om.name}
                                                            size="small"
                                                            clickable
                                                            color={provider.model === om.name ? 'primary' : 'default'}
                                                            label={om.name}
                                                            onClick={() =>
                                                                handleUpdateProvider(provider.id, { model: om.name })
                                                            }
                                                        />
                                                    ))}
                                                </Stack>
                                            )}

                                            {provider.lastError && (
                                                <Typography variant="caption" color="error">
                                                    Last error: {provider.lastError}
                                                </Typography>
                                            )}
                                        </Stack>
                                    </CardContent>
                                </Card>
                            );
                        })}
                    </Stack>
                </CardContent>
            </Card>

            {/* 3. Default Target & Source Languages */}
            <Card variant="outlined">
                <CardContent>
                    <Stack sx={{ gap: 1.5 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                            Default Translation Languages (Target & Source)
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            Used automatically for all manga/manhwa unless overridden per series in the Reader sidebar.
                        </Typography>
                        <Stack sx={{ flexDirection: { xs: 'column', sm: 'row' }, gap: 2 }}>
                            <Stack sx={{ gap: 0.5, flex: 1 }}>
                                <Typography variant="caption" color="text.secondary">
                                    Target Language (Çevrilecek Dil)
                                </Typography>
                                <Select
                                    size="small"
                                    value={defaultTargetLang}
                                    onChange={(e) => setDefaultTranslationTargetLang(e.target.value)}
                                    fullWidth
                                >
                                    {TRANSLATION_TARGET_LANGUAGES.map((lang) => (
                                        <MenuItem key={lang.code} value={lang.code}>
                                            {lang.label}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </Stack>
                            <Stack sx={{ gap: 0.5, flex: 1 }}>
                                <Typography variant="caption" color="text.secondary">
                                    Source Language (Kaynak Dil)
                                </Typography>
                                <Select
                                    size="small"
                                    value={defaultSourceLang}
                                    onChange={(e) => setDefaultTranslationSourceLang(e.target.value)}
                                    fullWidth
                                >
                                    {TRANSLATION_SOURCE_LANGUAGES.map((lang) => (
                                        <MenuItem key={lang.code} value={lang.code}>
                                            {lang.label}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </Stack>
                        </Stack>
                    </Stack>
                </CardContent>
            </Card>

            {/* 4. Typography & Preview */}
            <Card variant="outlined">
                <CardContent>
                    <Stack sx={{ gap: 1.5 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                            Comic Bubble Font (Turkish / Latin / Cyrillic)
                        </Typography>
                        <Stack
                            sx={{
                                flexDirection: { xs: 'column', sm: 'row' },
                                gap: 2,
                                alignItems: { sm: 'center' },
                            }}
                        >
                            <Select
                                size="small"
                                value={fontChoice}
                                onChange={(e) => setTranslationFontChoice(e.target.value as TranslationFontChoice)}
                                sx={{ minWidth: 280 }}
                            >
                                {(Object.keys(TRANSLATION_FONT_STACKS) as TranslationFontChoice[]).map((key) => (
                                    <MenuItem key={key} value={key}>
                                        {TRANSLATION_FONT_STACKS[key].label}
                                    </MenuItem>
                                ))}
                            </Select>
                            <Box
                                sx={{
                                    px: 2.5,
                                    py: 1.25,
                                    borderRadius: '20px',
                                    backgroundColor: '#FFFFFF',
                                    color: '#111111',
                                    border: '2px solid #111111',
                                    fontFamily: TRANSLATION_FONT_STACKS[fontChoice].css,
                                    fontWeight: 600,
                                    fontSize: '0.95rem',
                                    textAlign: 'center',
                                }}
                            >
                                Abi, dikkat et! Bu geçit çok tehlikeli — ğüşiöçİĞÜŞÖÇ!
                            </Box>
                        </Stack>
                    </Stack>
                </CardContent>
            </Card>
        </Stack>
    );
}
