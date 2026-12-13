/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { CssVarsThemeOptions } from '@mui/material/styles';
import { t } from '@lingui/core/macro';

export type TBaseTheme = {
    isCustom: boolean;
    getName: () => string;
    muiTheme: Omit<CssVarsThemeOptions, 'activeMode'>;
};

export const themes = {
    betterSuwayomi: {
        isCustom: false,
        getName: () => t`BetterSuwayomi`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#BA4906',
                            light: '#DC651D',
                            dark: '#8F3602',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#2E5B88',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F4F5F8',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#F08A3C',
                            light: '#F7A866',
                            dark: '#C25512',
                            contrastText: '#16110D',
                        },
                        secondary: {
                            main: '#6EA8E5',
                            contrastText: '#0D1520',
                        },
                        background: {
                            paper: '#171A21',
                            default: '#0F1115',
                        },
                    },
                },
            },
        },
    },
    default: {
        isCustom: false,
        getName: () => t`Default`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#4159D0',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#8C6A00',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F4F5FA',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#7C93FF',
                            contrastText: '#0D1226',
                        },
                        secondary: {
                            main: '#E5C75B',
                            contrastText: '#1C1705',
                        },
                        background: {
                            paper: '#171A24',
                            default: '#0F1118',
                        },
                    },
                },
            },
        },
    },
    lavender: {
        isCustom: false,
        getName: () => t`Lavender`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#653CC0',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#4E7A16',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F5F2FA',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#B18CFE',
                            contrastText: '#150E26',
                        },
                        secondary: {
                            main: '#AEDD67',
                            contrastText: '#141E08',
                        },
                        background: {
                            paper: '#1A1829',
                            default: '#11101B',
                        },
                    },
                },
            },
        },
    },
    dune: {
        isCustom: false,
        getName: () => t`Dune`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#6F5B4B',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#4B5E6F',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F6F4F1',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#C4AF9C',
                            contrastText: '#191511',
                        },
                        secondary: {
                            main: '#9CB4C9',
                            contrastText: '#10161C',
                        },
                        background: {
                            paper: '#1C1916',
                            default: '#13110F',
                        },
                    },
                },
            },
        },
    },
    rosegold: {
        isCustom: false,
        getName: () => t`Rosegold`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#9E4D49',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#2F6F75',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F8F4F4',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#E5A29C',
                            contrastText: '#1E1110',
                        },
                        secondary: {
                            main: '#8ED0D6',
                            contrastText: '#0E1B1C',
                        },
                        background: {
                            paper: '#1E1818',
                            default: '#141010',
                        },
                    },
                },
            },
        },
    },
    'forest dew': {
        isCustom: false,
        getName: () => t`Forest Dew`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#26785A',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#943B5E',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F2F7F5',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#66C29E',
                            contrastText: '#0B1D16',
                        },
                        secondary: {
                            main: '#DF8AAC',
                            contrastText: '#1F0E15',
                        },
                        background: {
                            paper: '#151E1B',
                            default: '#0E1412',
                        },
                    },
                },
            },
        },
    },
    'montain sunset': {
        isCustom: false,
        getName: () => t`Mountain Sunset`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#943B54',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#267560',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F8F3F5',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#E2829D',
                            contrastText: '#1F0E13',
                        },
                        secondary: {
                            main: '#6CCBB1',
                            contrastText: '#0B1D18',
                        },
                        background: {
                            paper: '#1E171B',
                            default: '#151013',
                        },
                    },
                },
            },
        },
    },
    crimson: {
        isCustom: false,
        getName: () => t`Crimson`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#B81D3A',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#0F766E',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F9F4F5',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#F06A82',
                            contrastText: '#210A0E',
                        },
                        secondary: {
                            main: '#5AD1BE',
                            contrastText: '#0A1D1A',
                        },
                        background: {
                            paper: '#1E1619',
                            default: '#140F11',
                        },
                    },
                },
            },
        },
    },
    'minty miracles': {
        isCustom: false,
        getName: () => t`Minty Miracles`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#167B4C',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#A6215E',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F1F7F4',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#5AD99B',
                            contrastText: '#091E14',
                        },
                        secondary: {
                            main: '#ED7DB0',
                            contrastText: '#210C16',
                        },
                        background: {
                            paper: '#141E1A',
                            default: '#0D1411',
                        },
                    },
                },
            },
        },
    },
    'orange juice': {
        isCustom: false,
        getName: () => t`Orange Juice`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#BD4600',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#1969A8',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F8F5F0',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#F2A949',
                            contrastText: '#1D1305',
                        },
                        secondary: {
                            main: '#6EADF5',
                            contrastText: '#0C1724',
                        },
                        background: {
                            paper: '#1E1A14',
                            default: '#14110D',
                        },
                    },
                },
            },
        },
    },
    'bright pink': {
        isCustom: false,
        getName: () => t`Bright Pink`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#B81C66',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#137A4B',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F9F3F6',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#F272AE',
                            contrastText: '#220A16',
                        },
                        secondary: {
                            main: '#5BD69B',
                            contrastText: '#091E14',
                        },
                        background: {
                            paper: '#1F161C',
                            default: '#150F13',
                        },
                    },
                },
            },
        },
    },
    veronica: {
        isCustom: false,
        getName: () => t`Veronica`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#7D28C4',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#487A14',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F6F3FA',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#C584FA',
                            contrastText: '#180B24',
                        },
                        secondary: {
                            main: '#9FD959',
                            contrastText: '#121E07',
                        },
                        background: {
                            paper: '#1C1624',
                            default: '#130F18',
                        },
                    },
                },
            },
        },
    },
    'tree frog green': {
        isCustom: false,
        getName: () => t`Tree Frog Green`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#3E7312',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#6D2FA8',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F4F7F1',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#92CC4B',
                            contrastText: '#131D08',
                        },
                        secondary: {
                            main: '#B785E8',
                            contrastText: '#170D21',
                        },
                        background: {
                            paper: '#181E15',
                            default: '#10140E',
                        },
                    },
                },
            },
        },
    },
    'ying and yang': {
        isCustom: false,
        getName: () => t`Ying & Yang`,
        muiTheme: {
            colorSchemes: {
                light: {
                    palette: {
                        primary: {
                            main: '#181A1F',
                            contrastText: '#FFFFFF',
                        },
                        secondary: {
                            main: '#525A66',
                            contrastText: '#FFFFFF',
                        },
                        background: {
                            paper: '#FFFFFF',
                            default: '#F4F5F7',
                        },
                    },
                },
                dark: {
                    palette: {
                        primary: {
                            main: '#E8ECF2',
                            contrastText: '#111318',
                        },
                        secondary: {
                            main: '#9AA4B2',
                            contrastText: '#111318',
                        },
                        background: {
                            paper: '#161920',
                            default: '#0E1014',
                        },
                    },
                },
            },
        },
    },
} as const satisfies Record<string, TBaseTheme>;
