/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';
import CloseIcon from '@mui/icons-material/Close';
import DeleteForeverIcon from '@mui/icons-material/DeleteForever';
import DeleteIcon from '@mui/icons-material/Delete';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import DeselectIcon from '@mui/icons-material/Deselect';
import SelectAllIcon from '@mui/icons-material/SelectAll';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { StyledGroupedVirtuoso } from '@/base/components/virtuoso/StyledGroupedVirtuoso.tsx';
import { StyledGroupHeader } from '@/base/components/virtuoso/StyledGroupHeader.tsx';
import { StyledGroupItemWrapper } from '@/base/components/virtuoso/StyledGroupItemWrapper.tsx';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { VirtuosoUtil } from '@/lib/virtuoso/Virtuoso.util.tsx';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { ChapterHistoryCard } from '@/features/history/components/ChapterHistoryCard.tsx';
import { Chapters } from '@/features/chapter/services/Chapters.ts';
import { useAppTitleAndAction } from '@/features/navigation-bar/hooks/useAppTitleAndAction.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import uniqBy from 'lodash/fp/uniqBy';
import mapValues from 'lodash/fp/mapValues';
import { epochToDate, getDateString } from '@/base/utils/DateHelper.ts';
import difference from 'lodash/fp/difference';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { Notifications } from '@/base/notification/Notifications.ts';

