/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { MessageDescriptor } from '@lingui/core';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import FormLabel from '@mui/material/FormLabel';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useLingui } from '@lingui/react/macro';
import { msg } from '@lingui/core/macro';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import SyncIcon from '@mui/icons-material/Sync';
import { CheckboxInput } from '@/base/components/inputs/CheckboxInput.tsx';
import { RadioInput } from '@/base/components/inputs/RadioInput.tsx';
import { SortRadioInput } from '@/base/components/inputs/SortRadioInput.tsx';
import { ThreeStateCheckboxInput } from '@/base/components/inputs/ThreeStateCheckboxInput.tsx';
import { OptionsTabs } from '@/base/components/modals/OptionsTabs.tsx';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { Trackers } from '@/features/tracker/services/Trackers.ts';
import type { GetTrackersSettingsQuery } from '@/lib/graphql/generated/graphql.ts';
import { MangaStatus } from '@/lib/graphql/generated/graphql-base.types.ts';
import { GET_TRACKERS_SETTINGS } from '@/lib/graphql/tracker/TrackerQuery.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import {
    batchUpdateCategoryMetadata,
    createUpdateCategoryMetadata,
    useGetCategoryMetadata,
} from '@/features/category/services/CategoryMetadata.ts';
import { FilterMode, type LibrarySortMode } from '@/features/library/Library.types.ts';
import type { CategoryMetadataInfo, ICategoryMetadata } from '@/features/category/Category.types.ts';
import { MANGA_STATUS_TO_TRANSLATION } from '@/features/manga/Manga.constants.ts';
import { GridLayout, type ValueToDisplayData } from '@/base/Base.types';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { Collapsable } from '@/base/components/Collapsable.tsx';
import { ResetButton } from '@/base/components/buttons/ResetButton.tsx';
import Replay from '@mui/icons-material/Replay';
import { Sources } from '@/features/source/services/Sources';
import Stack from '@mui/material/Stack';
import { ValueRotationButton } from '@/base/components/buttons/ValueRotationButton.tsx';
import {
    createUpdateMetadataServerSettings,
    updateMetadataServerSettings,
    useMetadataServerSettings,
} from '@/features/settings/services/ServerSettingsMetadata.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { translateExtensionLanguage } from '@/features/extension/Extensions.utils.ts';
import type { MangaChapterCountInfo, MangaGenreInfo, MangaSourceLngInfo } from '@/features/manga/Manga.types.ts';
import type { LibraryRatingSyncStatusInfo, MangaRatingInfo } from '@/lib/graphql/manga/MangaQuery.ts';

const TITLES: { [key in 'filter' | 'sort' | 'display']: MessageDescriptor } = {
    filter: msg`Filter`,
    sort: msg`Sort`,
    display: msg`Display`,
};

const SORT_OPTIONS: [LibrarySortMode, MessageDescriptor][] = [
    ['unreadChapters', msg`Unread chapters`],
    ['totalChapters', msg`Total chapters`],
    ['alphabetically', msg`A—Z`],
    ['dateAdded', msg`Recently added`],
    ['lastRead', msg`Recently read`],
    ['latestFetchedChapter', msg`Latest fetched chapter`],
    ['latestUploadedChapter', msg`Latest uploaded chapter`],
    ['communityRating', msg`Community rating`],
    ['trackerScore', msg`My tracker score`],
    ['readingProgress', msg`Reading progress`],
    ['random', msg`Random`],
];

const DESC_DEFAULT_SORT_MODES = new Set<LibrarySortMode>(['communityRating', 'trackerScore', 'readingProgress']);

const RATING_FILTER_PRESETS: [number | undefined, MessageDescriptor][] = [
    [undefined, msg`Any`],
    [0, msg`Rated`],
    [60, msg`6.0+`],
    [65, msg`6.5+`],
    [70, msg`7.0+`],
    [75, msg`7.5+`],
    [80, msg`8.0+`],
    [85, msg`8.5+`],
];

