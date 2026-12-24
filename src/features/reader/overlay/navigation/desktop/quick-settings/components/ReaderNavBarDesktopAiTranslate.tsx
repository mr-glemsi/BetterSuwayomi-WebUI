/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import EditIcon from '@mui/icons-material/Edit';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import RefreshIcon from '@mui/icons-material/Refresh';
import TranslateIcon from '@mui/icons-material/Translate';
import TuneIcon from '@mui/icons-material/Tune';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import {
    useReaderChaptersStore,
    useReaderSettingsStore,
    useReaderStore,
} from '@/features/reader/stores/ReaderStore.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import {
    cancelAllClientTranslationJobs,
    clearChapterTranslationCache,
    fetchTranslationModels,
    fetchTranslationProviders,
    setTranslationEditMode,
    TRANSLATION_SOURCE_LANGUAGES,
    TRANSLATION_TARGET_LANGUAGES,
    useDefaultTranslationSourceLang,
    useDefaultTranslationTargetLang,
    useTranslationEditMode,
} from '@/features/reader/services/ReaderTranslationService.ts';
import { SeriesGlossaryModal } from '@/features/reader/viewer/components/SeriesGlossaryModal.tsx';

export const ReaderNavBarDesktopAiTranslate = () => {
    const navigate = useNavigate();
    const aiTranslateEnabled = useReaderSettingsStore('aiTranslateEnabled');
    const aiTranslateTargetLang = useReaderSettingsStore('aiTranslateTargetLang');
    const aiTranslateSourceLang = useReaderSettingsStore('aiTranslateSourceLang');
    const defaultTargetLang = useDefaultTranslationTargetLang();
    const defaultSourceLang = useDefaultTranslationSourceLang();
    const effectiveTargetLang = aiTranslateTargetLang.value || defaultTargetLang || 'tr';
    const effectiveSourceLang = aiTranslateSourceLang.value || defaultSourceLang || 'auto';
    const currentMangaId = useReaderStore((state) => state.manga?.id);
    const currentChapterId = useReaderChaptersStore((state) => state.currentChapter?.id);
    const editMode = useTranslationEditMode();

    const [setupDialogOpen, setSetupDialogOpen] = useState(false);
    const [glossaryOpen, setGlossaryOpen] = useState(false);
    const [detectorInstalled, setDetectorInstalled] = useState<boolean | null>(null);
    const [hasEnabledProvider, setHasEnabledProvider] = useState<boolean | null>(null);

    useEffect(() => {
        let cancelled = false;
        void Promise.all([fetchTranslationModels(), fetchTranslationProviders()])
            .then(([models, providers]) => {
                if (cancelled) {
                    return;
                }
                setDetectorInstalled(models.some((m) => m.required && m.installed));
                setHasEnabledProvider(providers.some((p) => p.enabled && p.supportsVision));
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, []);

    const isActive = aiTranslateEnabled.value;

    const handleToggleClick = () => {
        if (isActive) {
            cancelAllClientTranslationJobs();
            setTranslationEditMode(false);
            ReaderService.updateSetting('aiTranslateEnabled', false, true);
            return;
        }
        if (detectorInstalled === false || hasEnabledProvider === false) {
            setSetupDialogOpen(true);
            return;
        }
        ReaderService.updateSetting('aiTranslateEnabled', true, true);
    };

    const handleRetranslateChapter = async () => {
        if (!currentChapterId) {
            return;
        }
        try {
            cancelAllClientTranslationJobs();
            await clearChapterTranslationCache(currentChapterId);
            Notifications.info('Chapter translation cache cleared — re-translating');
        } catch {
            Notifications.error('Failed to clear chapter translation cache');
        }
    };

    const handleOpenAiSettings = () => {
        setSetupDialogOpen(false);
        navigate(AppRoutes.settings.children.ai.path);
    };

    return (
        <>
            <Stack sx={{ gap: 0.75 }}>
                <Stack sx={{ flexDirection: 'row', gap: 0.75, alignItems: 'center' }}>
                    <CustomTooltip title="Live AI Translation (hold T to peek original, Alt+Double-Click bubble to edit)">
                        <Button
                            onClick={handleToggleClick}
                            size="large"
                            sx={{ flex: 1, justifyContent: 'start', textTransform: 'none' }}
                            variant={isActive ? 'contained' : 'outlined'}
                            color={isActive ? 'primary' : 'inherit'}
                            startIcon={<TranslateIcon />}
                        >
                            {isActive ? 'Live Translate: ON' : 'Live Translate'}
                        </Button>
                    </CustomTooltip>
                    {isActive && currentChapterId && (
                        <CustomTooltip title="Re-translate this chapter">
                            <IconButton
                                size="small"
                                onClick={() => {
                                    void handleRetranslateChapter();
                                }}
                                aria-label="Re-translate chapter"
                            >
                                <RefreshIcon fontSize="small" />
                            </IconButton>
                        </CustomTooltip>
                    )}
                    <CustomTooltip title="Live Translation Settings">
                        <IconButton size="small" onClick={handleOpenAiSettings} aria-label="Live Translation Settings">
                            <TuneIcon fontSize="small" />
                        </IconButton>
                    </CustomTooltip>
                </Stack>

                {isActive && (
                    <>
                        <Stack sx={{ flexDirection: 'row', gap: 0.75 }}>
                            <Select
                                size="small"
                                fullWidth
                                value={effectiveSourceLang}
                                onChange={(e) =>
                                    ReaderService.updateSetting('aiTranslateSourceLang', e.target.value, true)
                                }
                            >
                                {TRANSLATION_SOURCE_LANGUAGES.map((lang) => (
                                    <MenuItem key={lang.code} value={lang.code}>
                                        {lang.label}
                                    </MenuItem>
                                ))}
                            </Select>
                            <Select
                                size="small"
                                fullWidth
                                value={effectiveTargetLang}
                                onChange={(e) =>
                                    ReaderService.updateSetting('aiTranslateTargetLang', e.target.value, true)
                                }
                            >
                                {TRANSLATION_TARGET_LANGUAGES.map((lang) => (
                                    <MenuItem key={lang.code} value={lang.code}>
                                        {lang.label}
                                    </MenuItem>
                                ))}
                            </Select>
                        </Stack>
                        <Stack sx={{ flexDirection: 'row', gap: 0.75 }}>
                            <Button
                                size="small"
                                variant={editMode ? 'contained' : 'outlined'}
                                color={editMode ? 'secondary' : 'inherit'}
                                startIcon={<EditIcon fontSize="small" />}
                                onClick={() => setTranslationEditMode(!editMode)}
                                sx={{ flex: 1, textTransform: 'none' }}
                            >
                                {editMode ? 'Editing Bubbles' : 'Edit Bubbles'}
                            </Button>
                            {currentMangaId && (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<MenuBookIcon fontSize="small" />}
                                    onClick={() => setGlossaryOpen(true)}
                                    sx={{ flex: 1, textTransform: 'none' }}
                                >
                                    Glossary
                                </Button>
                            )}
                        </Stack>
                    </>
                )}
            </Stack>

            {currentMangaId && (
                <SeriesGlossaryModal
                    open={glossaryOpen}
                    onClose={() => setGlossaryOpen(false)}
                    mangaId={currentMangaId}
                    targetLang={effectiveTargetLang}
                />
            )}

            <Dialog open={setupDialogOpen} onClose={() => setSetupDialogOpen(false)} maxWidth="xs" fullWidth>
                <DialogTitle>Live Translation Setup</DialogTitle>
                <DialogContent>
                    <Stack sx={{ gap: 1.5, pt: 0.5 }}>
                        {!detectorInstalled && (
                            <Alert severity="warning">
                                Local <strong>Comic Text Detector (ONNX ~90 MB)</strong> is not downloaded yet.
                            </Alert>
                        )}
                        {!hasEnabledProvider && (
                            <Alert severity="info">
                                Add at least one Vision AI provider (free <strong>Gemini</strong>,{' '}
                                <strong>OpenRouter :free</strong>, <strong>Groq</strong>, or local{' '}
                                <strong>Ollama</strong>) in AI Settings.
                            </Alert>
                        )}
                        <Typography variant="body2" color="text.secondary">
                            Once configured, speech bubbles are detected locally and translated automatically while you
                            read.
                        </Typography>
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setSetupDialogOpen(false)}>Cancel</Button>
                    <Button variant="contained" onClick={handleOpenAiSettings}>
                        Open AI Settings
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    );
};
