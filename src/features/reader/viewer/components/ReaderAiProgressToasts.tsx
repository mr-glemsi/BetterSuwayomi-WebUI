/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CloseIcon from '@mui/icons-material/Close';
import ColorLensIcon from '@mui/icons-material/ColorLens';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import { useLingui } from '@lingui/react/macro';
import { useNavBarContext } from '@/features/navigation-bar/NavbarContext.tsx';
import { cancelAllAiUpscaleJobs, useAiUpscaleProgress } from '@/features/reader/services/ReaderAiUpscaleService.ts';
import { cancelAllAiColorizeJobs, useAiColorizeProgress } from '@/features/reader/services/ReaderAiColorizeService.ts';
import { cancelAllClientOcrJobs, useAiOcrProgress } from '@/features/reader/services/ReaderOcrService.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';

const formatElapsed = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

const handleCancelUpscale = () => {
    cancelAllAiUpscaleJobs(true);
    ReaderService.updateSetting('aiUpscaleEnabled', false, true);
};

const handleCancelColorize = () => {
    cancelAllAiColorizeJobs();
    ReaderService.updateSetting('aiColorizeEnabled', false, true);
};

const handleCancelOcr = () => {
    cancelAllClientOcrJobs();
    ReaderService.updateSetting('aiOcrEnabled', false, true);
};

export const ReaderAiProgressToasts = () => {
    const { t } = useLingui();
    const { readerNavBarWidth } = useNavBarContext();
    const upscale = useAiUpscaleProgress();
    const colorize = useAiColorizeProgress();
    const ocr = useAiOcrProgress();
    const [, setTick] = useState(0);

    const anyActive =
        (upscale.visible && upscale.stage !== 'done') ||
        (colorize.visible && colorize.stage !== 'done') ||
        (ocr.visible && ocr.stage !== 'done');

    useEffect(() => {
        if (!anyActive) {
            return undefined;
        }
        const timer = window.setInterval(() => {
            setTick((v) => v + 1);
        }, 300);
        return () => window.clearInterval(timer);
    }, [anyActive]);

    if (!upscale.visible && !colorize.visible && !ocr.visible) {
        return null;
    }

    return (
        <Stack
            sx={{
                position: 'fixed',
                bottom: 48,
                left: Math.max(16, readerNavBarWidth + 16),
                zIndex: (theme) => theme.zIndex.snackbar,
                gap: 1,
                pointerEvents: 'none',
            }}
        >
            {upscale.visible && (
                <Paper
                    elevation={6}
                    sx={{
                        width: 268,
                        px: 1.5,
                        py: 1,
                        borderRadius: 1.5,
                        border: 1,
                        borderColor: 'divider',
                        bgcolor: 'background.paper',
                        pointerEvents: 'auto',
                    }}
                >
                    <Stack sx={{ gap: 0.75 }}>
                        <Stack
                            sx={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}
                        >
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                                <AutoAwesomeIcon fontSize="small" color="secondary" />
                                <Typography variant="caption" sx={{ fontWeight: 700 }} noWrap>
                                    {t`AI Upscale`}
                                </Typography>
                            </Stack>
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                                <Typography variant="caption" color="text.secondary">
                                    {upscale.percent}% ({upscale.completed}/{upscale.total})
                                    {upscale.elapsedMs > 0 ? ` • ${formatElapsed(upscale.elapsedMs)}` : ''}
                                </Typography>
                                {upscale.stage !== 'done' && (
                                    <IconButton
                                        size="small"
                                        onClick={handleCancelUpscale}
                                        aria-label={t`Cancel`}
                                        sx={{ p: 0.25 }}
                                    >
                                        <CloseIcon sx={{ fontSize: 14 }} />
                                    </IconButton>
                                )}
                            </Stack>
                        </Stack>
                        <LinearProgress
                            variant={upscale.percent > 0 ? 'determinate' : 'indeterminate'}
                            value={upscale.percent}
                            color="secondary"
                            sx={{ height: 5, borderRadius: 1 }}
                        />
                    </Stack>
                </Paper>
            )}

            {colorize.visible && (
                <Paper
                    elevation={6}
                    sx={{
                        width: 268,
                        px: 1.5,
                        py: 1,
                        borderRadius: 1.5,
                        border: 1,
                        borderColor: 'divider',
                        bgcolor: 'background.paper',
                        pointerEvents: 'auto',
                    }}
                >
                    <Stack sx={{ gap: 0.75 }}>
                        <Stack
                            sx={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}
                        >
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                                <ColorLensIcon fontSize="small" color="secondary" />
                                <Typography variant="caption" sx={{ fontWeight: 700 }} noWrap>
                                    {t`AI Colorize`}
                                </Typography>
                            </Stack>
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                                <Typography variant="caption" color="text.secondary">
                                    {colorize.stage === 'loading_model'
                                        ? t`Loading model...`
                                        : `${colorize.percent}% (${colorize.completed}/${colorize.total})`}
                                </Typography>
                                {colorize.stage !== 'done' && (
                                    <IconButton
                                        size="small"
                                        onClick={handleCancelColorize}
                                        aria-label={t`Cancel`}
                                        sx={{ p: 0.25 }}
                                    >
                                        <CloseIcon sx={{ fontSize: 14 }} />
                                    </IconButton>
                                )}
                            </Stack>
                        </Stack>
                        <LinearProgress
                            variant={
                                colorize.stage === 'loading_model' || colorize.percent === 0
                                    ? 'indeterminate'
                                    : 'determinate'
                            }
                            value={colorize.percent}
                            color="secondary"
                            sx={{ height: 5, borderRadius: 1 }}
                        />
                    </Stack>
                </Paper>
            )}

            {ocr.visible && (
                <Paper
                    elevation={6}
                    sx={{
                        width: 280,
                        px: 1.5,
                        py: 1,
                        borderRadius: 1.5,
                        border: 1,
                        borderColor: 'divider',
                        bgcolor: 'background.paper',
                        pointerEvents: 'auto',
                    }}
                >
                    <Stack sx={{ gap: 0.75 }}>
                        <Stack
                            sx={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}
                        >
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                                <TextFieldsIcon fontSize="small" color="primary" />
                                <Typography variant="caption" sx={{ fontWeight: 700 }} noWrap>
                                    OCR Text Layer
                                </Typography>
                                {ocr.modelUsed && (
                                    <Chip
                                        size="small"
                                        label={ocr.modelUsed}
                                        color="primary"
                                        variant="outlined"
                                        sx={{ height: 18, fontSize: '0.65rem', '& .MuiChip-label': { px: 0.75 } }}
                                    />
                                )}
                            </Stack>
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                                <Typography variant="caption" color="text.secondary">
                                    {ocr.percent}% ({ocr.completed}/{ocr.total})
                                </Typography>
                                {ocr.stage !== 'done' && (
                                    <IconButton
                                        size="small"
                                        onClick={handleCancelOcr}
                                        aria-label={t`Cancel`}
                                        sx={{ p: 0.25 }}
                                    >
                                        <CloseIcon sx={{ fontSize: 14 }} />
                                    </IconButton>
                                )}
                            </Stack>
                        </Stack>
                        <LinearProgress
                            variant={ocr.percent > 0 ? 'determinate' : 'indeterminate'}
                            value={ocr.percent}
                            color="primary"
                            sx={{ height: 5, borderRadius: 1 }}
                        />
                    </Stack>
                </Paper>
            )}
        </Stack>
    );
};
