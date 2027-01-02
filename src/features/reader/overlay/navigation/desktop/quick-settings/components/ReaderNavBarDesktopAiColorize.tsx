/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useRef, useState } from 'react';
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
import ColorLensIcon from '@mui/icons-material/ColorLens';
import TuneIcon from '@mui/icons-material/Tune';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { useReaderSettingsStore } from '@/features/reader/stores/ReaderStore.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { AiModelEntryPayload } from '@/lib/graphql/generated/graphql-base.types.ts';
import { AiModelKind } from '@/lib/graphql/generated/graphql-base.types.ts';
import {
    cancelAllAiColorizeJobs,
    getActiveColorizeModelId,
    setActiveColorizeModelId,
} from '@/features/reader/services/ReaderAiColorizeService.ts';
import { useHiddenReaderAiModels } from '@/features/reader/services/ReaderAiPreferences.ts';

const COLORIZE_MODEL_ORDER: Array<{ id: string; label: string }> = [
    { id: 'manga-color-v2-int8', label: 'Colorizer INT8 (Fastest)' },
    { id: 'manga-color-v2-fp16', label: 'Colorizer FP16 (Vivid)' },
    { id: 'ddcolor-tiny', label: 'DDColor Tiny (Balanced)' },
    { id: 'colorunet-manga-61m', label: 'ColorUNet 61M (Pastel)' },
    { id: 'manga-light-v6', label: 'Manga Light V6 (High)' },
];

