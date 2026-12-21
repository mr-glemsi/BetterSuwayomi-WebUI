/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useRef, useState } from 'react';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import TuneIcon from '@mui/icons-material/Tune';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { useReaderSettingsStore } from '@/features/reader/stores/ReaderStore.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { AiCatalogPayload, AiModelEntryPayload } from '@/lib/graphql/generated/graphql-base.types.ts';
import { AiModelKind } from '@/lib/graphql/generated/graphql-base.types.ts';
import { ReaderAiUpscaleDialog } from '@/features/reader/overlay/navigation/desktop/quick-settings/components/ReaderAiUpscaleDialog.tsx';
import {
    cancelAllAiUpscaleJobs,
    getActiveUpscaleModelId,
    setActiveUpscaleModelId,
} from '@/features/reader/services/ReaderAiUpscaleService.ts';
import { useHiddenReaderAiModels } from '@/features/reader/services/ReaderAiPreferences.ts';

const UPSCALE_MODEL_ORDER: Array<{ id: string; label: string }> = [
    { id: 'janai-v3-span-2x', label: 'JaNai SPAN 2x (Fastest)' },
    { id: 'waifu2x-cunet-2x', label: 'Waifu2x 2x (Fast)' },
    { id: 'janai-v3-fdat-denoise-2x', label: 'JaNai Denoise 2x (Balanced)' },
    { id: 'janai-v3-fdat-detail-2x', label: 'JaNai Detail 2x (High)' },
    { id: 'animesharp-v3-2x', label: 'AnimeSharp V3 2x (Crisp)' },
];

const enableAiUpscaleFromDialog = () => {
    ReaderService.updateSetting('aiUpscaleEnabled', true, true);
};

export const ReaderNavBarDesktopAiUpscale = () => {
    const { t } = useLingui();
    const aiUpscaleEnabled = useReaderSettingsStore('aiUpscaleEnabled');

    const [dialogOpen, setDialogOpen] = useState(false);
    const [catalog, setCatalog] = useState<AiCatalogPayload | null>(null);
    const [upscaleModels, setUpscaleModels] = useState<AiModelEntryPayload[]>([]);
    const [selectedModelId, setSelectedModelId] = useState<string>(
        () => getActiveUpscaleModelId() || 'janai-v3-fdat-denoise-2x',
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
                const nextCatalog = resp.data?.aiCatalog;
                if (!nextCatalog) {
                    return;
                }
                setCatalog(nextCatalog);
                const models = nextCatalog.models.filter((m) => m.kind === AiModelKind.Upscale);
                setUpscaleModels(models);
                if (userSelectedModelRef.current === null) {
                    const activeId =
                        nextCatalog.activeUpscaleModelId ||
                        models.find((m) => m.installed)?.id ||
                        'janai-v3-fdat-denoise-2x';
                    setSelectedModelId(activeId);
                    setActiveUpscaleModelId(activeId, false);
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
            req.abortRequest();
        };
    }, []);

    const installedMap = new Map(upscaleModels.map((m) => [m.id, m.installed]));
    const anyInstalled = upscaleModels.some((m) => m.installed);
    const isActive = aiUpscaleEnabled.value;

    const installedItems = UPSCALE_MODEL_ORDER.filter((item) => Boolean(installedMap.get(item.id)));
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
        if (catalog && effectiveSelectValue && effectiveSelectValue !== selectedModelId) {
            setSelectedModelId(effectiveSelectValue);
            setActiveUpscaleModelId(effectiveSelectValue, false);
            void requestManager.setActiveAiModel(effectiveSelectValue).response.catch(() => {});
        }
    }, [catalog, effectiveSelectValue, selectedModelId]);

    const handleToggleClick = () => {
        if (isActive) {
            cancelAllAiUpscaleJobs(true);
            ReaderService.updateSetting('aiUpscaleEnabled', false, true);
            return;
        }
        if (anyInstalled) {
            ReaderService.updateSetting('aiUpscaleEnabled', true, true);
            return;
        }
        setDialogOpen(true);
    };

    const handleModelChange = (nextModelId: string) => {
        const seq = mutationSeqRef.current + 1;
        mutationSeqRef.current = seq;
        userSelectedModelRef.current = nextModelId;
        setSelectedModelId(nextModelId);
        setActiveUpscaleModelId(nextModelId);
        void requestManager
            .setActiveAiModel(nextModelId)
            .response.then((resp) => {
                if (seq !== mutationSeqRef.current) {
                    return;
                }
                if (resp.data?.setActiveAiModel.catalog) {
                    setCatalog(resp.data.setActiveAiModel.catalog);
                    setUpscaleModels(
                        resp.data.setActiveAiModel.catalog.models.filter((m) => m.kind === AiModelKind.Upscale),
                    );
                }
            })
            .catch(() => {});
    };

    return (
        <>
            <Stack sx={{ flexDirection: 'row', gap: 0.75, alignItems: 'center' }}>
                <Button
                    sx={{ justifyContent: 'start', textTransform: 'unset', flexGrow: 1, minWidth: 0 }}
                    size="large"
                    onClick={handleToggleClick}
                    color={isActive ? 'secondary' : 'primary'}
                    variant="contained"
                    startIcon={<AutoAwesomeIcon />}
                >
                    {t`AI Upscale`}
                </Button>

                <Select
                    size="small"
                    value={effectiveSelectValue}
                    disabled={dropdownItems.length === 0}
                    displayEmpty
                    onChange={(e) => handleModelChange(e.target.value)}
                    aria-label={t`AI Upscale model`}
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

                <CustomTooltip title={t`AI Upscale GPU test & setup`}>
                    <IconButton
                        size="small"
                        onClick={() => setDialogOpen(true)}
                        aria-label={t`AI Upscale GPU test & setup`}
                        sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
                    >
                        <TuneIcon fontSize="small" />
                    </IconButton>
                </CustomTooltip>
            </Stack>

            <ReaderAiUpscaleDialog
                open={dialogOpen}
                activeModelId={selectedModelId}
                catalog={catalog}
                isEnabled={isActive}
                onClose={() => setDialogOpen(false)}
                onCatalogChange={(nextCatalog) => {
                    setCatalog(nextCatalog);
                    setUpscaleModels(nextCatalog.models.filter((m) => m.kind === AiModelKind.Upscale));
                }}
                onEnable={enableAiUpscaleFromDialog}
            />
        </>
    );
};
