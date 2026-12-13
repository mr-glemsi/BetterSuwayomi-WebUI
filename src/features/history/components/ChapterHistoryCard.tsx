/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Box from '@mui/material/Box';
import CardActionArea from '@mui/material/CardActionArea';
import Card from '@mui/material/Card';
import Checkbox from '@mui/material/Checkbox';
import { Link } from 'react-router-dom';
import { memo, useState } from 'react';
import { DownloadStateIndicatorCircular } from '@/base/components/downloads/DownloadStateIndicatorCircular.tsx';
import type { ChapterHistoryListFieldsFragment } from '@/lib/graphql/generated/graphql.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { Chapters } from '@/features/chapter/services/Chapters.ts';
import { epochToDate, timeFormatter } from '@/base/utils/DateHelper.ts';
import { ChapterCardThumbnail } from '@/features/chapter/components/cards/ChapterCardThumbnail.tsx';
import { ChapterCardMetadata } from '@/features/chapter/components/cards/ChapterCardMetadata.tsx';
import { ChapterDownloadButton } from '@/features/chapter/components/buttons/ChapterDownloadButton.tsx';
import { ChapterDownloadRetryButton } from '@/features/chapter/components/buttons/ChapterDownloadRetryButton.tsx';
import { ListCardContent } from '@/base/components/lists/cards/ListCardContent';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import Collapse from '@mui/material/Collapse';
import { Virtuoso } from 'react-virtuoso';
import Stack from '@mui/material/Stack';
import { ChapterCardExpandButton } from '@/features/chapter/components/buttons/ChapterCardExpandButton.tsx';
import { usePress } from '@/base/hooks/usePress.ts';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';

export const ChapterHistoryCard = memo(
    ({
        chapter,
        otherChapters = STABLE_EMPTY_ARRAY,
        selected = null,
        indeterminate = false,
        selectedChapterIds,
        onToggleSelect,
    }: {
        chapter: ChapterHistoryListFieldsFragment;
        otherChapters?: ChapterHistoryListFieldsFragment[];
        selected?: boolean | null;
        indeterminate?: boolean;
        selectedChapterIds?: Set<number>;
        onToggleSelect?: (chapterIds: number[], shouldSelect: boolean) => void;
    }) => {
        const { manga } = chapter;

        const [isExpanded, setIsExpanded] = useState(false);

        const isGroup = !!otherChapters.length;
        const isSelecting = selected !== null && selected !== undefined;
        const cardChapterIds = [chapter.id, ...otherChapters.map((other) => other.id)];

        const longPressBind = usePress({
            onLongPress: (event) => {
                event.preventDefault();
                event.stopPropagation();
                onToggleSelect?.(cardChapterIds, !selected);
            },
            onPress: (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (isSelecting) {
                    onToggleSelect?.(cardChapterIds, !selected);
                    return;
                }
                ReaderService.openReader(chapter);
            },
        });

        return (
            <Card>
                <CardActionArea
                    component={Link}
                    to={AppRoutes.reader.path(chapter.manga.id, chapter.sourceOrder)}
                    state={Chapters.getReaderOpenChapterLocationState(chapter)}
                    sx={MUIUtil.mergeSx(MediaQuery.preventMobileContextMenuSx(), {
                        color: (theme) => theme.vars.palette.text[chapter.isRead ? 'disabled' : 'primary'],
                    })}
                    {...longPressBind()}
                >
                    <ListCardContent sx={{ justifyContent: 'space-between' }}>
                        <Box sx={{ display: 'flex', flexGrow: 1, gap: 1, alignItems: 'center' }}>
                            <ChapterCardThumbnail
                                mangaId={manga.id}
                                sourceId={manga.sourceId}
                                mangaTitle={manga.title}
                                thumbnailUrl={manga.thumbnailUrl}
                                thumbnailUrlLastFetched={manga.thumbnailUrlLastFetched}
                                isGroup={isGroup}
                            />

                            <Stack>
                                <ChapterCardMetadata
                                    title={manga.title}
                                    secondaryText={chapter.scanlator}
                                    ternaryText={`${chapter.name} — ${timeFormatter.format(epochToDate(Number(chapter.lastReadAt)).valueOf())}${
                                        Chapters.isPartiallyRead(chapter)
                                            ? ` — ${Chapters.getProgressString(chapter)}`
                                            : ''
                                    }`}
                                />
                                {isGroup && (
                                    <ChapterCardExpandButton
                                        count={otherChapters.length}
                                        expanded={isExpanded}
                                        setExpanded={setIsExpanded}
                                    />
                                )}
                            </Stack>
                        </Box>
                        {isSelecting ? (
                            <Checkbox
                                checked={!!selected}
                                indeterminate={!!indeterminate && !selected}
                                sx={{ pointerEvents: 'none' }}
                            />
                        ) : (
                            <>
                                <DownloadStateIndicatorCircular chapterId={chapter.id} />
                                <ChapterDownloadRetryButton chapterId={chapter.id} />
                                <ChapterDownloadButton chapterId={chapter.id} isDownloaded={chapter.isDownloaded} />
                            </>
                        )}
                    </ListCardContent>
                </CardActionArea>
                {isGroup && (
                    <Collapse in={isExpanded}>
                        <Virtuoso
                            useWindowScroll
                            data={otherChapters}
                            computeItemKey={(index) => otherChapters[index].id}
                            itemContent={(_index, otherChapter) => (
                                <ChapterHistoryCard
                                    chapter={otherChapter}
                                    selected={isSelecting ? !!selectedChapterIds?.has(otherChapter.id) : null}
                                    selectedChapterIds={selectedChapterIds}
                                    onToggleSelect={onToggleSelect}
                                />
                            )}
                        />
                    </Collapse>
                )}
            </Card>
        );
    },
);
