/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckIcon from '@mui/icons-material/Check';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import TuneIcon from '@mui/icons-material/Tune';
import { useLingui } from '@lingui/react/macro';
import { msg } from '@lingui/core/macro';
import { ReaderSettingReadingMode } from '@/features/reader/settings/layout/components/ReaderSettingReadingMode.tsx';
import { ReaderSettingReadingDirection } from '@/features/reader/settings/layout/components/ReaderSettingReadingDirection.tsx';
import { ReaderSettingTapZoneLayout } from '@/features/reader/settings/layout/components/ReaderSettingTapZoneLayout.tsx';
import { ReaderSettingTapZoneInvertMode } from '@/features/reader/settings/layout/components/ReaderSettingTapZoneInvertMode.tsx';
import { ReaderSettingPageScaleMode } from '@/features/reader/settings/layout/components/ReaderSettingPageScaleMode.tsx';
import { ReaderSettingStretchPage } from '@/features/reader/settings/layout/components/ReaderSettingStretchPage.tsx';
import type { IReaderSettings, ReaderSettingsTypeProps } from '@/features/reader/Reader.types.ts';
import { ReaderPageScaleMode, ReadingDirection, ReadingMode } from '@/features/reader/Reader.types.ts';
import { ReaderSettingPageGap } from '@/features/reader/settings/layout/components/ReaderSettingPageGap.tsx';
import { ReaderSettingWidth } from '@/features/reader/settings/layout/components/ReaderSettingWidth.tsx';
import { DefaultSettingFootnote } from '@/features/reader/settings/components/DefaultSettingFootnote.tsx';
import { getReaderTapZoneStore } from '@/features/reader/stores/ReaderStore.ts';
import { ReaderDefaultLayoutSettings } from '@/features/reader/settings/layout/ReaderDefaultLayoutSettings.tsx';
import { CheckboxInput } from '@/base/components/inputs/CheckboxInput.tsx';
import { ResetButton } from '@/base/components/buttons/ResetButton.tsx';

const SERIES_LAYOUT_KEYS: (keyof IReaderSettings)[] = [
    'readingMode',
    'pageGap',
    'readingDirection',
    'tapZoneLayout',
    'tapZoneInvertMode',
    'pageScaleMode',
    'shouldStretchPage',
    'readerWidth',
    'shouldCropBorders',
];

const ADVANCED_LAYOUT_KEYS: (keyof IReaderSettings)[] = [
    'tapZoneLayout',
    'tapZoneInvertMode',
    'shouldStretchPage',
    'readerWidth',
    'shouldCropBorders',
];

