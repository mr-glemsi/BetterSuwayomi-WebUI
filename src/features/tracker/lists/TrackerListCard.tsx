/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { memo } from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AutoStoriesOutlinedIcon from '@mui/icons-material/AutoStoriesOutlined';
import DeleteIcon from '@mui/icons-material/Delete';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import LibraryAddIcon from '@mui/icons-material/LibraryAdd';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import SearchIcon from '@mui/icons-material/Search';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import { Link as RouterLink } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import type { TrackerListEntryItem } from '@/features/tracker/lists/TrackerLists.types.ts';
import { formatMediaTypeLabel, formatPublishingStatusLabel } from '@/features/tracker/lists/TrackerListFilterPanel.tsx';

interface TrackerListCardProps {
    entry: TrackerListEntryItem;
    statusLabel: string;
    canDelete: boolean;
    onEdit: (entry: TrackerListEntryItem) => void;
    onDelete: (entry: TrackerListEntryItem) => void;
    onQuickImport?: (entry: TrackerListEntryItem) => void;
}

function formatChapterNumber(val: number): string {
    return Number.isInteger(val) ? val.toString() : val.toFixed(1);
}

export const TrackerListCard = memo(
    ({ entry, statusLabel, canDelete, onEdit, onDelete, onQuickImport }: TrackerListCardProps) => {
        const { t } = useLingui();
        const hasUserScore = entry.normalizedUserScore !== null && entry.normalizedUserScore > 0;
        const hasCommunityScore = entry.communityScore !== null && entry.communityScore > 0;

        const chapterText =
            entry.totalChapters > 0
                ? t`Ch. ${formatChapterNumber(entry.lastChapterRead)} / ${entry.totalChapters}`
                : t`Ch. ${formatChapterNumber(entry.lastChapterRead)}`;

        return (
            <Card
                sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    height: '100%',
                    borderRadius: 2,
                    overflow: 'hidden',
                    bgcolor: 'background.paper',
                    border: 1,
                    borderColor: 'divider',
                    transition: 'border-color 0.15s ease, transform 0.15s ease',
                    '&:hover': {
                        borderColor: 'primary.main',
                    },
                }}
            >
                <CardActionArea
                    onClick={() => onEdit(entry)}
                    sx={{
                        position: 'relative',
                        aspectRatio: '2 / 3',
                        overflow: 'hidden',
                        bgcolor: 'action.hover',
                        flexShrink: 0,
                    }}
                >
                    {entry.coverUrl ? (
                        <Box
                            component="img"
                            src={entry.coverUrl}
                            alt={entry.title}
                            loading="lazy"
                            sx={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                display: 'block',
                            }}
                        />
                    ) : (
                        <Stack
                            sx={{
                                width: '100%',
                                height: '100%',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: 'text.disabled',
                            }}
                        >
                            <AutoStoriesOutlinedIcon sx={{ fontSize: 40 }} />
                        </Stack>
                    )}

                    {/* Gradient overlay for bottom title */}
                    <Box
                        sx={{
                            position: 'absolute',
                            inset: 0,
                            background:
                                'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.38) 38%, rgba(0,0,0,0) 65%)',
                            pointerEvents: 'none',
                        }}
                    />

                    {/* Top-left badge */}
                    {entry.inLibrary && (
                        <Chip
                            label={t`In Library`}
                            size="small"
                            color="primary"
                            sx={{
                                position: 'absolute',
                                top: 8,
                                left: 8,
                                height: 20,
                                fontSize: 10,
                                fontWeight: 700,
                                pointerEvents: 'none',
                            }}
                        />
                    )}

                    {/* Top-right score badges */}
                    <Stack
                        spacing={0.5}
                        sx={{ position: 'absolute', top: 8, right: 8, alignItems: 'flex-end', pointerEvents: 'none' }}
                    >
                        {hasUserScore && (
                            <Chip
                                icon={<StarRoundedIcon sx={{ fontSize: 13, color: '#fff !important' }} />}
                                label={entry.displayScore || entry.normalizedUserScore!.toFixed(1)}
                                size="small"
                                sx={{
                                    height: 20,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    bgcolor: 'rgba(234, 88, 12, 0.92)',
                                    color: '#fff',
                                    '& .MuiChip-icon': { ml: 0.5, mr: -0.25 },
                                }}
                            />
                        )}
                        {hasCommunityScore && (
                            <Chip
                                label={`★ ${entry.communityScore!.toFixed(1)}`}
                                size="small"
                                sx={{
                                    height: 19,
                                    fontSize: 10,
                                    fontWeight: 600,
                                    bgcolor: 'rgba(15, 23, 42, 0.82)',
                                    color: '#f8fafc',
                                    border: '1px solid rgba(255,255,255,0.18)',
                                }}
                            />
                        )}
                    </Stack>

                    {/* Bottom title + progress */}
                    <Box sx={{ position: 'absolute', left: 8, right: 8, bottom: 8, pointerEvents: 'none' }}>
                        <Typography
                            variant="body2"
                            sx={{
                                color: '#fff',
                                fontWeight: 700,
                                lineHeight: 1.25,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                textShadow: '0 1px 4px rgba(0,0,0,0.8)',
                                mb: 0.5,
                            }}
                        >
                            {entry.title}
                        </Typography>
                        <Stack
                            direction="row"
                            spacing={0.5}
                            sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.25 }}
                        >
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>
                                {chapterText}
                            </Typography>
                            {statusLabel && (
                                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.65)', fontSize: 10 }}>
                                    · {statusLabel}
                                </Typography>
                            )}
                        </Stack>
                    </Box>
                </CardActionArea>

                {/* Footer actions */}
                <Stack
                    direction="row"
                    sx={{
                        px: 0.75,
                        py: 0.5,
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 0.25,
                        mt: 'auto',
                    }}
                >
                    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', minWidth: 0, overflow: 'hidden' }}>
                        {entry.format && (
                            <Chip
                                label={formatMediaTypeLabel(entry.format, t)}
                                size="small"
                                variant="outlined"
                                sx={{ height: 18, fontSize: 9.5, '& .MuiChip-label': { px: 0.75 } }}
                            />
                        )}
                        {entry.publishingStatus && (
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                noWrap
                                sx={{ fontSize: 10, maxWidth: 80 }}
                            >
                                {formatPublishingStatusLabel(entry.publishingStatus, t)}
                            </Typography>
                        )}
                    </Stack>

                    <Stack direction="row" spacing={0} sx={{ flexShrink: 0 }}>
                        <CustomTooltip title={t`Edit`}>
                            <IconButton size="small" onClick={() => onEdit(entry)} aria-label={t`Edit`}>
                                <EditOutlinedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                        </CustomTooltip>

                        {entry.inLibrary && entry.localMangaId ? (
                            <CustomTooltip title={t`Open in Library`}>
                                <IconButton
                                    size="small"
                                    component={RouterLink}
                                    to={AppRoutes.manga.path(entry.localMangaId)}
                                    color="primary"
                                    aria-label={t`Open in Library`}
                                >
                                    <OpenInNewIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                            </CustomTooltip>
                        ) : (
                            <>
                                {onQuickImport && (
                                    <CustomTooltip title={t`Quick add to library`}>
                                        <IconButton
                                            size="small"
                                            color="primary"
                                            onClick={() => onQuickImport(entry)}
                                            aria-label={t`Quick add to library`}
                                        >
                                            <LibraryAddIcon sx={{ fontSize: 16 }} />
                                        </IconButton>
                                    </CustomTooltip>
                                )}
                                <CustomTooltip title={t`Search in Sources`}>
                                    <IconButton
                                        size="small"
                                        component={RouterLink}
                                        to={AppRoutes.sources.children.searchAll.path(entry.title)}
                                        aria-label={t`Search in Sources`}
                                    >
                                        <SearchIcon sx={{ fontSize: 16 }} />
                                    </IconButton>
                                </CustomTooltip>
                            </>
                        )}

                        {canDelete && (
                            <CustomTooltip title={t`Remove from account`}>
                                <IconButton
                                    size="small"
                                    color="error"
                                    onClick={() => onDelete(entry)}
                                    aria-label={t`Remove from account`}
                                >
                                    <DeleteIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                            </CustomTooltip>
                        )}
                    </Stack>
                </Stack>
            </Card>
        );
    },
);

TrackerListCard.displayName = 'TrackerListCard';
