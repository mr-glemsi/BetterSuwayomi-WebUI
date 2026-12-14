/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import StarRoundedIcon from '@mui/icons-material/StarRounded';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { Metadata } from '@/base/components/texts/Metadata.tsx';
import { formatCompactVoteCount } from '@/features/manga/components/details/MangaRating.utils.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';

export const MangaRatingRow = ({ mangaId }: { mangaId: number }) => {
    const { t } = useLingui();
    const { data } = requestManager.useGetMangaRating(mangaId, {
        fetchPolicy: 'cache-first',
        errorPolicy: 'ignore',
    });

    const rating = data?.mangaRating;
    if (!rating) {
        return null;
    }

    const compactVotes = formatCompactVoteCount(rating.voteCount);
    const titlePart = rating.matchedTitle ? ` • ${rating.matchedTitle}` : '';
    const countPart = rating.voteCount ? ` (${rating.voteCount.toLocaleString()})` : '';
    const tooltipText = `${rating.provider}${titlePart}${countPart}`;

    const content = (
        <CustomTooltip title={tooltipText}>
            <Stack
                component="span"
                sx={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 0.75,
                    display: 'inline-flex',
                    verticalAlign: 'middle',
                }}
            >
                <Box
                    component="img"
                    src={requestManager.getValidImgUrlFor(rating.iconUrl)}
                    alt={rating.provider}
                    sx={{
                        width: 16,
                        height: 16,
                        borderRadius: '3px',
                        objectFit: 'contain',
                        flexShrink: 0,
                    }}
                />
                <StarRoundedIcon sx={{ fontSize: 16, color: 'warning.main', flexShrink: 0 }} />
                <Typography
                    component="span"
                    variant="body2"
                    sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
                >
                    {rating.displayScore}
                </Typography>
                {compactVotes && (
                    <Typography
                        component="span"
                        variant="caption"
                        sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
                    >
                        ({compactVotes})
                    </Typography>
                )}
            </Stack>
        </CustomTooltip>
    );

    return (
        <Metadata
            title={t`Rating`}
            stackProps={{ sx: { alignItems: 'center' } }}
            valueProps={{ component: 'div' }}
            value={
                rating.url ? (
                    <Link href={rating.url} target="_blank" rel="noreferrer" underline="hover" color="inherit">
                        {content}
                    </Link>
                ) : (
                    content
                )
            }
        />
    );
};
