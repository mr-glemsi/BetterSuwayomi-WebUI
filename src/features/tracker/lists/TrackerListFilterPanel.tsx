/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useDeferredValue, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import CheckIcon from '@mui/icons-material/Check';
import ClearIcon from '@mui/icons-material/Clear';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import SearchIcon from '@mui/icons-material/Search';
import { useLingui } from '@lingui/react/macro';
import {
    COMMUNITY_SCORE_PRESETS,
    DEFAULT_TRACKER_LIST_FILTERS,
    SCORE_PRESETS,
    type LibraryFilterMode,
    type ScoreFilterMode,
    type TrackerListFacets,
    type TrackerListFilters,
} from '@/features/tracker/lists/TrackerLists.types.ts';

interface TrackerListFilterPanelProps {
    open: boolean;
    onClose: () => void;
    filters: TrackerListFilters;
    onChange: (next: TrackerListFilters) => void;
    facets: TrackerListFacets;
    activeFilterCount: number;
}

const CHAPTER_PRESETS: Array<{ label: string; min: number | null; max: number | null }> = [
    { label: '< 25', min: null, max: 24 },
    { label: '25+', min: 25, max: null },
    { label: '50+', min: 50, max: null },
    { label: '100+', min: 100, max: null },
    { label: '200+', min: 200, max: null },
];

export function formatPublishingStatusLabel(value: string, t: ReturnType<typeof useLingui>['t']): string {
    switch (value) {
        case 'ongoing':
            return t`Ongoing`;
        case 'completed':
            return t`Completed`;
        case 'hiatus':
            return t`Hiatus`;
        case 'cancelled':
            return t`Cancelled`;
        case 'not_yet_released':
            return t`Not yet released`;
        default:
            return value;
    }
}

export function formatMediaTypeLabel(value: string, t: ReturnType<typeof useLingui>['t']): string {
    switch (value) {
        case 'manga':
            return t`Manga`;
        case 'manhwa':
            return t`Manhwa`;
        case 'manhua':
            return t`Manhua`;
        case 'one_shot':
            return t`One-shot`;
        case 'doujinshi':
            return t`Doujinshi`;
        case 'oel':
            return t`OEL`;
        default:
            return value;
    }
}

function SectionHeader({
    title,
    onReset,
    canReset,
    endSlot,
}: {
    title: string;
    onReset?: () => void;
    canReset?: boolean;
    endSlot?: React.ReactNode;
}) {
    const { t } = useLingui();
    return (
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1, gap: 1 }}>
            <Typography
                variant="caption"
                sx={{
                    fontWeight: 700,
                    letterSpacing: 0.6,
                    textTransform: 'uppercase',
                    color: canReset ? 'primary.main' : 'text.secondary',
                }}
            >
                {title}
            </Typography>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                {endSlot}
                {onReset && canReset && (
                    <Button size="small" variant="text" onClick={onReset} sx={{ minWidth: 0, px: 0.75, py: 0.125 }}>
                        {t`Reset`}
                    </Button>
                )}
            </Stack>
        </Stack>
    );
}