const CHAPTER_COUNT_PRESETS: {
    label: MessageDescriptor;
    min: number | undefined;
    max: number | undefined;
}[] = [
    { label: msg`Any`, min: undefined, max: undefined },
    { label: msg`< 25`, min: undefined, max: 24 },
    { label: msg`25+`, min: 25, max: undefined },
    { label: msg`50+`, min: 50, max: undefined },
    { label: msg`100+`, min: 100, max: undefined },
    { label: msg`200+`, min: 200, max: undefined },
];

type LibraryOptionManga = MangaGenreInfo &
    MangaSourceLngInfo &
    MangaChapterCountInfo & {
        cachedRating?: MangaRatingInfo | null;
    };

const parseBoundInput = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) {
        return undefined;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : undefined;
};

const FILTER_MODE_DISPLAY_DATA: ValueToDisplayData<FilterMode> = {
    [FilterMode.AND]: {
        title: msg`and`,
        icon: null,
    },
    [FilterMode.OR]: {
        title: msg`or`,
        icon: null,
    },
};

const FILTER_MODES = Object.values(FilterMode);

const CollapsableFilter = ({
    title,
    items,
    isActive,
    reset,
    mode,
    setMode,
}: {
    title: string;
    items: ReactNode[];
    isActive: boolean;
    reset: () => void;
    mode?: FilterMode;
    setMode?: (mode: FilterMode) => void;
}) => {
    const { t } = useLingui();

    return (
        <Collapsable
            header={title}
            headerEnd={
                <Stack sx={{ flexGrow: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: 1, flexWrap: 'wrap' }}>
                    {mode && !!setMode && (
                        <ValueRotationButton
                            tooltip={t`Filter mode`}
                            value={mode}
                            values={FILTER_MODES}
                            setValue={setMode}
                            valueToDisplayData={FILTER_MODE_DISPLAY_DATA}
                            slots={{
                                button: {
                                    base: {
                                        size: 'small',
                                        variant: 'outlined',
                                        sx: { flexGrow: 0, justifyContent: 'center', textTransform: 'uppercase' },
                                    },
                                },
                            }}
                        />
                    )}
                    <ResetButton
                        disabled={!isActive}
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            reset();
                        }}
                        variant="outlined"
                        size="small"
                    />
                </Stack>
            }
            collapse={items}
            initialState={isActive}
            slots={{
                headerContainer: {
                    sx: {
                        mt: 2,
                        flexWrap: 'wrap',
                    },
                },
                headerWrapper: {
                    component: FormLabel,
                    sx: {
                        color: isActive ? 'warning.main' : undefined,
                    },
                },
            }}
        />
    );
};