export const ReaderNavBarDesktopAiColorize = () => {
    const { t } = useLingui();
    const navigate = useNavigate();
    const aiColorizeEnabled = useReaderSettingsStore('aiColorizeEnabled');

    const [setupDialogOpen, setSetupDialogOpen] = useState(false);
    const [colorizeModels, setColorizeModels] = useState<AiModelEntryPayload[]>([]);
    const [selectedModelId, setSelectedModelId] = useState<string>(
        () => getActiveColorizeModelId() || 'manga-light-v6',
    );
    const hiddenReaderModels = useHiddenReaderAiModels();
    const userSelectedModelRef = useRef<string | null>(null);
    const mutationSeqRef = useRef(0);

    useEffect(() => {
        let cancelled = false;
        const req = requestManager.getAiCatalog(false);
        void req.response
            .then((resp) => {
                if (cancelled) {
                    return;
                }
                const catalog = resp.data?.aiCatalog;
                if (!catalog) {
                    return;
                }
                const models = catalog.models.filter((m) => m.kind === AiModelKind.Colorize);
                setColorizeModels(models);
                if (userSelectedModelRef.current === null) {
                    const activeId =
                        catalog.activeColorizeModelId || models.find((m) => m.installed)?.id || 'manga-light-v6';
                    setSelectedModelId(activeId);
                    setActiveColorizeModelId(activeId, false);
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
            req.abortRequest();
        };
    }, []);

    const installedMap = new Map(colorizeModels.map((m) => [m.id, m.installed]));
    const hasInstalledModel = colorizeModels.some((m) => m.installed);
    const activeModel = colorizeModels.find((m) => m.id === selectedModelId && m.installed) ?? null;
    const isActive = aiColorizeEnabled.value;

    const installedItems = COLORIZE_MODEL_ORDER.filter((item) => Boolean(installedMap.get(item.id)));
    const checkedInstalledItems = installedItems.filter((item) => !hiddenReaderModels.has(item.id));
    let dropdownItems = checkedInstalledItems;
    if (dropdownItems.length === 0) {
        const currentInstalled = installedItems.filter((item) => item.id === selectedModelId);
        dropdownItems = currentInstalled.length > 0 ? currentInstalled : installedItems.slice(0, 1);
    }
    const effectiveSelectValue = dropdownItems.some((item) => item.id === selectedModelId)
        ? selectedModelId
        : (dropdownItems[0]?.id ?? '');

    useEffect(() => {
        if (colorizeModels.length > 0 && effectiveSelectValue && effectiveSelectValue !== selectedModelId) {
            setSelectedModelId(effectiveSelectValue);
            setActiveColorizeModelId(effectiveSelectValue, false);
            void requestManager.setActiveAiModel(effectiveSelectValue).response.catch(() => {});
        }
    }, [colorizeModels.length, effectiveSelectValue, selectedModelId]);

    const handleToggleClick = () => {
        if (isActive) {
            cancelAllAiColorizeJobs();
            ReaderService.updateSetting('aiColorizeEnabled', false, true);
            return;
        }
        if (hasInstalledModel) {
            ReaderService.updateSetting('aiColorizeEnabled', true, true);
            return;
        }
        setSetupDialogOpen(true);
    };

    const handleModelChange = (nextModelId: string) => {
        const seq = mutationSeqRef.current + 1;
        mutationSeqRef.current = seq;
        userSelectedModelRef.current = nextModelId;
        setSelectedModelId(nextModelId);
        setActiveColorizeModelId(nextModelId);
        void requestManager
            .setActiveAiModel(nextModelId)
            .response.then((resp) => {
                if (seq !== mutationSeqRef.current) {
                    return;
                }
                if (resp.data?.setActiveAiModel.catalog) {
                    setColorizeModels(
                        resp.data.setActiveAiModel.catalog.models.filter((m) => m.kind === AiModelKind.Colorize),
                    );
                }
            })
            .catch(() => {});
    };

    const handleOpenAiSettings = () => {
        setSetupDialogOpen(false);
        navigate(AppRoutes.settings.children.ai.path);
    };

    return (
        <>
            <Stack sx={{ flexDirection: 'row', gap: 0.75, alignItems: 'center' }}>
                <CustomTooltip
                    title={
                        activeModel
                            ? `${t`AI Colorize`} — ${activeModel.name}`
                            : t`Colorize B&W manga pages locally with AI`
                    }
                >
                    <Button
                        sx={{ justifyContent: 'start', textTransform: 'unset', flexGrow: 1, minWidth: 0 }}
                        size="large"
                        onClick={handleToggleClick}
                        color={isActive ? 'secondary' : 'primary'}
                        variant="contained"
                        startIcon={<ColorLensIcon />}
                    >
                        {t`AI Colorize`}
                    </Button>
                </CustomTooltip>

                <Select
                    size="small"
                    value={effectiveSelectValue}
                    disabled={dropdownItems.length === 0}
                    displayEmpty
                    onChange={(e) => handleModelChange(e.target.value)}
                    aria-label={t`AI Colorize model`}
                    sx={{ width: 122, '& .MuiSelect-select': { fontSize: '0.78rem', py: 0.75 } }}
                >
                    {dropdownItems.length === 0 ? (
                        <MenuItem value="" disabled>
                            No models
                        </MenuItem>
                    ) : (
                        dropdownItems.map((item) => (
                            <MenuItem key={item.id} value={item.id}>
                                {item.label}
                            </MenuItem>
                        ))
                    )}
                </Select>

                <CustomTooltip title={t`Manage AI models & GPU compatibility`}>
                    <IconButton
                        size="small"
                        onClick={handleOpenAiSettings}
                        aria-label={t`Manage AI models & GPU compatibility`}
                        sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
                    >
                        <TuneIcon fontSize="small" />
                    </IconButton>
                </CustomTooltip>
            </Stack>

            <Dialog open={setupDialogOpen} onClose={() => setSetupDialogOpen(false)} fullWidth maxWidth="xs">
                <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <ColorLensIcon color="secondary" />
                    <span>{t`AI Manga Colorization`}</span>
                </DialogTitle>
                <DialogContent dividers>
                    <Stack sx={{ gap: 1.5 }}>
                        <Alert severity="info" variant="outlined">
                            {t`No AI colorization model is installed yet.`}
                        </Alert>
                        <Typography variant="body2" color="text.secondary">
                            {t`Open Settings → AI to see which colorization models your GPU can run smoothly and download the one that fits your PC (Mini 32 MB, Balanced 62 MB, or Cover-Referenced 122 MB).`}
                        </Typography>
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setSetupDialogOpen(false)}>{t`Cancel`}</Button>
                    <Button variant="contained" color="secondary" onClick={handleOpenAiSettings}>
                        {t`Open Settings → AI`}
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    );
};