export const History: React.FC = () => {
    const { t } = useLingui();

    const [isSelectionMode, setIsSelectionMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());

    const {
        data: chapterHistoryData,
        loading: isLoading,
        error,
        fetchMore,
        refetch,
    } = requestManager.useGetRecentlyReadChapters(undefined, {
        fetchPolicy: 'cache-and-network',
    });
    const hasNextPage = !!chapterHistoryData?.chapters.pageInfo.hasNextPage;

    const allReadEntries = chapterHistoryData?.chapters.nodes ?? STABLE_EMPTY_ARRAY;
    const readEntries = useMemo(() => uniqBy('mangaId', allReadEntries), [allReadEntries]);
    const allLoadedChapterIds = useMemo(() => allReadEntries.map((entry) => entry.id), [allReadEntries]);

    useEffect(() => {
        const loadedSet = new Set(allLoadedChapterIds);
        setSelectedIds((prev) => {
            let changed = false;
            const next = new Set<number>();
            for (const id of prev) {
                if (loadedSet.has(id)) {
                    next.add(id);
                } else {
                    changed = true;
                }
            }
            return changed ? next : prev;
        });
    }, [allLoadedChapterIds]);

    const [prevReadEntriesLength, setPrevReadEntriesLength] = useState(0);

    const [lastReadEntriesByGroup, otherEntriesByMangaByGroup] = useMemo(() => {
        const groupedEntries = Chapters.groupByDate(allReadEntries, 'lastReadAt');

        const mangaIdByGroup = mapValues(
            (groupEntries) => uniqBy('mangaId', groupEntries).map((entry) => entry.mangaId),
            groupedEntries,
        );

        const entriesByMangaByGroup = mapValues(
            (entries) => Object.groupBy(entries!, (entry) => entry.mangaId),
            groupedEntries,
        );

        const lastReadEntryByMangaByGroup = mapValues(
            (entriesByManga) => mapValues((mangaEntries) => [mangaEntries![0]], entriesByManga),
            entriesByMangaByGroup,
        );

        const lastReadEntryByGroup = mapValues(
            (lastReadEntryByManga) =>
                Object.values(lastReadEntryByManga)
                    .flat()
                    .toSorted((a, b) => {
                        const groupMangaIds = mangaIdByGroup[getDateString(epochToDate(Number(a.lastReadAt)))];

                        return groupMangaIds.indexOf(a.mangaId) - groupMangaIds.indexOf(b.mangaId);
                    }),
            lastReadEntryByMangaByGroup,
        );

        const remainingEntriesByMangaByGroup = mapValues(
            (entriesByManga) =>
                mapValues(
                    (mangaEntries) =>
                        difference(
                            mangaEntries!,
                            lastReadEntryByMangaByGroup[
                                getDateString(epochToDate(Number(mangaEntries![0].lastReadAt)))
                            ]![mangaEntries![0].mangaId],
                        ),
                    entriesByManga,
                ),
            entriesByMangaByGroup,
        );

        return [Object.entries(lastReadEntryByGroup), remainingEntriesByMangaByGroup];
    }, [allReadEntries]);

    const filteredOutAllItemsOfFetchedPage = allReadEntries.length > 0 && readEntries.length === prevReadEntriesLength;

    const lastReadEntriesGroupCounts = useMemo(
        () => lastReadEntriesByGroup.flatMap((entriesByGroup) => entriesByGroup[VirtuosoUtil.ITEMS].length),
        [lastReadEntriesByGroup],
    );
    const lastReadEntries = useMemo(
        () => lastReadEntriesByGroup.flatMap((entriesByGroup) => entriesByGroup[VirtuosoUtil.ITEMS]),
        [lastReadEntriesByGroup],
    );

    const computeLastReadEntryItemKey = VirtuosoUtil.useCreateGroupedComputeItemKey(
        lastReadEntriesGroupCounts,
        useCallback((index) => lastReadEntriesByGroup[index][VirtuosoUtil.GROUP], [lastReadEntriesByGroup]),
        useCallback((index) => lastReadEntries[index].id, [lastReadEntries]),
    );

    const loadMore = useCallback(() => {
        if (!hasNextPage) {
            return;
        }

        fetchMore({ variables: { offset: allReadEntries.length } }).then(() =>
            setPrevReadEntriesLength(readEntries.length),
        );
    }, [hasNextPage, allReadEntries.length, readEntries.length]);

    useEffect(() => {
        if (filteredOutAllItemsOfFetchedPage && hasNextPage && !isLoading) {
            loadMore();
        }
    }, [filteredOutAllItemsOfFetchedPage, isLoading, hasNextPage, loadMore]);

    const handleToggleSelect = useCallback((chapterIds: number[], shouldSelect: boolean) => {
        setIsSelectionMode(true);
        setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const id of chapterIds) {
                if (shouldSelect) {
                    next.add(id);
                } else {
                    next.delete(id);
                }
            }
            return next;
        });
    }, []);

    const exitSelectionMode = useCallback(() => {
        setIsSelectionMode(false);
        setSelectedIds(new Set());
    }, []);

    const areAllSelected = allLoadedChapterIds.length > 0 && selectedIds.size >= allLoadedChapterIds.length;

    const handleSelectAllToggle = useCallback(() => {
        if (areAllSelected) {
            setSelectedIds(new Set());
            return;
        }
        setSelectedIds(new Set(allLoadedChapterIds));
    }, [areAllSelected, allLoadedChapterIds]);

    const selectedMangas = useMemo(() => {
        const byId = new Map<number, { id: number; inLibrary: boolean }>();
        for (const entry of allReadEntries) {
            if (selectedIds.has(entry.id) && !byId.has(entry.mangaId)) {
                byId.set(entry.mangaId, { id: entry.mangaId, inLibrary: entry.manga.inLibrary });
            }
        }
        return [...byId.values()];
    }, [allReadEntries, selectedIds]);

    const handlePurgeSelectedData = useCallback(async () => {
        if (!selectedMangas.length) {
            return;
        }

        const libraryCount = selectedMangas.filter((m) => m.inLibrary).length;
        const nonLibraryCount = selectedMangas.length - libraryCount;
        let message: string;
        if (libraryCount > 0 && nonLibraryCount > 0) {
            message = t`Permanently wipe all reading data, read status, bookmarks, caches, OCR/AI cache, and downloads for ${selectedMangas.length} manga? ${libraryCount} library manga will remain in your library as if freshly added, while ${nonLibraryCount} non-library manga will be completely deleted.`;
        } else if (libraryCount > 0) {
            message = t`Permanently reset all reading history, read status, bookmarks, page cache, OCR/AI cache, and downloads for ${libraryCount} library manga? They will remain in your library as if freshly added.`;
        } else {
            message = t`Permanently delete all data (history, read status, bookmarks, cover, page cache, OCR/AI cache, downloads, and database records) for ${nonLibraryCount} manga? This cannot be undone.`;
        }

        try {
            await Confirmation.show({
                title: t`Delete all data`,
                message,
                actions: {
                    confirm: {
                        title: t`Delete all data`,
                    },
                },
            });
            const res = await requestManager.purgeMangaData({
                mangaIds: selectedMangas.map((m) => m.id),
            }).response;
            if (res.error) {
                throw res.error;
            }
            const payload = res.data?.purgeMangaData;
            const freedBytes = Number(payload?.freedBytes ?? 0);
            let freedLabel = `${freedBytes} B`;
            if (freedBytes >= 1024 * 1024) {
                freedLabel = `${(freedBytes / (1024 * 1024)).toFixed(1)} MB`;
            } else if (freedBytes >= 1024) {
                freedLabel = `${Math.round(freedBytes / 1024)} KB`;
            }
            exitSelectionMode();
            await refetch();
            Notifications.show(t`Deleted all data for ${selectedMangas.length} manga (${freedLabel} freed)`, {
                variant: 'success',
            });
        } catch (err) {
            if (err) {
                Notifications.error(t`Failed to delete manga data`, getErrorMessage(err));
            }
        }
    }, [selectedMangas, t, exitSelectionMode, refetch]);

    const handleDeleteSelected = useCallback(async () => {
        if (!selectedIds.size) {
            return;
        }

        try {
            await Confirmation.show({
                title: t`Remove from history`,
                message: t`Remove ${selectedIds.size} selected entries from history? Chapters will remain marked as read.`,
                actions: {
                    confirm: {
                        title: t`Remove`,
                    },
                },
            });
            const res = await requestManager.clearHistory([...selectedIds]).response;
            if (res.error) {
                throw res.error;
            }
            exitSelectionMode();
            await refetch();
            Notifications.info(t`History entries removed`);
        } catch (err) {
            if (err) {
                Notifications.error(t`Failed to remove history entries`, getErrorMessage(err));
            }
        }
    }, [selectedIds, t, exitSelectionMode, refetch]);

    const handleClearAllHistory = useCallback(async () => {
        try {
            await Confirmation.show({
                title: t`Clear all history`,
                message: t`Remove all reading history? Chapters will remain marked as read.`,
                actions: {
                    confirm: {
                        title: t`Clear`,
                    },
                },
            });
            const res = await requestManager.clearHistory().response;
            if (res.error) {
                throw res.error;
            }
            exitSelectionMode();
            await refetch();
            Notifications.info(t`History cleared`);
        } catch (err) {
            if (err) {
                Notifications.error(t`Failed to clear history`, getErrorMessage(err));
            }
        }
    }, [t, exitSelectionMode, refetch]);

    const appBarTitle = isSelectionMode ? t`${selectedIds.size} selected` : t`History`;

    const appBarAction = useMemo(() => {
        if (isSelectionMode) {
            return (
                <Stack sx={{ flexDirection: 'row', alignItems: 'center' }}>
                    <CustomTooltip title={areAllSelected ? t`Deselect all` : t`Select all`}>
                        <IconButton
                            onClick={handleSelectAllToggle}
                            color="inherit"
                            aria-label={areAllSelected ? t`Deselect all` : t`Select all`}
                        >
                            {areAllSelected ? <DeselectIcon /> : <SelectAllIcon />}
                        </IconButton>
                    </CustomTooltip>
                    <CustomTooltip title={t`Remove selected`} disabled={selectedIds.size === 0}>
                        <span>
                            <IconButton
                                onClick={handleDeleteSelected}
                                disabled={selectedIds.size === 0}
                                color="inherit"
                                aria-label={t`Remove selected`}
                            >
                                <DeleteIcon />
                            </IconButton>
                        </span>
                    </CustomTooltip>
                    <CustomTooltip title={t`Delete all data`} disabled={selectedMangas.length === 0}>
                        <span>
                            <IconButton
                                onClick={handlePurgeSelectedData}
                                disabled={selectedMangas.length === 0}
                                color="error"
                                aria-label={t`Delete all data`}
                            >
                                <DeleteForeverIcon />
                            </IconButton>
                        </span>
                    </CustomTooltip>
                    <CustomTooltip title={t`Cancel`}>
                        <IconButton onClick={exitSelectionMode} color="inherit" aria-label={t`Cancel`}>
                            <CloseIcon />
                        </IconButton>
                    </CustomTooltip>
                </Stack>
            );
        }

        if (!readEntries.length) {
            return null;
        }

        return (
            <Stack sx={{ flexDirection: 'row', alignItems: 'center' }}>
                <CustomTooltip title={t`Select`}>
                    <IconButton onClick={() => setIsSelectionMode(true)} color="inherit" aria-label={t`Select`}>
                        <CheckBoxOutlinedIcon />
                    </IconButton>
                </CustomTooltip>
                <CustomTooltip title={t`Clear history`}>
                    <IconButton onClick={handleClearAllHistory} color="inherit" aria-label={t`Clear history`}>
                        <DeleteSweepIcon />
                    </IconButton>
                </CustomTooltip>
            </Stack>
        );
    }, [
        isSelectionMode,
        areAllSelected,
        selectedIds.size,
        selectedMangas.length,
        readEntries.length,
        handleSelectAllToggle,
        handleDeleteSelected,
        handlePurgeSelectedData,
        exitSelectionMode,
        handleClearAllHistory,
        t,
    ]);

    useAppTitleAndAction(appBarTitle, appBarAction, [appBarTitle, appBarAction]);

    const virtuosoComponents = useMemo(
        () => ({
            Footer: () => (isLoading ? <LoadingPlaceholder usePadding /> : null),
        }),
        [isLoading],
    );

    if (error) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load data`}
                messageExtra={getErrorMessage(error)}
                retry={() => refetch().catch(defaultPromiseErrorHandler('History::refetch'))}
            />
        );
    }

    if (!isLoading && readEntries.length === 0) {
        return <EmptyViewAbsoluteCentered message={t`You have not read any series yet.`} />;
    }

    return (
        <StyledGroupedVirtuoso
            persistKey="history"
            components={virtuosoComponents}
            endReached={loadMore}
            groupCounts={lastReadEntriesGroupCounts}
            groupContent={(index) => (
                <StyledGroupHeader isFirstItem={index === 0}>
                    <Typography variant="h5" component="h2">
                        {lastReadEntriesByGroup[index][VirtuosoUtil.GROUP]}
                    </Typography>
                </StyledGroupHeader>
            )}
            computeItemKey={computeLastReadEntryItemKey}
            itemContent={(index) => {
                const entry = lastReadEntries[index];
                const groupOtherChapters =
                    otherEntriesByMangaByGroup[getDateString(epochToDate(Number(entry.lastReadAt)))][entry.mangaId] ??
                    STABLE_EMPTY_ARRAY;
                const cardChapterIds = [entry.id, ...groupOtherChapters.map((other) => other.id)];
                const selectedInCardCount = cardChapterIds.filter((id) => selectedIds.has(id)).length;
                const isCardSelected = isSelectionMode ? selectedInCardCount === cardChapterIds.length : null;
                const isCardIndeterminate =
                    isSelectionMode && selectedInCardCount > 0 && selectedInCardCount < cardChapterIds.length;

                return (
                    <StyledGroupItemWrapper>
                        <ChapterHistoryCard
                            chapter={entry}
                            otherChapters={groupOtherChapters}
                            selected={isCardSelected}
                            indeterminate={isCardIndeterminate}
                            selectedChapterIds={selectedIds}
                            onToggleSelect={handleToggleSelect}
                        />
                    </StyledGroupItemWrapper>
                );
            }}
        />
    );
};
