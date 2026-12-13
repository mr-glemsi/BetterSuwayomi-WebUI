/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckIcon from '@mui/icons-material/Check';
import { useState } from 'react';
import type { ComponentProps } from 'react';
import { useLingui } from '@lingui/react/macro';
import { msg } from '@lingui/core/macro';
import type { ReaderLayoutSettings } from '@/features/reader/settings/layout/ReaderLayoutSettings.tsx';
import { ReaderSettingProfileSettings } from '@/features/reader/settings/layout/components/ReaderSettingProfileSettings.tsx';
import {
    READING_MODE_VALUE_TO_DISPLAY_DATA,
    READING_MODE_VALUES,
} from '@/features/reader/settings/ReaderSettings.constants.tsx';
import {
    type IReaderSettingsWithDefaultFlag,
    ReaderPageScaleMode,
    ReadingDirection,
    ReadingMode,
} from '@/features/reader/Reader.types.ts';

const GLOBAL_PRESETS = [
    {
        id: 'webtoon',
        label: msg`Webtoon / Manhwa`,
        readingMode: ReadingMode.CONTINUOUS_VERTICAL,
        pageScaleMode: ReaderPageScaleMode.WIDTH,
        pageGap: 0,
    },
    {
        id: 'manga-rtl',
        label: msg`Manga (RTL)`,
        readingMode: ReadingMode.SINGLE_PAGE,
        readingDirection: ReadingDirection.RTL,
        pageScaleMode: ReaderPageScaleMode.SCREEN,
    },
    {
        id: 'double-page',
        label: msg`Double page`,
        readingMode: ReadingMode.DOUBLE_PAGE,
        readingDirection: ReadingDirection.RTL,
        pageScaleMode: ReaderPageScaleMode.SCREEN,
    },
    {
        id: 'classic-ltr',
        label: msg`Classic (LTR)`,
        readingMode: ReadingMode.SINGLE_PAGE,
        readingDirection: ReadingDirection.LTR,
        pageScaleMode: ReaderPageScaleMode.SCREEN,
    },
];

export const ReaderDefaultLayoutSettings = ({
    profiles = READING_MODE_VALUES,
    readingMode,
    hidePresets,
    ...props
}: Omit<ComponentProps<typeof ReaderLayoutSettings>, 'setShowPreview' | 'settings'> & {
    profiles?: ReadingMode[];
    readingMode?: IReaderSettingsWithDefaultFlag['readingMode'];
    hidePresets?: boolean;
}) => {
    const { updateSetting, isSeriesMode } = props;

    const { t } = useLingui();
    const [selectedProfile, setSelectedProfile] = useState<ReadingMode | 'all'>();
    const activeProfile = selectedProfile ?? readingMode?.value ?? READING_MODE_VALUES[0];
    const showSelector = !isSeriesMode && profiles.length > 1;
    const visibleProfiles =
        showSelector && activeProfile !== 'all' ? profiles.filter((profile) => profile === activeProfile) : profiles;
    const isDefaultSelected = activeProfile !== 'all' && readingMode?.value === activeProfile;

    const applyGlobalPreset = (preset: (typeof GLOBAL_PRESETS)[number]) => {
        setSelectedProfile(preset.readingMode);
        updateSetting('readingMode', preset.readingMode, true, true);
        updateSetting('pageScaleMode', preset.pageScaleMode, true, true, preset.readingMode);
        if (preset.readingDirection !== undefined) {
            updateSetting('readingDirection', preset.readingDirection, true, true, preset.readingMode);
        }
        if (preset.pageGap !== undefined) {
            updateSetting('pageGap', preset.pageGap, true, true, preset.readingMode);
        }
    };

    return (
        <Stack sx={{ gap: 2, pb: Number(!isSeriesMode) * 2 }}>
            {!isSeriesMode && !hidePresets && (
                <Paper variant="outlined" sx={{ mx: 2, mt: 2, p: 2 }}>
                    <Stack sx={{ gap: 1 }}>
                        <Typography variant="subtitle2">{t`Quick setup presets`}</Typography>
                        <Typography variant="caption" color="text.secondary">
                            {t`Sets your default reading mode and configures that mode's layout in one click.`}
                        </Typography>
                        <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: 1, pt: 0.5 }}>
                            {GLOBAL_PRESETS.map((preset) => (
                                <Button
                                    key={preset.id}
                                    size="small"
                                    variant={readingMode?.value === preset.readingMode ? 'contained' : 'outlined'}
                                    onClick={() => applyGlobalPreset(preset)}
                                >
                                    {t(preset.label)}
                                </Button>
                            ))}
                        </Stack>
                    </Stack>
                </Paper>
            )}

            {showSelector && (
                <Paper variant="outlined" sx={{ mx: 2, p: 2 }}>
                    <Stack sx={{ gap: 1.5 }}>
                        <Stack
                            sx={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: 1,
                            }}
                        >
                            <Typography variant="subtitle2">{t`Layout profile`}</Typography>
                            {readingMode !== undefined && activeProfile !== 'all' && (
                                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                    {isDefaultSelected ? (
                                        <Chip
                                            size="small"
                                            color="primary"
                                            icon={<CheckIcon />}
                                            label={t`Default reading mode`}
                                        />
                                    ) : (
                                        <Button
                                            size="small"
                                            variant="outlined"
                                            onClick={() => updateSetting('readingMode', activeProfile, true, true)}
                                        >
                                            {t`Set as default reading mode`}
                                        </Button>
                                    )}
                                </Stack>
                            )}
                        </Stack>
                        <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: 1 }}>
                            {profiles.map((profile) => {
                                const isCurrent = activeProfile === profile;
                                const isGlobalDefault = readingMode?.value === profile;
                                const title = t(READING_MODE_VALUE_TO_DISPLAY_DATA[profile].title);
                                return (
                                    <Chip
                                        key={profile}
                                        clickable
                                        aria-pressed={isCurrent}
                                        icon={READING_MODE_VALUE_TO_DISPLAY_DATA[profile].icon}
                                        label={isGlobalDefault ? `${title} · ${t`Default`}` : title}
                                        color={isCurrent ? 'primary' : 'default'}
                                        variant={isCurrent ? 'filled' : 'outlined'}
                                        onClick={() => setSelectedProfile(profile)}
                                    />
                                );
                            })}
                            <Chip
                                clickable
                                aria-pressed={activeProfile === 'all'}
                                label={t`All profiles`}
                                color={activeProfile === 'all' ? 'primary' : 'default'}
                                variant={activeProfile === 'all' ? 'filled' : 'outlined'}
                                onClick={() => setSelectedProfile('all')}
                            />
                        </Stack>
                    </Stack>
                </Paper>
            )}

            {visibleProfiles.map((profile) => (
                <ReaderSettingProfileSettings
                    key={profile}
                    profile={profile}
                    title={t(READING_MODE_VALUE_TO_DISPLAY_DATA[profile].title)}
                    hideHeader={showSelector && activeProfile !== 'all'}
                    hidePresets
                    {...props}
                />
            ))}
        </Stack>
    );
};
