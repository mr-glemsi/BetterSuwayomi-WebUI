/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Link from '@mui/material/Link';
import { Link as RouterLink } from 'react-router-dom';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import { styled } from '@mui/material/styles';
import { memo, useRef } from 'react';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { SpinnerImage } from '@/base/components/SpinnerImage.tsx';
import { MangaOptionButton } from '@/features/manga/components/MangaOptionButton.tsx';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import type { SpecificMangaCardProps } from '@/features/manga/Manga.types.ts';
import { TypographyMaxLines } from '@/base/components/texts/TypographyMaxLines.tsx';
import { MANGA_COVER_ASPECT_RATIO } from '@/features/manga/Manga.constants.ts';
import { GridLayout } from '@/base/Base.types.ts';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';
import { preloadRoutePath } from '@/base/AppRoutePreload.ts';

const BottomGradient = styled('div')({
    position: 'absolute',
    bottom: 0,
    width: '100%',
    height: '30%',
    background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 100%)',
});

const BottomGradientDoubledDown = styled('div')({
    position: 'absolute',
    bottom: 0,
    width: '100%',
    height: '20%',
    background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 100%)',
});

export const MangaGridCard = memo(
    ({
        manga,
        longPressBind,
        popupState,
        mangaLinkTo,
        selected,
        inLibraryIndicator,
        isInLibrary,
        gridLayout,
        handleSelection,
        continueReadingButton,
        mangaBadges,
        mode,
        sourceCount: sourceCountProp,
        getSourceCount,
        onOpenSourcePicker,
    }: SpecificMangaCardProps) => {
        const { t } = useLingui();
        const isTouchDevice = MediaQuery.useIsTouchDevice();
        const optionButtonRef = useRef<HTMLButtonElement>(null);

        const { id, title } = manga;
        const sourceCount = sourceCountProp ?? getSourceCount?.(id) ?? 1;

        return (
            <Link
                component={RouterLink}
                {...longPressBind(() => popupState.open(optionButtonRef.current))}
                to={mangaLinkTo}
                state={Mangas.createLocationState(manga, mode)}
                onPointerEnter={() => preloadRoutePath(mangaLinkTo)}
                onFocus={() => preloadRoutePath(mangaLinkTo)}
                sx={MUIUtil.mergeSx(MediaQuery.preventMobileContextMenuSx(), {
                    textDecoration: 'none',
                    '&:active:not(:has(button:active, .MuiChip-root:active)) .manga-card-surface': {
                        transform: 'scale(0.985)',
                    },
                })}
            >
                <Box
                    sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        m: 0.25,
                        outline: selected ? '3px solid' : undefined,
                        outlineOffset: selected ? '1px' : undefined,
                        borderRadius: selected ? '12px' : undefined,
                        outlineColor: (theme) => theme.vars.palette.primary.main,
                        backgroundColor: (theme) => (selected ? theme.vars.palette.primary.main : undefined),
                        '@media (hover: hover) and (pointer: fine)': {
                            '&:hover .manga-card-surface': {
                                borderColor: 'primary.main',
                            },
                            '&:hover .manga-card-surface img': {
                                transform: 'scale(1.025)',
                            },
                            '&:hover .manga-option-button, &:focus-within .manga-option-button': {
                                opacity: 1,
                                pointerEvents: 'all',
                            },
                            '&:hover .source-manga-library-state-button': {
                                display: 'inline-flex',
                            },
                            '&:hover .source-manga-library-state-indicator': {
                                display: mode === 'source' ? 'none' : 'flex',
                            },
                            '&:hover .source-picker-button, &:focus-within .source-picker-button': {
                                opacity: 1,
                                pointerEvents: 'all',
                            },
                        },
                    }}
                >
                    <Card
                        className="manga-card-surface"
                        sx={{
                            // force standard aspect ratio of manga covers
                            aspectRatio: MANGA_COVER_ASPECT_RATIO,
                            display: 'flex',
                            overflow: 'hidden',
                            transition:
                                'border-color 140ms cubic-bezier(0.2, 0, 0, 1), transform 120ms cubic-bezier(0.2, 0, 0, 1)',
                        }}
                    >
                        <Box
                            sx={{
                                position: 'relative',
                                height: '100%',
                                width: '100%',
                            }}
                        >
                            <SpinnerImage
                                alt={title}
                                src={Mangas.getThumbnailUrl(manga)}
                                imgSx={{
                                    height: '100%',
                                    width: '100%',
                                    objectFit: 'cover',
                                    transition: 'transform 180ms cubic-bezier(0.2, 0, 0, 1)',
                                    ...(inLibraryIndicator && isInLibrary ? { filter: 'brightness(0.4)' } : undefined),
                                }}
                                spinnerSx={{
                                    display: 'grid',
                                    placeItems: 'center',
                                }}
                            />
                            <Stack
                                direction="row"
                                sx={{
                                    alignItems: 'start',
                                    justifyContent: 'space-between',
                                    position: 'absolute',
                                    top: (theme) => theme.spacing(1),
                                    left: (theme) => theme.spacing(1),
                                    right: (theme) => theme.spacing(1),
                                }}
                            >
                                {mangaBadges}
                                <Stack direction="row" sx={{ alignItems: 'center', gap: 0.5 }}>
                                    {onOpenSourcePicker && sourceCount > 1 && (
                                        <Chip
                                            size="small"
                                            color="primary"
                                            label={t`${sourceCount} sources`}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                onOpenSourcePicker(id);
                                            }}
                                            sx={{
                                                height: 22,
                                                fontWeight: 700,
                                                cursor: 'pointer',
                                                fontVariantNumeric: 'tabular-nums',
                                                maxWidth: '100%',
                                                boxShadow: '0 2px 6px rgba(0, 0, 0, 0.45)',
                                            }}
                                        />
                                    )}
                                    {onOpenSourcePicker && sourceCount <= 1 && mode === 'source' && (
                                        <CustomTooltip title={t`Find in other sources`}>
                                            <IconButton
                                                className="source-picker-button"
                                                size="small"
                                                aria-label={t`Find in other sources`}
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    onOpenSourcePicker(id);
                                                }}
                                                sx={{
                                                    opacity: isTouchDevice ? 1 : 0,
                                                    pointerEvents: isTouchDevice ? 'all' : 'none',
                                                    transition: 'opacity 150ms',
                                                    bgcolor: 'rgba(18, 21, 26, 0.78)',
                                                    color: 'common.white',
                                                    p: 0.5,
                                                    '&:hover': {
                                                        bgcolor: 'rgba(18, 21, 26, 0.92)',
                                                    },
                                                    '&:focus-visible': {
                                                        opacity: 1,
                                                        pointerEvents: 'all',
                                                    },
                                                }}
                                            >
                                                <TravelExploreIcon sx={{ fontSize: 16 }} />
                                            </IconButton>
                                        </CustomTooltip>
                                    )}
                                    <MangaOptionButton
                                        ref={optionButtonRef}
                                        popupState={popupState}
                                        id={id}
                                        selected={selected}
                                        handleSelection={handleSelection}
                                    />
                                </Stack>
                            </Stack>
                            <>
                                {gridLayout !== GridLayout.Comfortable && (
                                    <>
                                        <BottomGradient />
                                        <BottomGradientDoubledDown />
                                    </>
                                )}
                                <Stack
                                    direction="row"
                                    sx={{
                                        justifyContent: gridLayout !== GridLayout.Comfortable ? 'space-between' : 'end',
                                        alignItems: 'end',
                                        position: 'absolute',
                                        bottom: 0,
                                        width: '100%',
                                        p: 1,
                                        gap: 1,
                                    }}
                                >
                                    {gridLayout !== GridLayout.Comfortable && (
                                        <CustomTooltip title={title} placement="top">
                                            <TypographyMaxLines
                                                component="h3"
                                                sx={{
                                                    minWidth: 0,
                                                    color: 'white',
                                                    textShadow: '0px 0px 3px #000000',
                                                }}
                                            >
                                                {title}
                                            </TypographyMaxLines>
                                        </CustomTooltip>
                                    )}
                                    {continueReadingButton}
                                </Stack>
                            </>
                        </Box>
                    </Card>
                    {gridLayout === GridLayout.Comfortable && (
                        <Stack sx={{ pb: 1 }}>
                            <CustomTooltip title={title} placement="top">
                                <TypographyMaxLines
                                    component="h3"
                                    sx={{
                                        color: (theme) =>
                                            selected ? theme.vars.palette.primary.contrastText : 'text.primary',
                                        height: '3rem',
                                        pt: 0.5,
                                    }}
                                >
                                    {title}
                                </TypographyMaxLines>
                            </CustomTooltip>
                        </Stack>
                    )}
                </Box>
            </Link>
        );
    },
);
