/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import StarRoundedIcon from '@mui/icons-material/StarRounded';
import { styled } from '@mui/material/styles';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import type { MangaCardMode } from '@/features/manga/Manga.types.ts';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { useMetadataServerSettings } from '@/features/settings/services/ServerSettingsMetadata.ts';
import type { MangaRatingInfo } from '@/lib/graphql/manga/MangaQuery.ts';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';

const BadgeContainer = styled('div')({
    display: 'inline-flex',
    alignItems: 'center',
    height: 'fit-content',
    borderRadius: '8px',
    overflow: 'hidden',
    boxShadow: '0 2px 6px rgba(0, 0, 0, 0.45)',
    border: '1px solid rgba(255, 255, 255, 0.18)',
    '&:empty': {
        display: 'none',
    },
});

const Badge = styled(Typography)({
    fontSize: '0.75rem',
    fontWeight: 700,
    lineHeight: 1.25,
    letterSpacing: '0.01em',
    fontVariantNumeric: 'tabular-nums',
    padding: '3px 7px',
    minWidth: '24px',
    textAlign: 'center',
});

export const MangaBadges = ({
    inLibraryIndicator,
    updateLibraryState,
    isInLibrary,
    unread,
    downloadCount,
    rating,
    mode,
}: {
    inLibraryIndicator?: boolean;
    updateLibraryState: () => void;
    isInLibrary: boolean;
    unread?: number;
    downloadCount?: number;
    rating?: MangaRatingInfo | null;
    mode: MangaCardMode;
}) => {
    const { t } = useLingui();

    const isTouchDevice = MediaQuery.useIsTouchDevice();

    const {
        settings: { showUnreadBadge, showDownloadBadge, showRatingBadge },
    } = useMetadataServerSettings();

    let compactRatingLabel: string | null = null;
    if (rating != null) {
        compactRatingLabel = rating.maxScore === 100 ? `${Math.round(rating.score)}%` : rating.score.toFixed(1);
    }

    return (
        <BadgeContainer>
            {!isTouchDevice && inLibraryIndicator && mode === 'source' && (
                <Button
                    className="source-manga-library-state-button"
                    component="div"
                    variant="contained"
                    size="small"
                    {...MUIUtil.preventRippleProp()}
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        updateLibraryState();
                    }}
                    sx={{
                        display: 'none',
                        animation: 'bs-fade-in 130ms cubic-bezier(0.2, 0, 0, 1)',
                    }}
                    color={isInLibrary ? 'error' : 'primary'}
                >
                    {isInLibrary ? t`Remove from the library` : t`Add To Library`}
                </Button>
            )}
            {inLibraryIndicator && isInLibrary && (
                <Badge
                    className="source-manga-library-state-indicator"
                    sx={{ backgroundColor: 'primary.main', color: 'primary.contrastText', px: 1 }}
                >
                    {t`In Library`}
                </Badge>
            )}
            {((showUnreadBadge && mode === 'default') || mode === 'duplicate') && (unread ?? 0) > 0 && (
                <Badge sx={{ backgroundColor: 'rgba(15, 18, 24, 0.88)', color: '#F8FAFC' }}>{unread}</Badge>
            )}
            {((showDownloadBadge && mode === 'default') || mode === 'duplicate') && (downloadCount ?? 0) > 0 && (
                <Badge sx={{ backgroundColor: 'primary.main', color: 'primary.contrastText' }}>{downloadCount}</Badge>
            )}
            {showRatingBadge && mode === 'default' && rating != null && compactRatingLabel != null && (
                <CustomTooltip title={`${rating.provider}: ${rating.displayScore}`}>
                    <Badge
                        sx={{
                            backgroundColor: 'rgba(15, 18, 24, 0.88)',
                            color: '#FBBF24',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                        }}
                    >
                        <StarRoundedIcon sx={{ fontSize: '0.85rem', color: '#FBBF24' }} />
                        {compactRatingLabel}
                    </Badge>
                </CustomTooltip>
            )}
        </BadgeContainer>
    );
};
