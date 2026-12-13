/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Card from '@mui/material/Card';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import SettingsIcon from '@mui/icons-material/Settings';
import StarIcon from '@mui/icons-material/Star';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import Stack from '@mui/material/Stack';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import type { InstalledStates, TExtension } from '@/features/extension/Extensions.types.ts';
import { ExtensionAction, ExtensionState } from '@/features/extension/Extensions.types.ts';
import {
    EXTENSION_ACTION_TO_NEXT_ACTION_MAP,
    EXTENSION_ACTION_TO_STATE_MAP,
    INSTALLED_STATE_TO_TRANSLATION_MAP,
} from '@/features/extension/Extensions.constants.ts';
import { getInstalledState, isNsfw, updateExtension } from '@/features/extension/Extensions.utils.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { ListCardAvatar } from '@/base/components/lists/cards/ListCardAvatar.tsx';
import { ListCardContent } from '@/base/components/lists/cards/ListCardContent.tsx';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { languageCodeToName } from '@/base/utils/Languages.ts';
import CardActionArea from '@mui/material/CardActionArea';

interface IProps {
    extension: TExtension;
    isFavorite: boolean;
    favoriteDisabled: boolean;
    onToggleFavorite: (pkgName: string) => void;
    handleUpdate: () => void;
    showSourceStore: boolean;
    forcedState?: ExtensionState;
}

export function ExtensionCard(props: IProps) {
    const { t } = useLingui();

    const {
        extension: {
            name,
            lang,
            versionName,
            isInstalled,
            hasUpdate,
            isObsolete,
            pkgName,
            iconUrl,
            contentWarning,
            extensionStore,
        },
        isFavorite,
        favoriteDisabled,
        onToggleFavorite,
        handleUpdate,
        showSourceStore,
        forcedState,
    } = props;
    const favoriteLabel = isFavorite ? t`Remove from favorites` : t`Add to favorites`;
    const [localInstalledState, setInstalledState] = useState<InstalledStates>(
        getInstalledState(isInstalled, isObsolete, hasUpdate),
    );
    const installedState = forcedState ?? localInstalledState;

    useEffect(() => {
        setInstalledState(getInstalledState(isInstalled, isObsolete, hasUpdate));
    }, [getInstalledState(isInstalled, isObsolete, hasUpdate)]);

    const requestExtensionAction = async (action: ExtensionAction): Promise<void> => {
        const nextAction = EXTENSION_ACTION_TO_NEXT_ACTION_MAP[action];
        const state = EXTENSION_ACTION_TO_STATE_MAP[action];

        try {
            setInstalledState(state);

            await updateExtension(pkgName, isObsolete, action);

            setInstalledState(nextAction);

            handleUpdate();
        } catch (_) {
            setInstalledState(getInstalledState(isInstalled, isObsolete, hasUpdate));
        }
    };

    function handleButtonClick() {
        switch (installedState) {
            case ExtensionAction.INSTALL:
            case ExtensionAction.UPDATE:
            case ExtensionAction.UNINSTALL:
                requestExtensionAction(installedState).catch(
                    defaultPromiseErrorHandler(`ExtensionCard:handleButtonClick(${installedState})`),
                );
                break;
            case ExtensionState.OBSOLETE:
                requestExtensionAction(ExtensionAction.UNINSTALL).catch(
                    defaultPromiseErrorHandler(`ExtensionCard:handleButtonClick(${installedState})`),
                );
                break;
            default:
                break;
        }
    }

    return (
        <Card sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
            <CardActionArea
                sx={{ flex: '1 1 12rem', minWidth: 0 }}
                {...(isInstalled
                    ? { component: Link, to: AppRoutes.extension.children.info.path(pkgName) }
                    : { onClick: handleButtonClick })}
            >
                <ListCardContent>
                    <ListCardAvatar
                        iconUrl={requestManager.getValidImgUrlFor(iconUrl)}
                        alt={name}
                        slots={{
                            spinnerImageProps: {
                                ignoreQueue: true,
                            },
                        }}
                    />
                    <Stack
                        sx={{
                            justifyContent: 'center',
                            flex: '1 1 7rem',
                            minWidth: 0,
                            wordBreak: 'break-word',
                        }}
                    >
                        <Typography variant="h6" component="h3">
                            {name}
                        </Typography>
                        {showSourceStore && !!extensionStore && (
                            <Typography variant="caption" color="text.secondary">
                                {extensionStore.name}
                            </Typography>
                        )}
                        <Typography variant="caption" color="text.secondary">
                            {isInstalled ? `${languageCodeToName(lang)}` : ''}
                            {isInstalled ? (
                                <Typography variant="caption" sx={{ px: 0.5 }}>
                                    —
                                </Typography>
                            ) : (
                                ''
                            )}
                            {versionName}
                            {isObsolete && (
                                <>
                                    <Typography variant="caption" sx={{ px: 0.5 }}>
                                        —
                                    </Typography>
                                    <Typography variant="caption" color="warning" sx={{ textTransform: 'uppercase' }}>
                                        {t`Obsolete`}
                                    </Typography>
                                </>
                            )}
                            {isNsfw(contentWarning) && (
                                <>
                                    <Typography variant="caption" sx={{ px: 0.5 }}>
                                        —
                                    </Typography>
                                    <Typography variant="caption" color="error">
                                        18+
                                    </Typography>
                                </>
                            )}
                        </Typography>
                    </Stack>
                </ListCardContent>
            </CardActionArea>
            <Stack
                sx={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 0.75,
                    px: 1.5,
                    pb: { xs: 1.25, sm: 0 },
                    width: { xs: '100%', sm: 'auto' },
                    justifyContent: 'flex-end',
                }}
            >
                <CustomTooltip title={favoriteLabel}>
                    <span>
                        <IconButton
                            size="small"
                            aria-label={favoriteLabel}
                            aria-pressed={isFavorite}
                            disabled={favoriteDisabled}
                            onClick={() => onToggleFavorite(pkgName)}
                        >
                            {isFavorite ? (
                                <StarIcon fontSize="small" color="warning" />
                            ) : (
                                <StarBorderIcon fontSize="small" />
                            )}
                        </IconButton>
                    </span>
                </CustomTooltip>
                {isInstalled && (
                    <CustomTooltip title={t`Settings`}>
                        <IconButton
                            size="small"
                            component={Link}
                            to={AppRoutes.extension.children.info.path(pkgName)}
                            color="inherit"
                            aria-label={t`Settings`}
                        >
                            <SettingsIcon fontSize="small" />
                        </IconButton>
                    </CustomTooltip>
                )}
                <Button size="small" variant="outlined" sx={{ flexShrink: 0 }} onClick={handleButtonClick}>
                    {t(INSTALLED_STATE_TO_TRANSLATION_MAP[installedState])}
                </Button>
            </Stack>
        </Card>
    );
}