export const LibraryOptionsPanel = ({
    category,
    open,
    onClose,
    active,
    isStatusFilterActive,
    isTrackerFilterActive,
    isSourceFilterActive,
    isGenreFilterActive,
    isLanguageFilterActive,
    isRatingFilterActive,
    isChapterCountFilterActive,
    allMangas,
    ratingSyncStatus,
    onSyncRatings,
}: {
    category: CategoryMetadataInfo;
    open: boolean;
    onClose: () => void;
    active: boolean;
    isStatusFilterActive: boolean;
    isTrackerFilterActive: boolean;
    isSourceFilterActive: boolean;
    isGenreFilterActive: boolean;
    isLanguageFilterActive: boolean;
    isRatingFilterActive: boolean;
    isChapterCountFilterActive: boolean;
    allMangas: LibraryOptionManga[];
    ratingSyncStatus?: LibraryRatingSyncStatusInfo;
    onSyncRatings: (forceRefresh?: boolean) => void;
}) => {
    const { t } = useLingui();

    const trackerList = requestManager.useGetTrackerList<GetTrackersSettingsQuery>(GET_TRACKERS_SETTINGS);
    const loggedInTrackers = Trackers.getLoggedIn(trackerList.data?.trackers.nodes ?? STABLE_EMPTY_ARRAY);

    const { sources: librarySources } = Sources.useGetMigratableSources();

    const categoryLibraryOptions = useGetCategoryMetadata(category);
    const updateCategoryLibraryOptions = createUpdateCategoryMetadata(category, (e) =>
        Notifications.error(t`Failed to save changes`, getErrorMessage(e)),
    );

    const {
        settings: {
            showTabSize,
            showContinueReadingButton,
            showDownloadBadge,
            showUnreadBadge,
            showRatingBadge,
            gridLayout,
        },
    } = useMetadataServerSettings();
    const setSettingValue = createUpdateMetadataServerSettings((e) =>
        Notifications.error(t`Could not save the default search settings to the server`, getErrorMessage(e)),
    );

    const [genreSearch, setGenreSearch] = useState('');
    const [minChapInput, setMinChapInput] = useState(
        categoryLibraryOptions.minChapterCount != null ? String(categoryLibraryOptions.minChapterCount) : '',
    );
    const [maxChapInput, setMaxChapInput] = useState(
        categoryLibraryOptions.maxChapterCount != null ? String(categoryLibraryOptions.maxChapterCount) : '',
    );

    useEffect(() => {
        setMinChapInput(
            categoryLibraryOptions.minChapterCount != null ? String(categoryLibraryOptions.minChapterCount) : '',
        );
    }, [categoryLibraryOptions.minChapterCount]);

    useEffect(() => {
        setMaxChapInput(
            categoryLibraryOptions.maxChapterCount != null ? String(categoryLibraryOptions.maxChapterCount) : '',
        );
    }, [categoryLibraryOptions.maxChapterCount]);

    const genreEntries = useMemo(() => {
        const counts = new Map<string, { label: string; count: number }>();
        for (const manga of allMangas) {
            const seenInManga = new Set<string>();
            for (const rawGenre of manga.genre) {
                const trimmed = rawGenre.trim();
                if (!trimmed) {
                    continue;
                }
                const key = trimmed.toLowerCase();
                if (seenInManga.has(key)) {
                    continue;
                }
                seenInManga.add(key);
                const existing = counts.get(key);
                if (existing) {
                    existing.count += 1;
                } else {
                    counts.set(key, { label: trimmed, count: 1 });
                }
            }
        }
        return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    }, [allMangas]);

    const filteredGenreEntries = useMemo(() => {
        const needle = genreSearch.trim().toLowerCase();
        if (!needle) {
            return genreEntries;
        }
        return genreEntries.filter((entry) => entry.label.toLowerCase().includes(needle));
    }, [genreEntries, genreSearch]);

    const languageEntries = useMemo(() => {
        const counts = new Map<string, number>();
        for (const manga of allMangas) {
            const lang = manga.source?.lang?.trim().toLowerCase();
            if (!lang) {
                continue;
            }
            counts.set(lang, (counts.get(lang) ?? 0) + 1);
        }
        return [...counts.entries()]
            .map(([lang, count]) => ({
                lang,
                label: translateExtensionLanguage(lang),
                count,
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [allMangas]);

    const ratedCount = useMemo(() => allMangas.filter((manga) => manga.cachedRating != null).length, [allMangas]);
    const totalCount = allMangas.length;
    const isSyncingRatings = !!ratingSyncStatus?.running;
    const processed = ratingSyncStatus?.processed ?? 0;
    const total = ratingSyncStatus?.total ?? 0;

    const updateChapterCountBounds = (minVal: number | undefined, maxVal: number | undefined) => {
        const updates: { key: 'minChapterCount' | 'maxChapterCount'; value: number }[] = [];
        const deletes: ('minChapterCount' | 'maxChapterCount')[] = [];

        if (minVal != null && Number.isFinite(minVal) && minVal >= 0) {
            updates.push({ key: 'minChapterCount', value: Math.floor(minVal) });
        } else {
            deletes.push('minChapterCount');
        }
        if (maxVal != null && Number.isFinite(maxVal) && maxVal >= 0) {
            updates.push({ key: 'maxChapterCount', value: Math.floor(maxVal) });
        } else {
            deletes.push('maxChapterCount');
        }

        let entry: Parameters<typeof batchUpdateCategoryMetadata>[0][number];
        if (updates.length && deletes.length) {
            entry = { categories: [category], update: updates, delete: deletes };
        } else if (updates.length) {
            entry = { categories: [category], update: updates };
        } else {
            entry = { categories: [category], delete: deletes };
        }

        batchUpdateCategoryMetadata([entry]).catch((e) =>
            Notifications.error(t`Failed to save changes`, getErrorMessage(e)),
        );
    };

    const getGenreFilterKeyAndState = (label: string): [string, NullAndUndefined<boolean>] => {
        const target = label.trim().toLowerCase();
        for (const [key, state] of Object.entries(categoryLibraryOptions.hasGenre.filters)) {
            if (key.trim().toLowerCase() === target) {
                return [key, state];
            }
        }
        return [label, undefined];
    };

    const ratingSyncBlock = (
        <Stack
            direction="row"
            sx={{
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
                mt: 1,
                flexWrap: 'wrap',
            }}
        >
            <Stack direction="row" sx={{ alignItems: 'center', gap: 0.75 }}>
                {isSyncingRatings ? (
                    <>
                        <CircularProgress size={14} />
                        <Typography variant="caption" color="text.secondary">
                            {t`Syncing ${processed}/${total}`}
                        </Typography>
                    </>
                ) : (
                    <Typography variant="caption" color="text.secondary">
                        {t`${ratedCount}/${totalCount} rated`}
                    </Typography>
                )}
            </Stack>
            <Button
                size="small"
                variant="outlined"
                startIcon={<SyncIcon fontSize="small" />}
                disabled={isSyncingRatings}
                onClick={() => onSyncRatings(false)}
            >
                {t`Sync ratings`}
            </Button>
        </Stack>
    );

    const resetFilters = (
        deleteKeys: (keyof ICategoryMetadata)[] = [
            'hasUnreadChapters',
            'hasReadChapters',
            'hasDownloadedChapters',
            'hasBookmarkedChapters',
            'hasDuplicateChapters',
            'hasStatus',
            'hasTrackerBinding',
            'hasSource',
            'hasGenre',
            'hasLanguage',
            'minCommunityRating',
            'minChapterCount',
            'maxChapterCount',
        ],
    ) => {
        batchUpdateCategoryMetadata([
            {
                categories: [category],
                delete: deleteKeys,
            },
        ]).catch((e) => Notifications.error(t`Could not reset filters`, getErrorMessage(e)));
    };

    return (
        <OptionsTabs<'filter' | 'sort' | 'display'>
            open={open}
            onClose={onClose}
            tabs={['filter', 'sort', 'display']}
            tabTitle={(key) => t(TITLES[key])}
            tabContent={(key) => {
                if (key === 'filter') {
                    return (
                        <>
                            <ResetButton
                                disabled={!active}
                                onClick={() => resetFilters()}
                                sx={{ alignSelf: 'flex-end' }}
                                variant="outlined"
                                size="small"
                            />
                            <ThreeStateCheckboxInput
                                label={t`Unread`}
                                checked={categoryLibraryOptions.hasUnreadChapters}
                                onChange={(c) => updateCategoryLibraryOptions('hasUnreadChapters', c)}
                            />
                            <ThreeStateCheckboxInput
                                label={t`Started`}
                                checked={categoryLibraryOptions.hasReadChapters}
                                onChange={(c) => updateCategoryLibraryOptions('hasReadChapters', c)}
                            />
                            <ThreeStateCheckboxInput
                                label={t`Downloaded`}
                                checked={categoryLibraryOptions.hasDownloadedChapters}
                                onChange={(c) => updateCategoryLibraryOptions('hasDownloadedChapters', c)}
                            />
                            <ThreeStateCheckboxInput
                                label={t`Bookmarked`}
                                checked={categoryLibraryOptions.hasBookmarkedChapters}
                                onChange={(c) => updateCategoryLibraryOptions('hasBookmarkedChapters', c)}
                            />
                            <ThreeStateCheckboxInput
                                label={t`Duplicate chapters`}
                                checked={categoryLibraryOptions.hasDuplicateChapters}
                                onChange={(c) => updateCategoryLibraryOptions('hasDuplicateChapters', c)}
                            />
                            <CollapsableFilter
                                title={t`Status`}
                                items={Object.values(MangaStatus).map((status) => (
                                    <ThreeStateCheckboxInput
                                        key={status}
                                        label={t(MANGA_STATUS_TO_TRANSLATION[status])}
                                        checked={categoryLibraryOptions.hasStatus[status]}
                                        onChange={(checked) =>
                                            updateCategoryLibraryOptions('hasStatus', {
                                                ...categoryLibraryOptions.hasStatus,
                                                [status]: checked,
                                            })
                                        }
                                    />
                                ))}
                                isActive={isStatusFilterActive}
                                reset={() => resetFilters(['hasStatus'])}
                            />
                            {!!loggedInTrackers.length && (
                                <CollapsableFilter
                                    title={t`Tracked`}
                                    items={loggedInTrackers.map((tracker) => (
                                        <ThreeStateCheckboxInput
                                            key={tracker.id}
                                            label={tracker.name}
                                            checked={categoryLibraryOptions.hasTrackerBinding.filters[tracker.id]}
                                            onChange={(checked) =>
                                                updateCategoryLibraryOptions('hasTrackerBinding', {
                                                    ...categoryLibraryOptions.hasTrackerBinding,
                                                    filters: {
                                                        ...categoryLibraryOptions.hasTrackerBinding.filters,
                                                        [tracker.id]: checked,
                                                    },
                                                })
                                            }
                                        />
                                    ))}
                                    isActive={isTrackerFilterActive}
                                    reset={() => resetFilters(['hasTrackerBinding'])}
                                    mode={categoryLibraryOptions.hasTrackerBinding.mode}
                                    setMode={(mode) =>
                                        updateCategoryLibraryOptions('hasTrackerBinding', {
                                            ...categoryLibraryOptions.hasTrackerBinding,
                                            mode,
                                        })
                                    }
                                />
                            )}
                            {!!librarySources.length && (
                                <CollapsableFilter
                                    title={t`Source`}
                                    items={librarySources.map((source) => (
                                        <ThreeStateCheckboxInput
                                            key={source.id}
                                            label={source.displayName ?? source.id}
                                            checked={categoryLibraryOptions.hasSource[source.id]}
                                            onChange={(checked) =>
                                                updateCategoryLibraryOptions('hasSource', {
                                                    ...categoryLibraryOptions.hasSource,
                                                    [source.id]: checked,
                                                })
                                            }
                                        />
                                    ))}
                                    isActive={isSourceFilterActive}
                                    reset={() => resetFilters(['hasSource'])}
                                />
                            )}
                            {!!genreEntries.length && (
                                <CollapsableFilter
                                    title={t`Genre`}
                                    items={[
                                        genreEntries.length > 10 && (
                                            <Box key="genre-search" sx={{ mb: 1 }}>
                                                <TextField
                                                    size="small"
                                                    fullWidth
                                                    placeholder={t`Filter genres…`}
                                                    value={genreSearch}
                                                    onChange={(e) => setGenreSearch(e.target.value)}
                                                />
                                            </Box>
                                        ),
                                        ...filteredGenreEntries.map(({ label, count }) => {
                                            const [filterKey, filterState] = getGenreFilterKeyAndState(label);
                                            return (
                                                <ThreeStateCheckboxInput
                                                    key={label}
                                                    label={`${label} (${count})`}
                                                    checked={filterState}
                                                    onChange={(checked) =>
                                                        updateCategoryLibraryOptions('hasGenre', {
                                                            ...categoryLibraryOptions.hasGenre,
                                                            filters: {
                                                                ...categoryLibraryOptions.hasGenre.filters,
                                                                [filterKey]: checked,
                                                            },
                                                        })
                                                    }
                                                />
                                            );
                                        }),
                                    ]}
                                    isActive={isGenreFilterActive}
                                    reset={() => {
                                        setGenreSearch('');
                                        resetFilters(['hasGenre']);
                                    }}
                                    mode={categoryLibraryOptions.hasGenre.mode}
                                    setMode={(mode) =>
                                        updateCategoryLibraryOptions('hasGenre', {
                                            ...categoryLibraryOptions.hasGenre,
                                            mode,
                                        })
                                    }
                                />
                            )}
                            {!!languageEntries.length && (
                                <CollapsableFilter
                                    title={t`Language`}
                                    items={languageEntries.map(({ lang, label, count }) => (
                                        <ThreeStateCheckboxInput
                                            key={lang}
                                            label={`${label} (${count})`}
                                            checked={categoryLibraryOptions.hasLanguage[lang]}
                                            onChange={(checked) =>
                                                updateCategoryLibraryOptions('hasLanguage', {
                                                    ...categoryLibraryOptions.hasLanguage,
                                                    [lang]: checked,
                                                })
                                            }
                                        />
                                    ))}
                                    isActive={isLanguageFilterActive}
                                    reset={() => resetFilters(['hasLanguage'])}
                                />
                            )}
                            <CollapsableFilter
                                title={t`Minimum rating`}
                                items={[
                                    <Box key="rating-filter-controls" sx={{ pt: 0.5 }}>
                                        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                                            {RATING_FILTER_PRESETS.map(([threshold, label]) => {
                                                const isSelected =
                                                    threshold === undefined
                                                        ? categoryLibraryOptions.minCommunityRating == null
                                                        : categoryLibraryOptions.minCommunityRating === threshold;
                                                return (
                                                    <Chip
                                                        key={threshold ?? 'any'}
                                                        size="small"
                                                        clickable
                                                        icon={
                                                            threshold != null ? (
                                                                <StarRoundedIcon sx={{ fontSize: 15 }} />
                                                            ) : undefined
                                                        }
                                                        label={t(label)}
                                                        color={isSelected ? 'primary' : 'default'}
                                                        variant={isSelected ? 'filled' : 'outlined'}
                                                        onClick={() => {
                                                            if (threshold == null || isSelected) {
                                                                resetFilters(['minCommunityRating']);
                                                            } else {
                                                                updateCategoryLibraryOptions(
                                                                    'minCommunityRating',
                                                                    threshold,
                                                                );
                                                            }
                                                        }}
                                                    />
                                                );
                                            })}
                                        </Stack>
                                        {ratingSyncBlock}
                                    </Box>,
                                ]}
                                isActive={isRatingFilterActive}
                                reset={() => resetFilters(['minCommunityRating'])}
                            />
                            <CollapsableFilter
                                title={t`Chapter count`}
                                items={[
                                    <Stack key="chapter-count-controls" spacing={1.25} sx={{ pt: 0.5 }}>
                                        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                                            {CHAPTER_COUNT_PRESETS.map(({ label, min, max }) => {
                                                const isSelected =
                                                    min == null && max == null
                                                        ? categoryLibraryOptions.minChapterCount == null &&
                                                          categoryLibraryOptions.maxChapterCount == null
                                                        : categoryLibraryOptions.minChapterCount === min &&
                                                          categoryLibraryOptions.maxChapterCount === max;
                                                return (
                                                    <Chip
                                                        key={`${min ?? 'none'}-${max ?? 'none'}`}
                                                        size="small"
                                                        clickable
                                                        label={t(label)}
                                                        color={isSelected ? 'primary' : 'default'}
                                                        variant={isSelected ? 'filled' : 'outlined'}
                                                        onClick={() => {
                                                            if ((min == null && max == null) || isSelected) {
                                                                resetFilters(['minChapterCount', 'maxChapterCount']);
                                                            } else {
                                                                updateChapterCountBounds(min, max);
                                                            }
                                                        }}
                                                    />
                                                );
                                            })}
                                        </Stack>
                                        <Stack direction="row" spacing={1}>
                                            <TextField
                                                size="small"
                                                type="number"
                                                label={t`Min`}
                                                value={minChapInput}
                                                onChange={(e) => setMinChapInput(e.target.value)}
                                                onBlur={() =>
                                                    updateChapterCountBounds(
                                                        parseBoundInput(minChapInput),
                                                        parseBoundInput(maxChapInput),
                                                    )
                                                }
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        updateChapterCountBounds(
                                                            parseBoundInput(minChapInput),
                                                            parseBoundInput(maxChapInput),
                                                        );
                                                    }
                                                }}
                                                slotProps={{ htmlInput: { min: 0 } }}
                                                sx={{ width: 110 }}
                                            />
                                            <TextField
                                                size="small"
                                                type="number"
                                                label={t`Max`}
                                                value={maxChapInput}
                                                onChange={(e) => setMaxChapInput(e.target.value)}
                                                onBlur={() =>
                                                    updateChapterCountBounds(
                                                        parseBoundInput(minChapInput),
                                                        parseBoundInput(maxChapInput),
                                                    )
                                                }
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        updateChapterCountBounds(
                                                            parseBoundInput(minChapInput),
                                                            parseBoundInput(maxChapInput),
                                                        );
                                                    }
                                                }}
                                                slotProps={{ htmlInput: { min: 0 } }}
                                                sx={{ width: 110 }}
                                            />
                                        </Stack>
                                    </Stack>,
                                ]}
                                isActive={isChapterCountFilterActive}
                                reset={() => resetFilters(['minChapterCount', 'maxChapterCount'])}
                            />
                        </>
                    );
                }
                if (key === 'sort') {
                    return (
                        <>
                            {SORT_OPTIONS.map(([mode, label]) => (
                                <SortRadioInput
                                    key={mode}
                                    label={t(label)}
                                    checked={categoryLibraryOptions.sortBy === mode}
                                    checkedIcon={mode === 'random' ? <Replay color="primary" /> : undefined}
                                    sortDescending={categoryLibraryOptions.sortDesc}
                                    onClick={() => {
                                        if (mode !== categoryLibraryOptions.sortBy) {
                                            if (DESC_DEFAULT_SORT_MODES.has(mode)) {
                                                batchUpdateCategoryMetadata([
                                                    {
                                                        categories: [category],
                                                        update: [
                                                            { key: 'sortBy', value: mode },
                                                            { key: 'sortDesc', value: true },
                                                        ],
                                                    },
                                                ]).catch((e) =>
                                                    Notifications.error(t`Failed to save changes`, getErrorMessage(e)),
                                                );
                                            } else {
                                                updateCategoryLibraryOptions('sortBy', mode);
                                            }
                                        } else {
                                            updateCategoryLibraryOptions('sortDesc', !categoryLibraryOptions.sortDesc);
                                        }
                                    }}
                                />
                            ))}
                            {categoryLibraryOptions.sortBy === 'communityRating' && ratingSyncBlock}
                        </>
                    );
                }
                if (key === 'display') {
                    return (
                        <>
                            <FormLabel>{t`Display mode`}</FormLabel>
                            <RadioGroup
                                onChange={(e) => updateMetadataServerSettings('gridLayout', Number(e.target.value))}
                                value={gridLayout}
                            >
                                <RadioInput
                                    label={t`Compact grid`}
                                    value={GridLayout.Compact}
                                    checked={gridLayout == null || gridLayout === GridLayout.Compact}
                                />
                                <RadioInput
                                    label={t`Comfortable grid`}
                                    value={GridLayout.Comfortable}
                                    checked={gridLayout === GridLayout.Comfortable}
                                />
                                <RadioInput
                                    label={t`List`}
                                    value={GridLayout.List}
                                    checked={gridLayout === GridLayout.List}
                                />
                            </RadioGroup>
                            <FormLabel sx={{ mt: 2 }}>{t`Badges`}</FormLabel>
                            <CheckboxInput
                                label={t`Unread badges`}
                                checked={showUnreadBadge}
                                onChange={() => updateMetadataServerSettings('showUnreadBadge', !showUnreadBadge)}
                            />
                            <CheckboxInput
                                label={t`Download badges`}
                                checked={showDownloadBadge}
                                onChange={() => updateMetadataServerSettings('showDownloadBadge', !showDownloadBadge)}
                            />
                            <CheckboxInput
                                label={t`Rating badges`}
                                checked={showRatingBadge}
                                onChange={() => updateMetadataServerSettings('showRatingBadge', !showRatingBadge)}
                            />
                            <FormLabel sx={{ mt: 2 }}>{t`Tabs`}</FormLabel>
                            <CheckboxInput
                                label={t`Show number of items`}
                                checked={showTabSize}
                                onChange={() => setSettingValue('showTabSize', !showTabSize)}
                            />
                            <FormLabel sx={{ mt: 2 }}>{t`Other`}</FormLabel>
                            <CheckboxInput
                                label={t`Show continue reading button`}
                                checked={showContinueReadingButton}
                                onChange={() =>
                                    updateMetadataServerSettings(
                                        'showContinueReadingButton',
                                        !showContinueReadingButton,
                                    )
                                }
                            />
                        </>
                    );
                }
                return null;
            }}
        />
    );
};
