/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import { useMemo } from 'react';
import { useLingui } from '@lingui/react/macro';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { FlexWrapButton } from '@/base/components/buttons/FlexWrapButton.tsx';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { getDateString } from '@/base/utils/DateHelper.ts';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import type { MangaIdInfo, MangaStatusInfo } from '@/features/manga/Manga.types.ts';
import { estimateNextRelease } from '@/features/manga/services/NextReleaseEstimator.ts';
import { GET_CHAPTERS_MANGA } from '@/lib/graphql/chapter/ChapterQuery.ts';
import type { GetChaptersMangaQuery, GetChaptersMangaQueryVariables } from '@/lib/graphql/generated/graphql.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';

export const NextReleaseButton = ({ manga }: { manga: MangaIdInfo & MangaStatusInfo }) => {
    const { t } = useLingui();
    const isMobileWidth = MediaQuery.useIsMobileWidth();

    const { data } = requestManager.useGetMangaChapters<GetChaptersMangaQuery, GetChaptersMangaQueryVariables>(
        GET_CHAPTERS_MANGA,
        manga.id,
        { fetchPolicy: 'cache-only' },
    );

    const chapters = data?.chapters.nodes ?? STABLE_EMPTY_ARRAY;
    const estimate = useMemo(() => estimateNextRelease(chapters, manga.status), [chapters, manga.status]);

    if (!estimate) {
        return null;
    }

    let label: string;
    if (estimate.daysUntil <= 0) {
        label = t`Soon`;
    } else if (estimate.daysUntil === 1) {
        label = t`Tomorrow`;
    } else {
        label = t`In ${estimate.daysUntil} days`;
    }

    const expectedDateStr = getDateString(estimate.expectedDate.getTime());
    const tooltip = t`${expectedDateStr} (~every ${estimate.intervalDays}d)`;

    return (
        <CustomTooltip title={tooltip}>
            <FlexWrapButton
                size={isMobileWidth ? 'small' : 'medium'}
                variant="outlined"
                color={estimate.daysUntil <= 1 ? 'primary' : 'inherit'}
                sx={{ cursor: 'default' }}
            >
                <HourglassEmptyIcon />
                {label}
            </FlexWrapButton>
        </CustomTooltip>
    );
};
