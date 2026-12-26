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
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import RefreshIcon from '@mui/icons-material/Refresh';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import TuneIcon from '@mui/icons-material/Tune';
import VisibilityIcon from '@mui/icons-material/Visibility';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { useReaderChaptersStore, useReaderSettingsStore } from '@/features/reader/stores/ReaderStore.ts';
import {
    cancelAllClientOcrJobs,
    clearChapterOcrCache,
    fetchOcrModels,
    OCR_LANGUAGES,
    useDefaultOcrLang,
} from '@/features/reader/services/ReaderOcrService.ts';

export const ReaderNavBarDesktopOcr = () => {
    const navigate = useNavigate();
    const aiOcrEnabled = useReaderSettingsStore('aiOcrEnabled');
    const aiOcrLang = useReaderSettingsStore('aiOcrLang');
    const aiOcrVisibleMode = useReaderSettingsStore('aiOcrVisibleMode');
    const defaultLang = useDefaultOcrLang();
    const currentChapterId = useReaderChaptersStore((state) => state.currentChapter?.id);

    const effectiveLang = aiOcrLang.value || defaultLang || 'en';
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [modelsReady, setModelsReady] = useState<boolean | null>(null);
    const [englishModelMissing, setEnglishModelMissing] = useState(false);

    useEffect(() => {
        if (!aiOcrEnabled.value) {
            return;
        }
        let cancelled = false;
        void fetchOcrModels()
            .then((models) => {
                if (cancelled) {
                    return;
                }
                const detectorOk = models.some((m) => m.id === 'comic-text-detector' && m.installed);
                const recOk = models.some((m) => m.id.startsWith('pp-ocr-') && m.installed);
                const enOk = models.some((m) => m.id === 'pp-ocr-en' && m.installed);
                setModelsReady(detectorOk && recOk);
                setEnglishModelMissing(recOk && !enOk && (effectiveLang === 'en' || effectiveLang === 'auto'));
            })
            .catch(() => {
                // ignore transient network errors
            });
        return () => {
            cancelled = true;
        };
    }, [aiOcrEnabled.value, effectiveLang]);

    const handleToggle = () => {
        const next = !aiOcrEnabled.value;
        if (!next) {
            cancelAllClientOcrJobs();
        }
        ReaderService.updateSetting('aiOcrEnabled', next, true);
    };

    const handleClearChapterCache = async () => {
        if (!currentChapterId) {
            return;
        }
        try {
            await clearChapterOcrCache(currentChapterId);
            Notifications.success('Chapter OCR cache cleared — scanning again');
        } catch {
            Notifications.error('Failed to clear chapter OCR cache');
        }
    };

    return (
        <>
            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                <Button
                    fullWidth
                    size="large"
                    variant={aiOcrEnabled.value ? 'contained' : 'outlined'}
                    color={aiOcrEnabled.value ? 'primary' : 'inherit'}
                    startIcon={<TextFieldsIcon />}
                    onClick={handleToggle}
                    sx={{ justifyContent: 'start', textTransform: 'none', minWidth: 0 }}
                >
                    <Typography variant="body2" noWrap sx={{ fontWeight: aiOcrEnabled.value ? 700 : 500 }}>
                        {aiOcrEnabled.value ? 'Selectable Text: ON' : 'Selectable Text'}
                    </Typography>
                </Button>
                <CustomTooltip title="OCR text layer settings">
                    <IconButton size="small" onClick={() => setSettingsOpen(true)}>
                        <TuneIcon fontSize="small" />
                    </IconButton>
                </CustomTooltip>
            </Stack>

            {aiOcrEnabled.value && (
                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5, pl: 0.5 }}>
                    <Select
                        size="small"
                        value={effectiveLang}
                        onChange={(e) => ReaderService.updateSetting('aiOcrLang', String(e.target.value), true)}
                        sx={{ minWidth: 110, fontSize: 12, height: 30, flex: 1 }}
                    >
                        {OCR_LANGUAGES.map((l) => (
                            <MenuItem key={l.code} value={l.code} sx={{ fontSize: 12 }}>
                                {l.label}
                            </MenuItem>
                        ))}
                    </Select>
                    <CustomTooltip
                        title={
                            aiOcrVisibleMode.value
                                ? 'Switch back to transparent selectable text'
                                : 'Show solid text overlay so browser "Translate page" translates the whole chapter'
                        }
                    >
                        <IconButton
                            size="small"
                            color={aiOcrVisibleMode.value ? 'primary' : 'default'}
                            onClick={() =>
                                ReaderService.updateSetting('aiOcrVisibleMode', !aiOcrVisibleMode.value, true)
                            }
                        >
                            <VisibilityIcon fontSize="small" />
                        </IconButton>
                    </CustomTooltip>
                    <CustomTooltip title="Re-scan current chapter">
                        <span>
                            <IconButton
                                size="small"
                                disabled={!currentChapterId}
                                onClick={() => void handleClearChapterCache()}
                            >
                                <RefreshIcon fontSize="small" />
                            </IconButton>
                        </span>
                    </CustomTooltip>
                </Stack>
            )}

            {aiOcrEnabled.value && modelsReady === false && (
                <Alert
                    severity="warning"
                    sx={{ py: 0.25, px: 1, fontSize: 11 }}
                    action={
                        <Button
                            size="small"
                            color="inherit"
                            onClick={() => navigate(`${AppRoutes.settings.children.ai.path}#ocr`)}
                        >
                            Setup
                        </Button>
                    }
                >
                    Download OCR models first
                </Alert>
            )}

            {aiOcrEnabled.value && modelsReady !== false && englishModelMissing && (
                <Alert
                    severity="info"
                    sx={{ py: 0.25, px: 1, fontSize: 11 }}
                    action={
                        <Button
                            size="small"
                            color="inherit"
                            onClick={() => navigate(`${AppRoutes.settings.children.ai.path}#ocr`)}
                        >
                            Get EN
                        </Button>
                    }
                >
                    Download PP-OCRv5 English (7.8 MB) for accurate English selection
                </Alert>
            )}

            <Dialog open={settingsOpen} onClose={() => setSettingsOpen(false)} maxWidth="xs" fullWidth>
                <DialogTitle>Selectable Text (OCR)</DialogTitle>
                <DialogContent dividers>
                    <Stack sx={{ gap: 2 }}>
                        <Typography variant="body2" color="text.secondary">
                            Highlight any speech bubble in your browser just like regular web text to trigger DeepL,
                            Google Translate, or dictionary extensions.
                        </Typography>
                        <FormControlLabel
                            control={
                                <Switch
                                    checked={aiOcrVisibleMode.value}
                                    onChange={(e) =>
                                        ReaderService.updateSetting('aiOcrVisibleMode', e.target.checked, true)
                                    }
                                />
                            }
                            label="Visible text mode (for browser Translate page)"
                        />
                        <Stack sx={{ gap: 0.5 }}>
                            <Typography variant="caption" color="text.secondary">
                                OCR recognition language
                            </Typography>
                            <Select
                                size="small"
                                fullWidth
                                value={effectiveLang}
                                onChange={(e) => ReaderService.updateSetting('aiOcrLang', String(e.target.value), true)}
                            >
                                {OCR_LANGUAGES.map((l) => (
                                    <MenuItem key={l.code} value={l.code}>
                                        {l.label}
                                    </MenuItem>
                                ))}
                            </Select>
                        </Stack>
                        <Button
                            variant="outlined"
                            fullWidth
                            onClick={() => {
                                setSettingsOpen(false);
                                navigate(`${AppRoutes.settings.children.ai.path}#ocr`);
                            }}
                        >
                            Manage OCR Models
                        </Button>
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setSettingsOpen(false)}>Close</Button>
                </DialogActions>
            </Dialog>
        </>
    );
};
