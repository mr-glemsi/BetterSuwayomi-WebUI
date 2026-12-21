/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useTheme } from '@mui/material/styles';
import Box from '@mui/material/Box';
import { memo } from 'react';
import { applyStyles } from '@/base/utils/ApplyStyles.ts';
import { ReaderProgressBarSlot } from '@/features/reader/overlay/progress-bar/components/ReaderProgressBarSlot.tsx';
import { getProgressBarPositionInfo } from '@/features/reader/overlay/progress-bar/ReaderProgressBar.utils.tsx';
import type { IReaderSettings } from '@/features/reader/Reader.types.ts';
import type { AiPageStatus } from '@/features/reader/services/ReaderAiUpscaleService.ts';

const getAiStripBackground = (
    upscaleStatus: AiPageStatus,
    colorizeStatus: AiPageStatus,
    isVertical: boolean,
): string | undefined => {
    const hasUpscale = upscaleStatus !== 'idle';
    const hasColorize = colorizeStatus !== 'idle';
    if (!hasUpscale && !hasColorize) {
        return undefined;
    }
    if (hasUpscale && hasColorize) {
        const angle = isVertical ? '180deg' : '90deg';
        return `linear-gradient(${angle}, #38bdf8 0%, #c084fc 100%)`;
    }
    if (hasUpscale) {
        return '#38bdf8';
    }
    return '#c084fc';
};

const formatAiTooltipName = (pageName: string, upscaleStatus: AiPageStatus, colorizeStatus: AiPageStatus): string => {
    const tags: string[] = [];
    if (upscaleStatus === 'done') {
        tags.push('2x');
    } else if (upscaleStatus === 'processing') {
        tags.push('2x…');
    }
    if (colorizeStatus === 'done') {
        tags.push('Color');
    } else if (colorizeStatus === 'processing') {
        tags.push('Color…');
    }
    return tags.length > 0 ? `${pageName} • ${tags.join(' + ')}` : pageName;
};

export const ReaderProgressBarSlotDesktop = memo(
    ({
        pageName,
        primaryPageLoadState,
        secondaryPageLoadState,
        progressBarPosition,
        isCurrentPage,
        isLeadingPage,
        showDraggingStyle,
        aiUpscaleStatus = 'idle',
        aiColorizeStatus = 'idle',
    }: Pick<IReaderSettings, 'progressBarPosition'> & {
        pageName: string;
        primaryPageLoadState: boolean;
        secondaryPageLoadState?: boolean;
        isCurrentPage: boolean;
        isLeadingPage: boolean;
        showDraggingStyle: boolean;
        aiUpscaleStatus?: AiPageStatus;
        aiColorizeStatus?: AiPageStatus;
    }) => {
        const theme = useTheme();
        const { isVertical, isRight } = getProgressBarPositionInfo(progressBarPosition);
        const aiStripBg = getAiStripBackground(aiUpscaleStatus, aiColorizeStatus, isVertical);
        const isAiProcessing = aiUpscaleStatus === 'processing' || aiColorizeStatus === 'processing';
        const tooltipLabel = formatAiTooltipName(pageName, aiUpscaleStatus, aiColorizeStatus);

        return (
            <ReaderProgressBarSlot
                pageName={tooltipLabel}
                progressBarPosition={progressBarPosition}
                slotProps={{
                    box: {
                        sx: {
                            position: 'relative',
                            cursor: 'pointer',
                            borderRadius: 0.5,
                            backgroundColor: theme.darken(theme.palette.background.paper, 0.2),
                            ...theme.applyStyles('dark', {
                                backgroundColor: theme.lighten(theme.palette.background.paper, 0.1),
                            }),
                            ...applyStyles(
                                primaryPageLoadState && (secondaryPageLoadState == null || secondaryPageLoadState),
                                {
                                    backgroundColor: theme.darken(theme.palette.background.paper, 0.35),
                                    ...theme.applyStyles('dark', {
                                        backgroundColor: theme.lighten(theme.palette.background.paper, 0.25),
                                    }),
                                },
                            ),
                        },
                    },
                    tooltip: {
                        slotProps: isCurrentPage
                            ? {
                                  tooltip: {
                                      sx: {
                                          backgroundColor: 'primary.main',
                                          color: 'primary.contrastText',
                                      },
                                  },
                              }
                            : undefined,
                    },
                }}
            >
                <Box
                    sx={{
                        position: 'relative',
                        width: '100%',
                        height: '100%',
                        borderRadius: 0.5,
                        ...applyStyles(isLeadingPage, {
                            backgroundColor: `rgba(${theme.vars.palette.primary.mainChannel} / 0.5)`,
                        }),
                        ...applyStyles(isCurrentPage, {
                            cursor: showDraggingStyle ? 'grabbing' : 'grab',
                            borderRadius: 2,
                            backgroundColor: 'primary.dark',
                            ...theme.applyStyles('dark', {
                                backgroundColor: 'primary.light',
                            }),
                        }),
                    }}
                >
                    {aiStripBg && (
                        <Box
                            sx={{
                                position: 'absolute',
                                pointerEvents: 'none',
                                background: aiStripBg,
                                borderRadius: '1px',
                                ...(isVertical
                                    ? {
                                          top: 0,
                                          bottom: 0,
                                          ...(isRight ? { left: '-4px' } : { right: '-4px' }),
                                          width: '2px',
                                      }
                                    : {
                                          top: '-4px',
                                          left: 0,
                                          right: 0,
                                          height: '2px',
                                      }),
                                ...(isAiProcessing
                                    ? {
                                          opacity: 0.75,
                                          '@keyframes aiSlotPulse': {
                                              '0%, 100%': { opacity: 0.3 },
                                              '50%': { opacity: 1 },
                                          },
                                          animation: 'aiSlotPulse 1.1s ease-in-out infinite',
                                      }
                                    : {}),
                            }}
                        />
                    )}
                </Box>
            </ReaderProgressBarSlot>
        );
    },
);
