/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { Direction, Theme, TypeBackground } from '@mui/material/styles';
import { createTheme as createMuiTheme, responsiveFontSizes, useTheme } from '@mui/material/styles';
import { useCallback } from 'react';
// oxlint-disable-next-line no-restricted-imports
import { deepmerge } from '@mui/utils';
import { complement, hsl, parseToHsl } from 'polished';
import type { HslaColor, HslColor } from 'polished/lib/types/color';
import type { AppTheme } from '@/features/theme/services/AppThemes.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { applyStyles } from '@/base/utils/ApplyStyles.ts';
import type { TAppThemeContext } from '@/features/theme/AppTheme.types.ts';
import { ThemeMode } from '@/features/theme/AppTheme.types.ts';
import { ThemeFontLoader } from '@/features/theme/services/ThemeFontLoader.ts';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';

const SCROLLBAR_SIZE = 14;

const isNeutralColor = (color: HslColor | HslaColor): boolean => {
    const isDesaturated = color.saturation < 0.08;
    const isNearBlack = color.lightness < 0.03;
    const isNearWhite = color.lightness > 0.97;

    return isDesaturated || isNearBlack || isNearWhite;
};

const createBackgroundColors = (color: string, lightnessPaper: number, lightnessDefault: number): TypeBackground => {
    const colorHsl = parseToHsl(color);

    const saturation = isNeutralColor(colorHsl) ? 0 : Math.min(colorHsl.saturation, 0.18);

    return {
        paper: hsl(colorHsl.hue, saturation, lightnessPaper),
        default: hsl(colorHsl.hue, saturation, lightnessDefault),
    };
};

const getBackgroundColor = (
    type: 'light' | 'dark',
    appTheme: AppTheme['muiTheme'],
    theme: Theme,
    setPureBlackMode: boolean = false,
): Partial<TypeBackground> | undefined => {
    if (setPureBlackMode) {
        return {
            paper: '#000',
            default: '#000',
        };
    }

    if (type === 'light' && !!theme.colorSchemes.light) {
        if (typeof appTheme.colorSchemes?.light === 'object' && appTheme.colorSchemes.light.palette?.background) {
            return appTheme.colorSchemes.light.palette.background;
        }

        return createBackgroundColors(theme.colorSchemes.light.palette.primary.dark, 0.99, 0.95);
    }

    if (type === 'dark' && !!theme.colorSchemes.dark) {
        if (typeof appTheme.colorSchemes?.dark === 'object' && appTheme.colorSchemes.dark.palette?.background) {
            return appTheme.colorSchemes.dark.palette.background;
        }

        return createBackgroundColors(theme.colorSchemes.dark.palette.primary.dark, 0.11, 0.07);
    }

    return undefined;
};

const createAppThemeWithDynamicColors = (
    primaryColorDark: string | null | undefined,
    primaryColorLight: string | null | undefined,
    appTheme: AppTheme['muiTheme'],
): AppTheme['muiTheme'] => {
    if (!primaryColorDark || !primaryColorLight) {
        return appTheme;
    }

    return {
        ...appTheme,
        colorSchemes: {
            light: {
                palette: {
                    primary: { main: primaryColorLight },
                    secondary: { main: complement(primaryColorLight) },
                },
            },
            dark: {
                palette: {
                    primary: { main: primaryColorDark },
                    secondary: { main: complement(primaryColorDark) },
                },
            },
        },
    } satisfies AppTheme['muiTheme'];
};

const getVibrantColorForTheme = (
    palette: TAppThemeContext['dynamicColor'] | null,
    mode: Exclude<ThemeMode, ThemeMode.SYSTEM>,
): string | undefined => {
    if (!palette) {
        return undefined;
    }

    return mode === ThemeMode.LIGHT ? palette.DarkVibrant.hex : palette.LightVibrant.hex;
};

