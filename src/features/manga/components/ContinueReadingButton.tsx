/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Button from '@mui/material/Button';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { Link } from 'react-router-dom';
import { Chapters } from '@/features/chapter/services/Chapters.ts';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';
import type {
    ChapterMangaInfo,
    ChapterNameInfo,
    ChapterNumberInfo,
    ChapterReadInfo,
    ChapterScanlatorInfo,
    ChapterSourceOrderInfo,
} from '@/features/chapter/Chapter.types.ts';
import { ContinueReadingTooltip } from '@/features/manga/components/ContinueReadingTooltip.tsx';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';

export const ContinueReadingButton = ({
    showContinueReadingButton,
    chapter,
    mangaLinkTo,
}: {
    showContinueReadingButton: boolean;
    chapter?:
        | (ChapterSourceOrderInfo &
              ChapterReadInfo &
              ChapterNumberInfo &
              ChapterNameInfo &
              ChapterScanlatorInfo &
              ChapterMangaInfo)
        | null;
    mangaLinkTo: string;
}) => {
    if (!showContinueReadingButton || !chapter) {
        return null;
    }

    const { sourceOrder, chapterNumber, name, scanlator } = chapter;

    return (
        <ContinueReadingTooltip
            chapterNumber={chapterNumber}
            name={name}
            sourceOrder={sourceOrder}
            scanlator={scanlator}
        >
            <Button
                {...MUIUtil.preventRippleProp()}
                variant="contained"
                size="small"
                sx={{
                    minWidth: 32,
                    width: 32,
                    height: 32,
                    p: 0,
                    borderRadius: '8px',
                    bgcolor: 'rgba(15, 18, 24, 0.86)',
                    color: '#F8FAFC',
                    border: '1px solid rgba(255, 255, 255, 0.18)',
                    boxShadow: '0 2px 6px rgba(0, 0, 0, 0.45)',
                    '&:hover': {
                        bgcolor: 'primary.main',
                        color: 'primary.contrastText',
                        borderColor: 'primary.main',
                        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.5)',
                    },
                }}
                component={Link}
                to={`${mangaLinkTo}/chapter/${sourceOrder}`}
                state={Chapters.getReaderOpenChapterLocationState(chapter)}
                onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    void ReaderService.openReader(chapter);
                }}
            >
                <PlayArrowIcon fontSize="small" />
            </Button>
        </ContinueReadingTooltip>
    );
};
