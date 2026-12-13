/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Typography from '@mui/material/Typography';
import LinearProgress from '@mui/material/LinearProgress';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import {
    createUpdateMetadataServerSettings,
    useMetadataServerSettings,
} from '@/features/settings/services/ServerSettingsMetadata.ts';
import { TrackerRefreshState } from '@/lib/graphql/generated/graphql-base.types.ts';
import type { GetTrackersSettingsQuery } from '@/lib/graphql/generated/graphql.ts';
import { GET_TRACKERS_SETTINGS } from '@/lib/graphql/tracker/TrackerQuery.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';

export function LibraryRefreshDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
    const { t } = useLingui();
    const navigate = useNavigate();
    const [busy, setBusy] = useState(false);
    const { data: library } = requestManager.useGetGlobalUpdateSummary();
    const jobs = library?.libraryUpdateStatus.jobsInfo;
    const { data: userSettingsData } = requestManager.useGetUserSettings({ skip: !open });
    const [mutateUserSettings] = requestManager.useUpdateUserSettings();
    const {
        settings: { syncChaptersFromTracker },
        loading: metadataLoading,
    } = useMetadataServerSettings();
    const updateTrackingSettings = createUpdateMetadataServerSettings<'syncChaptersFromTracker'>((e) =>
        Notifications.error(t`Failed to save changes`, getErrorMessage(e)),
    );
    const { data: trackersData } = requestManager.useGetTrackerList<GetTrackersSettingsQuery>(GET_TRACKERS_SETTINGS, {
        skip: !open,
    });
    const { data, refetch, error, startPolling, stopPolling } = requestManager.useTrackerRefreshStatus({
        fetchPolicy: 'network-only',
        skip: !open,
    });
    const status = data?.trackerRefreshStatus;
    const running = status?.state === TrackerRefreshState.Running;
    const wasRunning = useRef(false);
    const wasOpen = useRef(open);
    const done = status ? status.updated + status.skipped + status.failed : 0;
    const total = status?.total ?? 0;
    const updatedCount = status?.updated ?? 0;
    const skippedCount = status?.skipped ?? 0;
    const failedCount = status?.failed ?? 0;
    const skippedMangasCount = jobs?.skippedMangasCount ?? 0;
    const finishedJobs = jobs?.finishedJobs ?? 0;
    const totalJobs = jobs?.totalJobs ?? 0;

    const updateMangas = userSettingsData?.userSettings.updateMangas ?? false;
    const loggedInTrackers = (trackersData?.trackers.nodes ?? []).filter((tracker) => tracker.isLoggedIn);
    const hasTrackerData = !!trackersData;
    const noLoggedInTrackers = hasTrackerData && loggedInTrackers.length === 0;
    const activeTrackersText = loggedInTrackers.map((item) => item.name).join(', ');

    useEffect(() => {
        if (open && !wasOpen.current) {
            refetch().catch(defaultPromiseErrorHandler('LibraryRefreshDialog::reopen'));
        }
        wasOpen.current = open;
    }, [open, refetch]);

    useEffect(() => {
        if (!open) {
            stopPolling();
            return undefined;
        }
        if (running) {
            wasRunning.current = true;
            startPolling(2000);
        } else {
            stopPolling();
            if (status && wasRunning.current) {
                wasRunning.current = false;
                if (status.updated) {
                    requestManager
                        .refreshTrackedMangas()
                        .catch(defaultPromiseErrorHandler('LibraryRefreshDialog::refreshTrackedMangas'));
                }
            }
        }
        return () => stopPolling();
    }, [open, running, status?.state, status?.updated, startPolling, stopPolling]);

    const handleToggleMetadata = async (checked: boolean) => {
        try {
            await mutateUserSettings({ variables: { input: { userSettings: { updateMangas: checked } } } });
        } catch (e) {
            Notifications.error(t`Failed to save changes`, getErrorMessage(e));
        }
    };

    const run = async (target: 'library' | 'trackers' | 'both') => {
        if (busy) {
            return;
        }
        setBusy(true);
        try {
            if (target !== 'trackers') {
                const request = jobs?.isRunning
                    ? requestManager.resetGlobalUpdate()
                    : requestManager.startGlobalUpdate();
                const result = await request.response;
                if (result.error) {
                    throw result.error;
                }
            }
            if (target !== 'library' && !noLoggedInTrackers) {
                const starting = !running;
                const result = await requestManager.setTrackerRefreshRunning(starting).response;
                if (result.error) {
                    throw result.error;
                }
                if (starting) {
                    wasRunning.current = true;
                }
                await refetch();
            }
        } catch (e) {
            Notifications.error(t`Could not check for updates`, getErrorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    const states = {
        [TrackerRefreshState.Idle]: t`Ready to refresh`,
        [TrackerRefreshState.Running]: t`Updating`,
        [TrackerRefreshState.Completed]: status?.total ? t`Completed` : t`No linked trackers in your library`,
        [TrackerRefreshState.Cancelled]: t`Cancelled`,
        [TrackerRefreshState.Failed]: t`Error`,
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
            <DialogTitle>{t`Library and trackers`}</DialogTitle>
            <DialogContent dividers>
                <Stack sx={{ gap: 2 }}>
                    <Paper variant="outlined" sx={{ p: 1.5 }}>
                        <Stack sx={{ gap: 1 }}>
                            <Stack
                                sx={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    flexWrap: 'wrap',
                                    gap: 1,
                                }}
                            >
                                <Stack
                                    sx={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        minWidth: 0,
                                        gap: 1,
                                    }}
                                >
                                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                        {t`Library`}
                                    </Typography>
                                    <Chip
                                        size="small"
                                        color={jobs?.isRunning ? 'primary' : 'default'}
                                        variant={jobs?.isRunning ? 'filled' : 'outlined'}
                                        label={jobs?.isRunning ? t`Updating` : t`Ready`}
                                        sx={{ maxWidth: '100%' }}
                                    />
                                </Stack>
                                <Button
                                    size="small"
                                    variant={jobs?.isRunning ? 'outlined' : 'contained'}
                                    color={jobs?.isRunning ? 'error' : 'primary'}
                                    disabled={busy || !jobs}
                                    onClick={() => run('library')}
                                    sx={{ flexShrink: 0 }}
                                >
                                    {jobs?.isRunning ? t`Stop` : t`Update library`}
                                </Button>
                            </Stack>
                            {jobs?.totalJobs ? (
                                <Stack sx={{ gap: 0.75 }}>
                                    <LinearProgress
                                        variant="determinate"
                                        value={(100 * finishedJobs) / jobs.totalJobs}
                                        aria-label={t`Library`}
                                    />
                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                        sx={{ fontVariantNumeric: 'tabular-nums' }}
                                    >
                                        {t`${finishedJobs} / ${totalJobs} entries`}
                                        {skippedMangasCount > 0
                                            ? ` · ${t`${skippedMangasCount} completed skipped`}`
                                            : ''}
                                    </Typography>
                                </Stack>
                            ) : (
                                <Typography variant="body2" color="text.secondary">
                                    {t`Checks library entries for new chapters and metadata changes.`}
                                </Typography>
                            )}
                            <FormControlLabel
                                labelPlacement="start"
                                sx={{ m: 0, pt: 0.25, width: '100%', justifyContent: 'space-between', gap: 1 }}
                                slotProps={{ typography: { variant: 'body2', color: 'text.secondary' } }}
                                label={t`Refresh covers & metadata`}
                                control={
                                    <Switch
                                        size="small"
                                        checked={updateMangas}
                                        disabled={!userSettingsData || !!jobs?.isRunning}
                                        onChange={(e) => void handleToggleMetadata(e.target.checked)}
                                    />
                                }
                            />
                        </Stack>
                    </Paper>

                    <Paper variant="outlined" sx={{ p: 1.5 }}>
                        <Stack sx={{ gap: 1 }}>
                            <Stack
                                sx={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    flexWrap: 'wrap',
                                    gap: 1,
                                }}
                            >
                                <Stack
                                    sx={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        minWidth: 0,
                                        gap: 1,
                                    }}
                                >
                                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                        {t`Trackers`}
                                    </Typography>
                                    {status && (
                                        <Chip
                                            size="small"
                                            color={running ? 'primary' : 'default'}
                                            variant={running ? 'filled' : 'outlined'}
                                            label={states[status.state]}
                                            sx={{ maxWidth: '100%' }}
                                        />
                                    )}
                                </Stack>
                                <Button
                                    size="small"
                                    variant={running ? 'outlined' : 'contained'}
                                    color={running ? 'error' : 'primary'}
                                    disabled={busy || !status || !!error || noLoggedInTrackers}
                                    onClick={() => run('trackers')}
                                    sx={{ flexShrink: 0 }}
                                >
                                    {running ? t`Stop` : t`Refresh`}
                                </Button>
                            </Stack>
                            <Typography variant="body2" color="text.secondary">
                                {t`Fetch tracker records without sending reading progress or changing chapter history.`}
                            </Typography>
                            <FormControlLabel
                                labelPlacement="start"
                                sx={{ m: 0, pt: 0.25, width: '100%', justifyContent: 'space-between', gap: 1 }}
                                slotProps={{ typography: { variant: 'body2', color: 'text.secondary' } }}
                                label={t`Mark chapters as read from tracker`}
                                control={
                                    <Switch
                                        size="small"
                                        checked={syncChaptersFromTracker}
                                        disabled={metadataLoading || running}
                                        onChange={(e) =>
                                            void updateTrackingSettings('syncChaptersFromTracker', e.target.checked)
                                        }
                                    />
                                }
                            />
                            {loggedInTrackers.length > 0 && (
                                <Typography variant="caption" color="text.secondary">
                                    {t`Signed in: ${activeTrackersText}`}
                                </Typography>
                            )}
                            {noLoggedInTrackers && (
                                <Alert
                                    severity="warning"
                                    action={
                                        <Button
                                            color="inherit"
                                            size="small"
                                            onClick={() => {
                                                navigate(AppRoutes.settings.children.tracking.path);
                                                onClose();
                                            }}
                                        >
                                            {t`Sign in`}
                                        </Button>
                                    }
                                >
                                    {t`No tracker account is signed in. Sign in to AniList or MyAnimeList in Tracking settings to sync records.`}
                                </Alert>
                            )}
                            {error ? (
                                <Alert
                                    severity="error"
                                    action={
                                        <Button
                                            color="inherit"
                                            size="small"
                                            onClick={() =>
                                                refetch().catch(
                                                    defaultPromiseErrorHandler('LibraryRefreshDialog::retry'),
                                                )
                                            }
                                        >
                                            {t`Retry`}
                                        </Button>
                                    }
                                >
                                    {getErrorMessage(error)}
                                </Alert>
                            ) : (
                                status && (
                                    <Stack sx={{ gap: 0.75 }} role="status">
                                        {total > 0 && (
                                            <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                                                {t`${done} / ${total} records`}
                                            </Typography>
                                        )}
                                        {(running || total > 0) && (
                                            <LinearProgress
                                                aria-label={t`Trackers`}
                                                variant={total ? 'determinate' : 'indeterminate'}
                                                value={total ? (100 * done) / total : 0}
                                            />
                                        )}
                                        {total > 0 && (
                                            <Typography
                                                variant="caption"
                                                color="text.secondary"
                                                sx={{ fontVariantNumeric: 'tabular-nums' }}
                                            >
                                                {t`Updated ${updatedCount} · Skipped ${skippedCount} · Failed ${failedCount}`}
                                            </Typography>
                                        )}
                                        {!noLoggedInTrackers && skippedCount > 0 && (
                                            <Typography variant="caption" color="text.secondary">
                                                {t`Skipped entries use an unlogged tracker or are not on your list.`}
                                            </Typography>
                                        )}
                                    </Stack>
                                )
                            )}
                        </Stack>
                    </Paper>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>{t`Close`}</Button>
                <Button
                    variant="contained"
                    disabled={busy || !jobs || jobs.isRunning || !status || running || !!error}
                    onClick={() => run('both')}
                >{t`Update both`}</Button>
            </DialogActions>
        </Dialog>
    );
}