export const createAppColorTheme = (
    appTheme: AppTheme['muiTheme'],
    dynamicColor: TAppThemeContext['dynamicColor'],
    setPureBlackMode: boolean,
    mode: Exclude<ThemeMode, ThemeMode.SYSTEM>,
    name?: string,
): AppTheme['muiTheme'] => {
    const cssVariables = !name
        ? { colorSchemeSelector: 'class' }
        : {
              colorSchemeSelector: `.${name}-%s`,
              cssVarPrefix: `${name}`,
          };

    const appThemeWithDominantPrimaryColor = createAppThemeWithDynamicColors(
        dynamicColor?.average.hex,
        dynamicColor?.average.hex,
        appTheme,
    );
    const themePrimaryColorForBackground = createMuiTheme({
        ...appThemeWithDominantPrimaryColor,
        cssVariables,
        defaultColorScheme: mode,
    });

    const themeBackgroundColor = deepmerge(appThemeWithDominantPrimaryColor, {
        cssVariables,
        defaultColorScheme: mode,
        colorSchemes: {
            light: themePrimaryColorForBackground.colorSchemes?.light
                ? {
                      palette: {
                          contrastThreshold: 4.5,
                          background: getBackgroundColor(
                              'light',
                              appThemeWithDominantPrimaryColor,
                              themePrimaryColorForBackground,
                          ),
                      },
                  }
                : undefined,
            dark: themePrimaryColorForBackground.colorSchemes?.dark
                ? {
                      palette: {
                          contrastThreshold: 4.5,
                          background: getBackgroundColor(
                              'dark',
                              appThemeWithDominantPrimaryColor,
                              themePrimaryColorForBackground,
                              setPureBlackMode,
                          ),
                      },
                  }
                : undefined,
        },
    });

    const appThemeWithVibrantPrimaryColor = createAppThemeWithDynamicColors(
        getVibrantColorForTheme(dynamicColor, ThemeMode.DARK),
        getVibrantColorForTheme(dynamicColor, ThemeMode.LIGHT),
        themeBackgroundColor,
    );
    return deepmerge(themeBackgroundColor, appThemeWithVibrantPrimaryColor);
};

