/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import IconButton from '@mui/material/IconButton';
import RefreshIcon from '@mui/icons-material/Refresh';
import PopupState, { bindMenu, bindTrigger } from 'material-ui-popup-state';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { CircularProgressWithText } from '@/base/components/feedback/CircularProgressWithText.tsx';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { dateTimeFormatter } from '@/base/utils/DateHelper.ts';
import type { CategoryIdInfo } from '@/features/category/Category.types.ts';

import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { LibraryRefreshDialog } from '@/features/updates/components/LibraryRefreshDialog.tsx';

let lastRunningState = false;

export function UpdateChecker({
    categoryId,
    handleFinishedUpdate,
}: {
    categoryId?: CategoryIdInfo['id'];
    handleFinishedUpdate?: () => void;
}) {
    const { t } = useLingui();

    const [refreshDialog, setRefreshDialog] = useState(false);

    const { data: lastUpdateTimestampData, refetch: reFetchLastTimestamp } =
        requestManager.useGetLastGlobalUpdateTimestamp();

    const { data: updaterData } = requestManager.useGetGlobalUpdateSummary();
    const status = updaterData?.libraryUpdateStatus;

    const lastUpdateTimestamp = lastUpdateTimestampData?.lastUpdateTimestamp.timestamp;
    const date = Number(lastUpdateTimestamp) > 0 ? dateTimeFormatter.format(Number(lastUpdateTimestamp)) : '-';

    const isRunning = !!status?.jobsInfo.isRunning;
    const progress = status?.jobsInfo.totalJobs ? (status.jobsInfo.finishedJobs / status.jobsInfo.totalJobs) * 100 : 0;

    useEffect(() => {
        if (!lastRunningState && isRunning) {
            lastRunningState = true;
        }

        const isUpdateFinished = lastRunningState && progress === 100;
        if (!isUpdateFinished) {
            return;
        }

        lastRunningState = false;
        handleFinishedUpdate?.();
        // this re-fetch is necessary since a running update could have been triggered by the server or another client
        reFetchLastTimestamp().catch(defaultPromiseErrorHandler('UpdateChecker::reFetchLastTimestamp'));
    }, [isRunning]);

    const startUpdate = async (category?: CategoryIdInfo['id']) => {
        try {
            lastRunningState = true;
            await requestManager.startGlobalUpdate(category !== undefined ? [category] : undefined).response;
            reFetchLastTimestamp().catch(defaultPromiseErrorHandler('UpdateChecker::reFetchLastTimestamp'));
        } catch (e) {
            lastRunningState = false;
            Notifications.error(t`Could not check for updates`, getErrorMessage(e));
        }
    };

    const stopUpdate = async () => {
        try {
            await requestManager.resetGlobalUpdate().response;
        } catch (e) {
            Notifications.error(t`Could not stop global update`, getErrorMessage(e));
        }
    };

    const onClick = async (category?: CategoryIdInfo['id']) => {
        if (isRunning) {
            stopUpdate();
        } else {
            startUpdate(category);
        }
    };

    const runningLabel = t`Update library / Library and trackers`;
    return (
        <PopupState variant="popover" popupId="library-update-checker-menu">
            {(popupState) => (
                <>
                    <CustomTooltip title={isRunning ? runningLabel : t`Global update (last update: ${date})`}>
                        <IconButton sx={{ position: 'relative' }} {...bindTrigger(popupState)} color="inherit">
                            {!isRunning ? (
                                <RefreshIcon />
                            ) : (
                                <>
                                    <RefreshIcon sx={{ opacity: 0.25 }} />
                                    <Stack sx={{ position: 'absolute' }}>
                                        <CircularProgressWithText
                                            progress={progress}
                                            showText
                                            progressProps={{ color: 'inherit' }}
                                        />
                                    </Stack>
                                </>
                            )}
                        </IconButton>
                    </CustomTooltip>
                    <Menu {...bindMenu(popupState)}>
                        <MenuItem
                            onClick={() => {
                                popupState.close();
                                onClick();
                            }}
                        >
                            {isRunning ? t`Stop global update` : t`Update library`}
                        </MenuItem>
                        {categoryId !== undefined && (
                            <MenuItem
                                disabled={isRunning}
                                onClick={() => {
                                    popupState.close();
                                    onClick(categoryId);
                                }}
                            >
                                {t`Update category`}
                            </MenuItem>
                        )}
                        <MenuItem
                            onClick={() => {
                                popupState.close();
                                setRefreshDialog(true);
                            }}
                        >
                            {t`Library and trackers`}
                        </MenuItem>
                    </Menu>
                    {refreshDialog && (
                        <LibraryRefreshDialog open={refreshDialog} onClose={() => setRefreshDialog(false)} />
                    )}
                </>
            )}
        </PopupState>
    );
}
