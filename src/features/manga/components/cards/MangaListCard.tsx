/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import { Link as RouterLink } from 'react-router-dom';
import { memo, useRef } from 'react';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { TypographyMaxLines } from '@/base/components/texts/TypographyMaxLines.tsx';
import type { SpecificMangaCardProps } from '@/features/manga/Manga.types.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import { MangaOptionButton } from '@/features/manga/components/MangaOptionButton.tsx';
import { ListCardAvatar } from '@/base/components/lists/cards/ListCardAvatar.tsx';
import { ListCardContent } from '@/base/components/lists/cards/ListCardContent';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';
import { preloadRoutePath } from '@/base/AppRoutePreload.ts';

export const MangaListCard = memo(
    ({
        manga,
        longPressBind,
        popupState,
        mangaLinkTo,
        selected,
        inLibraryIndicator,
        isInLibrary,
        handleSelection,
        continueReadingButton,
        mangaBadges,
        mode,
        sourceCount: sourceCountProp,
        getSourceCount,
        onOpenSourcePicker,
    }: SpecificMangaCardProps) => {
        const { t } = useLingui();
        const optionButtonRef = useRef<HTMLButtonElement>(null);

        const { id, title } = manga;
        const sourceCount = sourceCountProp ?? getSourceCount?.(id) ?? 1;

        return (
            <Card>
                <CardActionArea
                    component={RouterLink}
                    to={mangaLinkTo}
                    state={Mangas.createLocationState(manga, mode)}
                    {...longPressBind(() => popupState.open(optionButtonRef.current))}
                    onPointerEnter={() => preloadRoutePath(mangaLinkTo)}
                    onFocus={() => preloadRoutePath(mangaLinkTo)}
                    sx={MUIUtil.mergeSx(MediaQuery.preventMobileContextMenuSx(), {
                        '@media (hover: hover) and (pointer: fine)': {
                            '&:hover .manga-option-button, &:focus-within .manga-option-button': {
                                opacity: 1,
                                pointerEvents: 'all',
                            },
                            '&:hover .source-manga-library-state-button': {
                                display: 'inline-flex',
                            },
                            '&:hover .source-manga-library-state-indicator': {
                                display: mode === 'source' ? 'none' : 'inline-flex',
                            },
                        },
                    })}
                >
                    <ListCardContent
                        sx={{
                            justifyContent: 'space-between',
                            position: 'relative',
                        }}
                    >
                        <ListCardAvatar
                            iconUrl={Mangas.getThumbnailUrl(manga)}
                            alt={manga.title}
                            slots={{
                                spinnerImageProps: {
                                    imgSx: {
                                        filter: inLibraryIndicator && isInLibrary ? 'brightness(0.4)' : undefined,
                                    },
                                },
                            }}
                        />
                        <Box
                            sx={{
                                display: 'flex',
                                flexDirection: 'row',
                                flexGrow: 1,
                                minWidth: 0,
                                width: 'min-content',
                            }}
                        >
                            <CustomTooltip title={title} placement="top">
                                <TypographyMaxLines variant="h6" component="h3">
                                    {title}
                                </TypographyMaxLines>
                            </CustomTooltip>
                        </Box>
                        <Stack
                            direction="row"
                            sx={{
                                alignItems: 'center',
                                gap: 0.5,
                                flexShrink: 0,
                            }}
                        >
                            {mangaBadges}
                            {onOpenSourcePicker && sourceCount > 1 && (
                                <Chip
                                    size="small"
                                    color="primary"
                                    label={t`${sourceCount} sources`}
                                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onOpenSourcePicker(id);
                                    }}
                                />
                            )}
                            {onOpenSourcePicker && sourceCount <= 1 && mode === 'source' && (
                                <CustomTooltip title={t`Find in other sources`}>
                                    <IconButton
                                        size="small"
                                        aria-label={t`Find in other sources`}
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            onOpenSourcePicker(id);
                                        }}
                                    >
                                        <TravelExploreIcon fontSize="small" />
                                    </IconButton>
                                </CustomTooltip>
                            )}
                            {continueReadingButton}
                            <MangaOptionButton
                                ref={optionButtonRef}
                                popupState={popupState}
                                id={id}
                                selected={selected}
                                handleSelection={handleSelection}
                                asCheckbox
                            />
                        </Stack>
                    </ListCardContent>
                </CardActionArea>
            </Card>
        );
    },
);