export const createTheme = (
    themeMode: ThemeMode,
    appTheme: AppTheme,
    pureBlackMode: boolean = false,
    direction: Direction = 'ltr',
    dynamicColor: TAppThemeContext['dynamicColor'] = null,
    isPreview?: boolean,
) => {
    const mode = MediaQuery.getThemeMode(themeMode);
    const isDarkMode = mode === ThemeMode.DARK;
    const setPureBlackMode = isDarkMode && pureBlackMode;

    const appColorTheme = createAppColorTheme(
        appTheme.muiTheme,
        dynamicColor,
        setPureBlackMode,
        mode,
        isPreview ? appTheme.id.replaceAll(/\s+/g, '-') : undefined,
    );

    const themeForColors = createMuiTheme({ ...appColorTheme, defaultColorScheme: mode });

    // only style scrollbar for devices that support hovering; otherwise, they most likely are touch devices that should
    // use the native scrollbar.
    // this is necessary since for some reason chromium uses the native scrollbar for the window scrollbar and the
    // styled non-native scrollbar for element scrollbars on those devices
    const doesDeviceSupportHover = window.matchMedia('hover: hover').matches;

    const dividerBorder = `1px solid ${themeForColors.vars?.palette?.divider ?? themeForColors.palette.divider}`;
    const focusRingOutline = `2px solid ${themeForColors.vars?.palette?.primary?.main ?? themeForColors.palette.primary.main}`;
    const selectionBg = `color-mix(in srgb, ${themeForColors.palette.primary.main} 28%, transparent)`;
    const standardEasing = 'cubic-bezier(0.2, 0, 0, 1)';
    const tactileTransition = `background-color 120ms ${standardEasing}, border-color 120ms ${standardEasing}, color 120ms ${standardEasing}, transform 110ms ${standardEasing}`;

    const suwayomiTheme = createMuiTheme(
        deepmerge(appColorTheme, {
            defaultColorScheme: mode,
            direction,
            transitions: {
                easing: {
                    easeInOut: standardEasing,
                    easeOut: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
                    easeIn: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
                    sharp: standardEasing,
                },
                duration: {
                    shortest: 120,
                    shorter: 140,
                    short: 170,
                    standard: 200,
                    complex: 240,
                    enteringScreen: 170,
                    leavingScreen: 130,
                },
                ...appTheme.muiTheme.transitions,
            },
            shape: {
                borderRadius: 10,
                ...appTheme.muiTheme.shape,
            },
            typography: {
                fontSize: 13,
                ...appTheme.muiTheme.typography,
            },
            components: {
                MuiButtonBase: {
                    styleOverrides: {
                        root: {
                            '&:focus-visible': {
                                outline: focusRingOutline,
                                outlineOffset: 2,
                            },
                        },
                    },
                },
                MuiTouchRipple: {
                    styleOverrides: {
                        rippleVisible: {
                            animationDuration: '320ms',
                        },
                        childLeaving: {
                            animationDuration: '240ms',
                        },
                    },
                },
                MuiButton: {
                    styleOverrides: {
                        root: {
                            textTransform: 'none',
                            fontWeight: 600,
                            borderRadius: 8,
                            transition: tactileTransition,
                            '&:active:not(:disabled)': {
                                transform: 'scale(0.97)',
                            },
                        },
                    },
                },
                MuiIconButton: {
                    styleOverrides: {
                        root: {
                            transition: tactileTransition,
                            '&:active:not(:disabled)': {
                                transform: 'scale(0.94)',
                            },
                        },
                    },
                },
                MuiTabs: {
                    styleOverrides: {
                        indicator: {
                            transition: `all 180ms ${standardEasing}`,
                        },
                    },
                },
                MuiTab: {
                    styleOverrides: {
                        root: {
                            textTransform: 'none',
                            fontWeight: 600,
                            minHeight: 44,
                            transition: `color 140ms ${standardEasing}, background-color 140ms ${standardEasing}`,
                        },
                    },
                },
                MuiChip: {
                    styleOverrides: {
                        root: {
                            borderRadius: 8,
                            fontWeight: 500,
                            fontVariantNumeric: 'tabular-nums',
                            transition: tactileTransition,
                        },
                        clickable: {
                            '&:active': {
                                transform: 'scale(0.97)',
                            },
                        },
                    },
                },
                MuiOutlinedInput: {
                    styleOverrides: {
                        root: {
                            borderRadius: 8,
                        },
                    },
                },
                MuiToggleButton: {
                    styleOverrides: {
                        root: {
                            textTransform: 'none',
                            fontWeight: 600,
                            borderRadius: 8,
                            transition: tactileTransition,
                            '&:active:not(:disabled)': {
                                transform: 'scale(0.97)',
                            },
                        },
                    },
                },
                MuiCard: {
                    styleOverrides: {
                        root: {
                            backgroundImage: 'none',
                            border: dividerBorder,
                            borderRadius: 12,
                            boxShadow: 'none',
                        },
                    },
                },
                MuiPaper: {
                    styleOverrides: {
                        outlined: {
                            borderRadius: 12,
                        },
                    },
                },
                MuiMenu: {
                    defaultProps: {
                        transitionDuration: { enter: 150, exit: 110 },
                    },
                    styleOverrides: {
                        paper: {
                            borderRadius: 10,
                            border: dividerBorder,
                            backgroundImage: 'none',
                        },
                    },
                },
                MuiPopover: {
                    defaultProps: {
                        transitionDuration: { enter: 150, exit: 110 },
                    },
                    styleOverrides: {
                        paper: {
                            borderRadius: 10,
                            border: dividerBorder,
                            backgroundImage: 'none',
                        },
                    },
                },
                MuiTooltip: {
                    defaultProps: {
                        enterDelay: 350,
                        enterNextDelay: 150,
                        leaveDelay: 0,
                    },
                    styleOverrides: {
                        tooltip: {
                            borderRadius: 8,
                            fontSize: '0.75rem',
                            fontWeight: 500,
                        },
                    },
                },
                MuiAppBar: {
                    styleOverrides: {
                        root: {
                            backgroundImage: 'none',
                            borderBottom: dividerBorder,
                        },
                    },
                },
                MuiDrawer: {
                    styleOverrides: {
                        paper: {
                            backgroundImage: 'none',
                            borderRight: dividerBorder,
                        },
                    },
                },
                MuiListItemButton: {
                    styleOverrides: {
                        root: {
                            borderRadius: 8,
                            transition: tactileTransition,
                            '&:active:not(:disabled)': {
                                transform: 'scale(0.99)',
                            },
                        },
                    },
                },
                MuiAccordion: {
                    styleOverrides: {
                        root: {
                            backgroundImage: 'none',
                            '&::before': {
                                display: 'none',
                            },
                        },
                    },
                },
                ...appTheme.muiTheme.components,
                MuiUseMediaQuery: {
                    defaultProps: {
                        noSsr: true,
                    },
                },
                MuiDialog: {
                    defaultProps: {
                        transitionDuration: { enter: 170, exit: 130 },
                    },
                    styleOverrides: {
                        paper: {
                            borderRadius: 14,
                            border: dividerBorder,
                            backgroundImage: 'none',
                            [themeForColors.breakpoints.up(MediaQuery.TABLET_WIDTH)]: {
                                maxHeight: '70dvh',
                            },
                        },
                    },
                },
                MuiCssBaseline: {
                    ...appTheme.muiTheme.components?.MuiCssBaseline,
                    styleOverrides:
                        typeof appTheme.muiTheme.components?.MuiCssBaseline?.styleOverrides === 'object'
                            ? {
                                  ...appTheme.muiTheme.components?.MuiCssBaseline?.styleOverrides,
                                  '::selection': {
                                      backgroundColor: selectionBg,
                                  },
                                  'a:focus-visible': {
                                      outline: focusRingOutline,
                                      outlineOffset: 2,
                                      borderRadius: 6,
                                  },
                                  '*::-webkit-scrollbar': applyStyles(doesDeviceSupportHover, {
                                      width: `${SCROLLBAR_SIZE}px`,
                                      height: `${SCROLLBAR_SIZE}px`,
                                      // @ts-ignore - '*::-webkit-scrollbar' is a valid key
                                      ...appTheme.muiTheme.components?.MuiCssBaseline?.styleOverrides?.[
                                          '*::-webkit-scrollbar'
                                      ],
                                  }),
                                  '*::-webkit-scrollbar-thumb': applyStyles(doesDeviceSupportHover, {
                                      border: '4px solid rgba(0, 0, 0, 0)',
                                      backgroundClip: 'padding-box',
                                      borderRadius: '9999px',
                                      backgroundColor: `${themeForColors.palette.primary[isDarkMode ? 'dark' : 'light']}`,
                                      // @ts-ignore - '*::-webkit-scrollbar-thumb' is a valid key
                                      ...appTheme.muiTheme.components?.MuiCssBaseline?.styleOverrides?.[
                                          '*::-webkit-scrollbar-thumb'
                                      ],
                                  }),
                                  '*::-webkit-scrollbar-thumb:hover': applyStyles(doesDeviceSupportHover, {
                                      borderWidth: '2px',
                                      // @ts-ignore - '*::-webkit-scrollbar-thumb:hover' is a valid key
                                      ...appTheme.muiTheme.components?.MuiCssBaseline?.styleOverrides?.[
                                          '*::-webkit-scrollbar-thumb:hover'
                                      ],
                                  }),
                              }
                            : `
                        ::selection {
                          background-color: ${selectionBg};
                        }
                        a:focus-visible {
                          outline: ${focusRingOutline};
                          outline-offset: 2px;
                          border-radius: 6px;
                        }
                        @media (hover: hover) {
                          *::-webkit-scrollbar {
                            width: ${SCROLLBAR_SIZE}px;
                            height: ${SCROLLBAR_SIZE}px;
                          }
                          *::-webkit-scrollbar-thumb {
                            border: 4px solid rgba(0, 0, 0, 0);
                            background-clip: padding-box;
                            border-radius: 9999px;
                            background-color: ${themeForColors.palette.primary[isDarkMode ? 'dark' : 'light']};
                          }
                          *::-webkit-scrollbar-thumb:hover {
                            border-width: 2px;
                          }
                          
                          ${appTheme.muiTheme.components?.MuiCssBaseline?.styleOverrides ?? ''}
                        }
                    `,
                },
            },
        }),
    );

    return responsiveFontSizes(suwayomiTheme);
};

let theme: Theme;
export const getCurrentTheme = () => theme;
export const createAndSetTheme = (...args: Parameters<typeof createTheme>) => {
    theme = createTheme(...args);
    ThemeFontLoader.load(theme).catch(defaultPromiseErrorHandler('theme::createAndSetTheme'));

    return theme;
};

export const getOptionForDirection = <T>(
    ltrOption: T,
    rtlOption: T,
    direction: Theme['direction'] = theme?.direction ?? 'ltr',
): T => (direction === 'ltr' ? ltrOption : rtlOption);

export const useGetOptionForDirection = (): typeof getOptionForDirection => {
    const muiTheme = useTheme();

    return useCallback(
        <T>(...args: Parameters<typeof getOptionForDirection<T>>) => getOptionForDirection(...args),
        [muiTheme.direction],
    );
};