function parseBound(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) {
        return null;
    }
    const parsed = Number.parseInt(trimmed, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function FilterBody({
    filters,
    onChange,
    facets,
    activeFilterCount,
    onClose,
}: Omit<TrackerListFilterPanelProps, 'open'>) {
    const { t } = useLingui();
    const [genreQuery, setGenreQuery] = useState('');
    const deferredGenreQuery = useDeferredValue(genreQuery);

    const visibleGenres = useMemo(() => {
        const q = deferredGenreQuery.trim().toLowerCase();
        if (!q) {
            return facets.genres;
        }
        return facets.genres.filter((g) => g.name.toLowerCase().includes(q));
    }, [facets.genres, deferredGenreQuery]);

    const cycleGenre = (genre: string) => {
        const isIncluded = filters.includedGenres.includes(genre);
        const isExcluded = filters.excludedGenres.includes(genre);
        if (!isIncluded && !isExcluded) {
            onChange({ ...filters, includedGenres: [...filters.includedGenres, genre] });
        } else if (isIncluded) {
            onChange({
                ...filters,
                includedGenres: filters.includedGenres.filter((g) => g !== genre),
                excludedGenres: [...filters.excludedGenres, genre],
            });
        } else {
            onChange({
                ...filters,
                excludedGenres: filters.excludedGenres.filter((g) => g !== genre),
            });
        }
    };

    const togglePublishingStatus = (value: string) => {
        const exists = filters.publishingStatuses.includes(value);
        onChange({
            ...filters,
            publishingStatuses: exists
                ? filters.publishingStatuses.filter((v) => v !== value)
                : [...filters.publishingStatuses, value],
        });
    };

    const toggleFormat = (value: string) => {
        const exists = filters.formats.includes(value);
        onChange({
            ...filters,
            formats: exists ? filters.formats.filter((v) => v !== value) : [...filters.formats, value],
        });
    };

    const handleUserScoreMode = (mode: ScoreFilterMode | null) => {
        if (!mode) {
            return;
        }
        onChange({
            ...filters,
            userScoreMode: mode,
            minUserScore: mode === 'unrated' ? null : filters.minUserScore,
        });
    };

    const handleCommunityScoreMode = (mode: ScoreFilterMode | null) => {
        if (!mode) {
            return;
        }
        onChange({
            ...filters,
            communityScoreMode: mode,
            minCommunityScore: mode === 'unrated' ? null : filters.minCommunityScore,
        });
    };

    const handleLibraryMode = (mode: LibraryFilterMode | null) => {
        if (!mode) {
            return;
        }
        onChange({ ...filters, libraryFilter: mode });
    };

    return (
        <Stack sx={{ height: '100%' }}>
            <Stack
                direction="row"
                sx={{
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    px: 2,
                    py: 1.5,
                    borderBottom: 1,
                    borderColor: 'divider',
                }}
            >
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                        {t`Filters`}
                    </Typography>
                    {activeFilterCount > 0 && (
                        <Chip
                            label={activeFilterCount}
                            size="small"
                            color="primary"
                            sx={{ height: 20, fontSize: 11 }}
                        />
                    )}
                </Stack>
                <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                    {activeFilterCount > 0 && (
                        <Button size="small" onClick={() => onChange(DEFAULT_TRACKER_LIST_FILTERS)}>
                            {t`Clear all`}
                        </Button>
                    )}
                    <IconButton size="small" onClick={onClose} aria-label={t`Close filters`}>
                        <CloseIcon fontSize="small" />
                    </IconButton>
                </Stack>
            </Stack>

            <Box
                sx={{
                    flex: 1,
                    overflowY: 'auto',
                    overscrollBehavior: 'contain',
                    p: 2,
                }}
            >
                <Stack spacing={2.25} divider={<Divider flexItem />}>
                    {/* Library status */}
                    <Box>
                        <SectionHeader
                            title={t`Library`}
                            canReset={filters.libraryFilter !== 'all'}
                            onReset={() => onChange({ ...filters, libraryFilter: 'all' })}
                        />
                        <ToggleButtonGroup
                            exclusive
                            fullWidth
                            size="small"
                            value={filters.libraryFilter}
                            onChange={(_, v: LibraryFilterMode | null) => handleLibraryMode(v)}
                        >
                            <ToggleButton value="all">{t`All`}</ToggleButton>
                            <ToggleButton value="in_library">
                                {t`In Library`} ({facets.inLibraryCount})
                            </ToggleButton>
                            <ToggleButton value="not_in_library">
                                {t`Missing`} ({facets.notInLibraryCount})
                            </ToggleButton>
                        </ToggleButtonGroup>
                    </Box>

                    {/* My Score */}
                    <Box>
                        <SectionHeader
                            title={t`My Score`}
                            canReset={filters.userScoreMode !== 'any' || filters.minUserScore !== null}
                            onReset={() => onChange({ ...filters, userScoreMode: 'any', minUserScore: null })}
                        />
                        <ToggleButtonGroup
                            exclusive
                            fullWidth
                            size="small"
                            value={filters.userScoreMode}
                            onChange={(_, v: ScoreFilterMode | null) => handleUserScoreMode(v)}
                            sx={{ mb: 1 }}
                        >
                            <ToggleButton value="any">{t`All`}</ToggleButton>
                            <ToggleButton value="rated">
                                {t`Rated`} ({facets.ratedUserCount})
                            </ToggleButton>
                            <ToggleButton value="unrated">{t`Unrated`}</ToggleButton>
                        </ToggleButtonGroup>
                        {filters.userScoreMode !== 'unrated' && (
                            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                                {SCORE_PRESETS.map((preset) => {
                                    const active = filters.minUserScore === preset;
                                    return (
                                        <Chip
                                            key={preset}
                                            label={`${preset.toFixed(1)}+`}
                                            size="small"
                                            clickable
                                            color={active ? 'primary' : 'default'}
                                            variant={active ? 'filled' : 'outlined'}
                                            onClick={() =>
                                                onChange({
                                                    ...filters,
                                                    userScoreMode: 'any',
                                                    minUserScore: active ? null : preset,
                                                })
                                            }
                                        />
                                    );
                                })}
                            </Stack>
                        )}
                    </Box>

                    {/* Community Rating */}
                    {facets.ratedCommunityCount > 0 && (
                        <Box>
                            <SectionHeader
                                title={t`Community Rating`}
                                canReset={filters.communityScoreMode !== 'any' || filters.minCommunityScore !== null}
                                onReset={() =>
                                    onChange({ ...filters, communityScoreMode: 'any', minCommunityScore: null })
                                }
                            />
                            <ToggleButtonGroup
                                exclusive
                                fullWidth
                                size="small"
                                value={filters.communityScoreMode}
                                onChange={(_, v: ScoreFilterMode | null) => handleCommunityScoreMode(v)}
                                sx={{ mb: 1 }}
                            >
                                <ToggleButton value="any">{t`All`}</ToggleButton>
                                <ToggleButton value="rated">
                                    {t`Rated`} ({facets.ratedCommunityCount})
                                </ToggleButton>
                                <ToggleButton value="unrated">{t`Unrated`}</ToggleButton>
                            </ToggleButtonGroup>
                            {filters.communityScoreMode !== 'unrated' && (
                                <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                                    {COMMUNITY_SCORE_PRESETS.map((preset) => {
                                        const active = filters.minCommunityScore === preset;
                                        return (
                                            <Chip
                                                key={preset}
                                                label={`${preset.toFixed(1)}+`}
                                                size="small"
                                                clickable
                                                color={active ? 'primary' : 'default'}
                                                variant={active ? 'filled' : 'outlined'}
                                                onClick={() =>
                                                    onChange({
                                                        ...filters,
                                                        communityScoreMode: 'any',
                                                        minCommunityScore: active ? null : preset,
                                                    })
                                                }
                                            />
                                        );
                                    })}
                                </Stack>
                            )}
                        </Box>
                    )}

                    {/* Publishing status */}
                    {facets.publishingStatuses.length > 0 && (
                        <Box>
                            <SectionHeader
                                title={t`Publishing Status`}
                                canReset={filters.publishingStatuses.length > 0}
                                onReset={() => onChange({ ...filters, publishingStatuses: [] })}
                            />
                            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                                {facets.publishingStatuses.map(({ value, count }) => {
                                    const active = filters.publishingStatuses.includes(value);
                                    return (
                                        <Chip
                                            key={value}
                                            label={`${formatPublishingStatusLabel(value, t)} (${count})`}
                                            size="small"
                                            clickable
                                            color={active ? 'primary' : 'default'}
                                            variant={active ? 'filled' : 'outlined'}
                                            onClick={() => togglePublishingStatus(value)}
                                        />
                                    );
                                })}
                            </Stack>
                        </Box>
                    )}

                    {/* Format */}
                    {facets.formats.length > 0 && (
                        <Box>
                            <SectionHeader
                                title={t`Format`}
                                canReset={filters.formats.length > 0}
                                onReset={() => onChange({ ...filters, formats: [] })}
                            />
                            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                                {facets.formats.map(({ value, count }) => {
                                    const active = filters.formats.includes(value);
                                    return (
                                        <Chip
                                            key={value}
                                            label={`${formatMediaTypeLabel(value, t)} (${count})`}
                                            size="small"
                                            clickable
                                            color={active ? 'primary' : 'default'}
                                            variant={active ? 'filled' : 'outlined'}
                                            onClick={() => toggleFormat(value)}
                                        />
                                    );
                                })}
                            </Stack>
                        </Box>
                    )}

                    {/* Chapter count */}
                    <Box>
                        <SectionHeader
                            title={t`Chapter count`}
                            canReset={filters.chapterMin !== null || filters.chapterMax !== null}
                            onReset={() => onChange({ ...filters, chapterMin: null, chapterMax: null })}
                        />
                        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75, mb: 1.25 }}>
                            {CHAPTER_PRESETS.map((preset) => {
                                const active = filters.chapterMin === preset.min && filters.chapterMax === preset.max;
                                return (
                                    <Chip
                                        key={preset.label}
                                        label={preset.label}
                                        size="small"
                                        clickable
                                        color={active ? 'primary' : 'default'}
                                        variant={active ? 'filled' : 'outlined'}
                                        onClick={() =>
                                            onChange({
                                                ...filters,
                                                chapterMin: active ? null : preset.min,
                                                chapterMax: active ? null : preset.max,
                                            })
                                        }
                                    />
                                );
                            })}
                        </Stack>
                        <Stack direction="row" spacing={1}>
                            <TextField
                                size="small"
                                type="number"
                                label={t`Min`}
                                value={filters.chapterMin ?? ''}
                                onChange={(e) => onChange({ ...filters, chapterMin: parseBound(e.target.value) })}
                                slotProps={{ htmlInput: { min: 0 } }}
                                fullWidth
                            />
                            <TextField
                                size="small"
                                type="number"
                                label={t`Max`}
                                value={filters.chapterMax ?? ''}
                                onChange={(e) => onChange({ ...filters, chapterMax: parseBound(e.target.value) })}
                                slotProps={{ htmlInput: { min: 0 } }}
                                fullWidth
                            />
                        </Stack>
                    </Box>

                    {/* Genres */}
                    {facets.genres.length > 0 && (
                        <Box>
                            <SectionHeader
                                title={t`Genres`}
                                canReset={filters.includedGenres.length > 0 || filters.excludedGenres.length > 0}
                                onReset={() => onChange({ ...filters, includedGenres: [], excludedGenres: [] })}
                                endSlot={
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        onClick={() =>
                                            onChange({
                                                ...filters,
                                                genreMode: filters.genreMode === 'AND' ? 'OR' : 'AND',
                                            })
                                        }
                                        sx={{ minWidth: 44, px: 0.75, py: 0.125, fontSize: 11 }}
                                    >
                                        {filters.genreMode}
                                    </Button>
                                }
                            />
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                                {t`Click to include · click again to exclude`}
                            </Typography>
                            <TextField
                                size="small"
                                fullWidth
                                placeholder={t`Search genres…`}
                                value={genreQuery}
                                onChange={(e) => setGenreQuery(e.target.value)}
                                sx={{ mb: 1 }}
                                slotProps={{
                                    input: {
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <SearchIcon fontSize="small" />
                                            </InputAdornment>
                                        ),
                                        endAdornment: genreQuery ? (
                                            <InputAdornment position="end">
                                                <IconButton size="small" onClick={() => setGenreQuery('')}>
                                                    <ClearIcon fontSize="small" />
                                                </IconButton>
                                            </InputAdornment>
                                        ) : null,
                                    },
                                }}
                            />
                            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                                {visibleGenres.map(({ name, count }) => {
                                    const included = filters.includedGenres.includes(name);
                                    const excluded = filters.excludedGenres.includes(name);
                                    let chipColor: 'primary' | 'error' | 'default' = 'default';
                                    if (included) {
                                        chipColor = 'primary';
                                    } else if (excluded) {
                                        chipColor = 'error';
                                    }
                                    let chipIcon: React.ReactElement | undefined;
                                    if (included) {
                                        chipIcon = <CheckIcon sx={{ fontSize: 14 }} />;
                                    } else if (excluded) {
                                        chipIcon = <RemoveIcon sx={{ fontSize: 14 }} />;
                                    }
                                    return (
                                        <Chip
                                            key={name}
                                            label={`${name} (${count})`}
                                            size="small"
                                            clickable
                                            color={chipColor}
                                            variant={included || excluded ? 'filled' : 'outlined'}
                                            icon={chipIcon}
                                            onClick={() => cycleGenre(name)}
                                        />
                                    );
                                })}
                            </Stack>
                        </Box>
                    )}
                </Stack>
            </Box>
        </Stack>
    );
}

export function TrackerListFilterPanel(props: TrackerListFilterPanelProps) {
    const theme = useTheme();
    const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));

    if (!props.open) {
        return null;
    }

    if (isDesktop) {
        return (
            <Paper
                elevation={0}
                sx={{
                    width: 320,
                    flexShrink: 0,
                    borderLeft: 1,
                    borderColor: 'divider',
                    borderRadius: 0,
                    position: 'sticky',
                    top: 64,
                    height: 'calc(100vh - 64px)',
                    overscrollBehavior: 'contain',
                }}
            >
                <FilterBody {...props} />
            </Paper>
        );
    }

    return (
        <Drawer
            anchor="right"
            open={props.open}
            onClose={props.onClose}
            slotProps={{
                paper: {
                    sx: { width: { xs: '100%', sm: 340 }, maxWidth: '100%' },
                },
            }}
        >
            <FilterBody {...props} />
        </Drawer>
    );
}