const QUICK_PRESETS = [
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

export const ReaderLayoutSettings = ({
    settings,
    updateSetting,
    isDefaultable,
    onDefault,
    isSeriesMode,
    hidePresets,
    setTransparent,
}: ReaderSettingsTypeProps & {
    isSeriesMode?: boolean;
    hidePresets?: boolean;
}) => {
    const { t } = useLingui();

    const overriddenLayoutKeys = isDefaultable
        ? SERIES_LAYOUT_KEYS.filter((key) => {
              const entry = settings[key];
              return typeof entry === 'object' && entry !== null && 'isDefault' in entry && !entry.isDefault;
          })
        : [];

    const overriddenAdvancedCount = isDefaultable
        ? ADVANCED_LAYOUT_KEYS.filter((key) => overriddenLayoutKeys.includes(key)).length
        : 0;

    const isPresetActive = (preset: (typeof QUICK_PRESETS)[number]) => {
        if (settings.readingMode.value !== preset.readingMode) {
            return false;
        }
        if (settings.pageScaleMode.value !== preset.pageScaleMode) {
            return false;
        }
        if (preset.readingDirection !== undefined && settings.readingDirection.value !== preset.readingDirection) {
            return false;
        }
        if (preset.pageGap !== undefined && settings.pageGap.value !== preset.pageGap) {
            return false;
        }
        return true;
    };

    const applyPreset = (preset: (typeof QUICK_PRESETS)[number]) => {
        updateSetting('readingMode', preset.readingMode, true);
        updateSetting('pageScaleMode', preset.pageScaleMode, true);
        if (preset.readingDirection !== undefined) {
            updateSetting('readingDirection', preset.readingDirection, true);
        }
        if (preset.pageGap !== undefined) {
            updateSetting('pageGap', preset.pageGap, true);
        }
    };

    return (
        <Stack sx={{ gap: 2 }}>
            <DefaultSettingFootnote areDefaultSettings={!isDefaultable} />

            {isSeriesMode && !hidePresets && (
                <>
                    <Paper variant="outlined" sx={{ p: 1.5, bgcolor: 'action.hover' }}>
                        <Stack
                            sx={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: 1,
                            }}
                        >
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                <Typography variant="subtitle2">{t`This series only`}</Typography>
                                <Chip
                                    size="small"
                                    color={overriddenLayoutKeys.length ? 'primary' : 'default'}
                                    variant={overriddenLayoutKeys.length ? 'filled' : 'outlined'}
                                    label={
                                        overriddenLayoutKeys.length
                                            ? t`${overriddenLayoutKeys.length} custom`
                                            : t`Using mode defaults`
                                    }
                                />
                            </Stack>
                            {isDefaultable && overriddenLayoutKeys.length > 0 && onDefault && (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<RestartAltIcon />}
                                    onClick={() => {
                                        overriddenLayoutKeys.forEach((key) => onDefault(key));
                                    }}
                                >
                                    {t`Reset all`}
                                </Button>
                            )}
                        </Stack>
                    </Paper>

                    <Stack sx={{ gap: 1 }}>
                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                            {t`Quick presets`}
                        </Typography>
                        <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: 1 }}>
                            {QUICK_PRESETS.map((preset) => {
                                const active = isPresetActive(preset);
                                return (
                                    <Chip
                                        key={preset.id}
                                        clickable
                                        aria-pressed={active}
                                        icon={active ? <CheckIcon /> : undefined}
                                        label={t(preset.label)}
                                        color={active ? 'primary' : 'default'}
                                        variant={active ? 'filled' : 'outlined'}
                                        onClick={() => applyPreset(preset)}
                                    />
                                );
                            })}
                        </Stack>
                    </Stack>
                </>
            )}

            <Paper variant="outlined" sx={{ p: 2 }}>
                <Stack sx={{ gap: 2 }}>
                    <Typography variant="subtitle2">{t`Basic layout`}</Typography>
                    {isSeriesMode && (
                        <ReaderSettingReadingMode
                            readingMode={settings.readingMode}
                            setReadingMode={(value) => updateSetting('readingMode', value)}
                            isDefaultable={isDefaultable}
                            onDefault={() => onDefault?.('readingMode')}
                        />
                    )}
                    <ReaderSettingPageGap
                        pageGap={settings.pageGap}
                        readingMode={settings.readingMode}
                        isDefaultable={isDefaultable}
                        onDefault={() => onDefault?.('pageGap')}
                        updateSetting={(...args) => updateSetting('pageGap', ...args)}
                    />
                    <ReaderSettingReadingDirection
                        readingDirection={settings.readingDirection}
                        setReadingDirection={(value) => updateSetting('readingDirection', value)}
                        isDefaultable={isDefaultable}
                        onDefault={() => onDefault?.('readingDirection')}
                    />
                    <ReaderSettingPageScaleMode
                        pageScaleMode={settings.pageScaleMode}
                        setPageScaleMode={(value) => updateSetting('pageScaleMode', value)}
                        isDefaultable={isDefaultable}
                        onDefault={() => onDefault?.('pageScaleMode')}
                    />
                </Stack>
            </Paper>

            <Accordion
                variant="outlined"
                disableGutters
                elevation={0}
                defaultExpanded={!isSeriesMode || overriddenAdvancedCount > 0}
                sx={{ borderRadius: '12px', overflow: 'hidden' }}
            >
                <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                        <TuneIcon fontSize="small" color="action" />
                        <Typography variant="subtitle2">{t`Advanced layout`}</Typography>
                        {overriddenAdvancedCount > 0 && (
                            <Chip size="small" color="primary" label={overriddenAdvancedCount} />
                        )}
                    </Stack>
                </AccordionSummary>
                <AccordionDetails>
                    <Stack sx={{ gap: 2 }}>
                        <ReaderSettingTapZoneLayout
                            tapZoneLayout={settings.tapZoneLayout}
                            setTapZoneLayout={(value) => {
                                getReaderTapZoneStore().setShowPreview(true);
                                updateSetting('tapZoneLayout', value);
                            }}
                            isDefaultable={isDefaultable}
                            onDefault={() => {
                                getReaderTapZoneStore().setShowPreview(true);
                                onDefault?.('tapZoneLayout');
                            }}
                        />
                        <ReaderSettingTapZoneInvertMode
                            tapZoneInvertMode={settings.tapZoneInvertMode}
                            setTapZoneInvertMode={(value) => {
                                getReaderTapZoneStore().setShowPreview(true);
                                updateSetting('tapZoneInvertMode', value);
                            }}
                            isDefaultable={isDefaultable}
                            onDefault={() => {
                                getReaderTapZoneStore().setShowPreview(true);
                                onDefault?.('tapZoneInvertMode');
                            }}
                        />
                        <ReaderSettingStretchPage
                            pageScaleMode={settings.pageScaleMode.value}
                            shouldStretchPage={settings.shouldStretchPage.value}
                            setShouldStretchPage={(value) => updateSetting('shouldStretchPage', value)}
                            isDefaultable={isDefaultable}
                            onDefault={() => onDefault?.('shouldStretchPage')}
                        />
                        <ReaderSettingWidth
                            readerWidth={settings.readerWidth.value}
                            pageScaleMode={settings.pageScaleMode.value}
                            isDefaultable={isDefaultable}
                            onDefault={() => onDefault?.('readerWidth')}
                            updateSetting={(...args) => updateSetting(...args)}
                            setTransparent={setTransparent}
                        />
                        <Stack sx={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <CheckboxInput
                                label={t`Crop borders`}
                                checked={settings.shouldCropBorders.value}
                                onChange={(_, checked) => updateSetting('shouldCropBorders', checked)}
                            />
                            {isDefaultable && (
                                <ResetButton onClick={() => onDefault?.('shouldCropBorders')} variant="outlined" />
                            )}
                        </Stack>
                    </Stack>
                </AccordionDetails>
            </Accordion>

            {isSeriesMode && (
                <Paper
                    variant="outlined"
                    sx={{
                        bgcolor: 'action.hover',
                        borderStyle: 'dashed',
                        overflow: 'hidden',
                    }}
                >
                    <Accordion
                        disableGutters
                        elevation={0}
                        sx={{ bgcolor: 'transparent' }}
                        slotProps={{ transition: { unmountOnExit: true } }}
                    >
                        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                            <Stack sx={{ gap: 0.25 }}>
                                <Typography variant="subtitle2">{t`Edit defaults for all series using this mode`}</Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {t`Overridden series settings above take priority for this series.`}
                                </Typography>
                            </Stack>
                        </AccordionSummary>
                        <AccordionDetails>
                            {overriddenLayoutKeys.length > 0 && (
                                <Alert severity="info" sx={{ mb: 2 }}>
                                    {t`Changes here only apply to settings not customized for this series.`}
                                </Alert>
                            )}
                            <ReaderDefaultLayoutSettings
                                profiles={[settings.readingMode.value]}
                                updateSetting={updateSetting}
                                isSeriesMode={isSeriesMode}
                                hidePresets
                                setTransparent={setTransparent}
                            />
                        </AccordionDetails>
                    </Accordion>
                </Paper>
            )}
        </Stack>
    );
};
