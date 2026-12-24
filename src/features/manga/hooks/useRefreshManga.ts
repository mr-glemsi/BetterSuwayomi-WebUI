/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useCallback, useState } from 'react';
import { CombinedGraphQLErrors } from '@apollo/client';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { baseCleanup } from '@/base/utils/Strings.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { Trackers } from '@/features/tracker/services/Trackers.ts';
import { GET_TRACKERS_BIND } from '@/lib/graphql/tracker/TrackerQuery.ts';
import type { GetTrackersBindQuery } from '@/lib/graphql/generated/graphql.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';

type MangaTrackRecordRef = {
    id: number;
    trackerId: number;
};

export const useRefreshManga = (mangaId: string, trackRecords?: readonly MangaTrackRecordRef[]) => {
    const { t } = useLingui();
    const [fetchingOnline, setFetchingOnline] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const hasTrackRecords = !!trackRecords?.length;
    const trackerList = requestManager.useGetTrackerList<GetTrackersBindQuery>(GET_TRACKERS_BIND, {
        skip: !hasTrackRecords,
    });
    const trackers = trackerList.data?.trackers.nodes ?? STABLE_EMPTY_ARRAY;

    const handleRefresh = useCallback(async () => {
        setFetchingOnline(true);
        setError(null);

        const handleError = (e: unknown) => {
            if (CombinedGraphQLErrors.is(e) && baseCleanup(e.message) === 'no chapters found') {
                return;
            }

            setError(e);
        };

        const refreshSourcePromise = (async () => {
            try {
                const { error: tmpError } = await requestManager.refreshManga(mangaId, {
                    awaitRefetchQueries: true,
                    errorPolicy: 'all',
                }).response;

                handleError(tmpError);
            } catch (e) {
                handleError(e);
            }
        })();

        const refreshTrackersPromise = (async () => {
            if (!trackRecords?.length) {
                return;
            }

            const mutableRecords = [...trackRecords];
            const loggedInIds = trackers.length
                ? Trackers.getIds(Trackers.getLoggedIn(Trackers.getTrackers(mutableRecords, trackers)))
                : mutableRecords.map((record) => record.trackerId);

            const recordsToRefresh = mutableRecords.filter((record) => loggedInIds.includes(record.trackerId));
            if (!recordsToRefresh.length) {
                return;
            }

            try {
                await Promise.all(
                    recordsToRefresh.map(
                        (record) => requestManager.fetchTrackBind(record.id, { awaitRefetchQueries: true }).response,
                    ),
                );
            } catch (e) {
                Notifications.error(t`Could not load latest track info from tracker`, getErrorMessage(e));
            }
        })();

        try {
            await Promise.all([refreshSourcePromise, refreshTrackersPromise]);
        } finally {
            setFetchingOnline(false);
        }
    }, [mangaId, trackRecords, trackers, t]);

    return [handleRefresh, { loading: fetchingOnline, error }] as const;
};
