/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CropIcon from '@mui/icons-material/Crop';
import PublicIcon from '@mui/icons-material/Public';
import RemoveIcon from '@mui/icons-material/Remove';
import AddIcon from '@mui/icons-material/Add';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { PAGE_ZOOM } from '@/features/reader/settings/ReaderSettings.constants.tsx';
import { coerceIn } from '@/lib/HelperFunctions.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { setSourceDefaultZoom } from '@/features/reader/services/ReaderSourceZoom.ts';
import { useReaderSettingsStore, useReaderStore } from '@/features/reader/stores/ReaderStore.ts';
import { triggerReaderPageZoom } from '@/features/reader/viewer/hooks/useReaderPageZoom.ts';
import { Notifications } from '@/base/notification/Notifications.ts';

const updateZoom = (next: number) => {
    const clamped = coerceIn(next, PAGE_ZOOM.min, PAGE_ZOOM.max);
    triggerReaderPageZoom(clamped, true);
};

export const ReaderNavBarDesktopPageZoom = () => {
    const { t } = useLingui();
    const manga = useReaderStore('manga');
    const pageZoom = useReaderSettingsStore('pageZoom');
    const shouldCropBorders = useReaderSettingsStore('shouldCropBorders');

    const zoomValue = pageZoom.value;
    const isZoomed = zoomValue !== PAGE_ZOOM.default;
    const isCropActive = shouldCropBorders.value;

    const handleApplyToSource = () => {
        if (!manga?.sourceId) {
            return;
        }
        setSourceDefaultZoom(manga.sourceId, zoomValue);
        const sourceLabel = manga.source?.displayName ?? manga.sourceId;
        Notifications.success(t`Saved ${zoomValue}% default zoom for ${sourceLabel}`);
    };

    return (
        <Stack sx={{ gap: 0.75 }} data-reader-zoom-control="true">
            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                <CustomTooltip title={t`Zoom out (Ctrl + Scroll)`}>
                    <span>
                        <IconButton
                            size="small"
                            disabled={zoomValue <= PAGE_ZOOM.min}
                            onClick={() => updateZoom(zoomValue - PAGE_ZOOM.wheelStep)}
                            aria-label={t`Zoom out`}
                            sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
                        >
                            <RemoveIcon fontSize="small" />
                        </IconButton>
                    </span>
                </CustomTooltip>

                <CustomTooltip title={t`Click to reset zoom to 100% (Ctrl + 0)`}>
                    <Button
                        size="small"
                        variant={isZoomed ? 'contained' : 'outlined'}
                        color={isZoomed ? 'secondary' : 'inherit'}
                        onClick={() => updateZoom(PAGE_ZOOM.default)}
                        sx={{ flexGrow: 1, minWidth: 0, textTransform: 'none', py: 0.65 }}
                    >
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {t`Zoom`}: {zoomValue}%
                        </Typography>
                    </Button>
                </CustomTooltip>

                <CustomTooltip title={t`Zoom in (Ctrl + Scroll)`}>
                    <span>
                        <IconButton
                            size="small"
                            disabled={zoomValue >= PAGE_ZOOM.max}
                            onClick={() => updateZoom(zoomValue + PAGE_ZOOM.wheelStep)}
                            aria-label={t`Zoom in`}
                            sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
                        >
                            <AddIcon fontSize="small" />
                        </IconButton>
                    </span>
                </CustomTooltip>

                <CustomTooltip title={t`Apply ${zoomValue}% zoom as default for all series from this source`}>
                    <span>
                        <IconButton
                            size="small"
                            disabled={!manga?.sourceId}
                            onClick={handleApplyToSource}
                            aria-label={t`Apply zoom to source`}
                            sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
                        >
                            <PublicIcon fontSize="small" />
                        </IconButton>
                    </span>
                </CustomTooltip>

                <CustomTooltip title={t`Auto-crop white or black page borders`}>
                    <IconButton
                        size="small"
                        color={isCropActive ? 'secondary' : 'default'}
                        onClick={() => ReaderService.updateSetting('shouldCropBorders', !isCropActive, true)}
                        aria-label={t`Auto-crop borders`}
                        sx={{
                            border: 1,
                            borderColor: isCropActive ? 'secondary.main' : 'divider',
                            borderRadius: 1,
                        }}
                    >
                        <CropIcon fontSize="small" />
                    </IconButton>
                </CustomTooltip>
            </Stack>
        </Stack>
    );
};
