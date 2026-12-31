/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import ShieldIcon from '@mui/icons-material/Shield';
import StopIcon from '@mui/icons-material/Stop';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { sourceChecks, type SourceCheckState } from '@/features/cloudflare/SourceChecks.ts';
import {
    getGroupCheckState,
    groupCloudflareSources,
    type CloudflareSourceGroup,
} from '@/features/cloudflare/SourceGrouping.ts';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { IconWebView } from '@/assets/icons/IconWebView.tsx';
import { WebViewModal } from '@/base/AppAwaitableComponent.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { ListCardAvatar } from '@/base/components/lists/cards/ListCardAvatar.tsx';
import { ListCardContent } from '@/base/components/lists/cards/ListCardContent.tsx';
import { Notifications } from '@/base/notification/Notifications.ts';
import { useAppTitleAndAction } from '@/features/navigation-bar/hooks/useAppTitleAndAction.ts';
import { Sources } from '@/features/source/services/Sources.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type { GetSourcesListQuery } from '@/lib/graphql/generated/graphql.ts';
import { SourceCloudflareStatus } from '@/lib/graphql/generated/graphql-base.types.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';

type SourceListItem = GetSourcesListQuery['sources']['nodes'][number];
type FilterKey = 'ALL' | 'CLOUDFLARE' | 'OK' | 'ERROR' | 'UNSCANNED';

const requestCheck = async (id: string, signal: AbortSignal) => {
    const { data, error } = await requestManager.checkSourceCloudflareStatus(id, signal).response;
    if (!data?.checkSourceCloudflareStatus) {
        throw error ?? new Error('Missing source status');
    }
    return data.checkSourceCloudflareStatus;
};

const checkOne = (id: string) => sourceChecks.check(id, requestCheck, undefined, undefined, { maxRetries: 2 });

const STATUS_SORT_PRIORITY: Record<SourceCloudflareStatus, number> = {
    [SourceCloudflareStatus.CloudflareRequired]: 0,
    [SourceCloudflareStatus.Error]: 1,
    [SourceCloudflareStatus.Ok]: 2,
    [SourceCloudflareStatus.Unsupported]: 3,
};

const getRankForState = (state?: SourceCheckState): number => {
    if (state?.error) {
        return 1;
    }
    if (state?.result) {
        return STATUS_SORT_PRIORITY[state.result.status];
    }
    return 4;
};

const getBucketForState = (state?: SourceCheckState): Exclude<FilterKey, 'ALL'> => {
    if (state?.error) {
        return 'ERROR';
    }
    if (!state?.result) {
        return 'UNSCANNED';
    }
    switch (state.result.status) {
        case SourceCloudflareStatus.CloudflareRequired:
            return 'CLOUDFLARE';
        case SourceCloudflareStatus.Ok:
            return 'OK';
        case SourceCloudflareStatus.Error:
        case SourceCloudflareStatus.Unsupported:
            return 'ERROR';
        default:
            return 'UNSCANNED';
    }
};

export const CloudflareManager = () => {
    const { t, i18n } = useLingui();

    const { data, loading, error, refetch } = requestManager.useGetSourceList();
    const sources = data?.sources.nodes ?? STABLE_EMPTY_ARRAY;

    const httpSources = useMemo(() => sources.filter((source) => !Sources.isLocalSource(source)), [sources]);
    const sourceGroups = useMemo(() => groupCloudflareSources(httpSources, i18n.locale), [httpSources, i18n.locale]);

    const { checkStates, isScanningAll, scanProgress, retryState } = useSyncExternalStore(
        sourceChecks.subscribe,
        sourceChecks.snapshot,
    );
    const [searchParams] = useSearchParams();
    const initialSearchQuery = searchParams.get('q') ?? '';
    const [filter, setFilter] = useState<FilterKey>('ALL');
    const [searchQuery, setSearchQuery] = useState(initialSearchQuery);

    useEffect(() => {
        if (initialSearchQuery) {
            setFilter('ALL');
            setSearchQuery(initialSearchQuery);
        }
    }, [initialSearchQuery]);
    const stopScan = sourceChecks.stop;
    const scanAll = useCallback(
        () =>
            sourceChecks.start(
                sourceGroups.map((group) => group.primary.id),
                requestCheck,
                2,
                { retryErrorRounds: 3 },
            ),
        [sourceGroups],
    );
    const errorGroupIds = useMemo(
        () =>
            sourceGroups
                .filter((group) => getBucketForState(getGroupCheckState(group, checkStates)) === 'ERROR')
                .map((group) => group.primary.id),
        [sourceGroups, checkStates],
    );
    const retryErrors = useCallback(
        () =>
            sourceChecks.start(errorGroupIds, requestCheck, 1, {
                retryErrorRounds: 3,
            }),
        [errorGroupIds],
    );

    const handleOpenWebView = useCallback(
        async (group: CloudflareSourceGroup<SourceListItem>) => {
            const targetId = group.primary.id;
            const targetUrl = getGroupCheckState(group, checkStates)?.result?.url ?? group.primary.homeUrl;
            if (!targetUrl) {
                Notifications.error(t`Source URL is unavailable`);
                return;
            }

            // Recheck once after Done or dismissal, and retry once if KCEF cookie flush or UA sync was still finishing.
            await WebViewModal.show({ url: targetUrl, hasRetry: true }).catch(() => undefined);
            await new Promise<void>((resolve) => {
                setTimeout(resolve, 900);
            });
            await checkOne(targetId);
            const latestState = sourceChecks.snapshot().checkStates[targetId];
            if (
                latestState?.error ||
                latestState?.result?.status === SourceCloudflareStatus.CloudflareRequired ||
                latestState?.result?.status === SourceCloudflareStatus.Error
            ) {
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 1200);
                });
                await checkOne(targetId);
            }
        },
        [checkStates, t],
    );

    const counts = useMemo(() => {
        const result = {
            ALL: sourceGroups.length,
            CLOUDFLARE: 0,
            OK: 0,
            ERROR: 0,
            UNSCANNED: 0,
        };
        for (const group of sourceGroups) {
            result[getBucketForState(getGroupCheckState(group, checkStates))] += 1;
        }
        return result;
    }, [sourceGroups, checkStates]);

    const visibleGroups = useMemo(() => {
        const normalizedQuery = searchQuery.trim().toLowerCase();
        return sourceGroups
            .filter((group) => {
                if (filter !== 'ALL' && getBucketForState(getGroupCheckState(group, checkStates)) !== filter) {
                    return false;
                }
                if (!normalizedQuery) {
                    return true;
                }
                return (
                    group.title.toLowerCase().includes(normalizedQuery) ||
                    (group.hostname?.includes(normalizedQuery) ?? false) ||
                    group.sources.some(
                        (source) =>
                            source.displayName.toLowerCase().includes(normalizedQuery) ||
                            source.name.toLowerCase().includes(normalizedQuery) ||
                            source.lang.toLowerCase().includes(normalizedQuery) ||
                            (source.homeUrl?.toLowerCase().includes(normalizedQuery) ?? false),
                    )
                );
            })
            .toSorted((a, b) => {
                const rankA = getRankForState(getGroupCheckState(a, checkStates));
                const rankB = getRankForState(getGroupCheckState(b, checkStates));
                if (rankA !== rankB) {
                    return rankA - rankB;
                }
                return a.title.localeCompare(b.title);
            });
    }, [sourceGroups, checkStates, filter, searchQuery]);

    useAppTitleAndAction(
        t`Cloudflare`,
        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
            {!isScanningAll && errorGroupIds.length > 0 && (
                <Button variant="outlined" size="small" color="error" startIcon={<RefreshIcon />} onClick={retryErrors}>
                    {t`Retry errors (${errorGroupIds.length})`}
                </Button>
            )}
            <Button
                variant="contained"
                size="small"
                color={isScanningAll ? 'warning' : 'primary'}
                startIcon={isScanningAll ? <StopIcon /> : <ShieldIcon />}
                onClick={isScanningAll ? stopScan : scanAll}
                disabled={!sourceGroups.length}
            >
                {isScanningAll ? t`Stop scan` : t`Scan all`}
            </Button>
        </Stack>,
        [t, isScanningAll, sourceGroups.length, errorGroupIds.length, scanAll, stopScan, retryErrors],
    );

    if (loading) {
        return <LoadingPlaceholder />;
    }

    if (error) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load sources`}
                messageExtra={getErrorMessage(error)}
                retry={() => refetch().catch(() => {})}
            />
        );
    }

    if (!sourceGroups.length) {
        return <EmptyViewAbsoluteCentered message={t`No extensions installed`} />;
    }

    const filterChips: { key: FilterKey; label: string }[] = [
        { key: 'ALL', label: t`All (${counts.ALL})` },
        { key: 'CLOUDFLARE', label: t`Needs Verification (${counts.CLOUDFLARE})` },
        { key: 'OK', label: t`OK (${counts.OK})` },
        { key: 'ERROR', label: t`Error (${counts.ERROR})` },
        { key: 'UNSCANNED', label: t`Not Scanned (${counts.UNSCANNED})` },
    ];

    const progressPercent = scanProgress.total > 0 ? (scanProgress.done / scanProgress.total) * 100 : 0;

    return (
        <Box sx={{ p: 2 }}>
            <Stack sx={{ gap: 2 }}>
                <Stack
                    sx={{
                        flexDirection: { xs: 'column', sm: 'row' },
                        alignItems: { xs: 'stretch', sm: 'center' },
                        justifyContent: 'space-between',
                        gap: 1.5,
                    }}
                >
                    <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: 1 }}>
                        {filterChips.map(({ key, label }) => (
                            <Chip
                                key={key}
                                label={label}
                                sx={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}
                                aria-pressed={filter === key}
                                color={filter === key ? 'primary' : 'default'}
                                variant={filter === key ? 'filled' : 'outlined'}
                                onClick={() => setFilter(key)}
                            />
                        ))}
                    </Stack>
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                        <TextField
                            size="small"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={t`Search sources...`}
                            slotProps={{
                                htmlInput: {
                                    'aria-label': t`Search sources...`,
                                },
                                input: {
                                    startAdornment: (
                                        <InputAdornment position="start">
                                            <SearchIcon fontSize="small" />
                                        </InputAdornment>
                                    ),
                                },
                            }}
                            sx={{ flex: 1, minWidth: { sm: 260 } }}
                        />
                        <CustomTooltip title={t`Clear cached scan results`}>
                            <span>
                                <IconButton
                                    size="small"
                                    aria-label={t`Clear cached scan results`}
                                    disabled={isScanningAll || !Object.keys(checkStates).length}
                                    onClick={() => sourceChecks.reset()}
                                >
                                    <DeleteSweepIcon fontSize="small" />
                                </IconButton>
                            </span>
                        </CustomTooltip>
                    </Stack>
                </Stack>

                {isScanningAll && (
                    <Stack sx={{ gap: 0.5 }}>
                        <Stack
                            sx={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 1,
                            }}
                        >
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                noWrap
                                sx={{ minWidth: 0, fontVariantNumeric: 'tabular-nums' }}
                            >
                                {retryState
                                    ? t`Retrying errors (${retryState.round}/${retryState.maxRounds}): ${scanProgress.done} / ${scanProgress.total}...`
                                    : t`Scanning ${scanProgress.done} / ${scanProgress.total}...`}{' '}
                                {sourceGroups.find((group) => checkStates[group.primary.id]?.checking)?.title}
                            </Typography>
                            <Button size="small" color="warning" onClick={stopScan} sx={{ flexShrink: 0 }}>
                                {t`Stop`}
                            </Button>
                        </Stack>
                        <LinearProgress variant="determinate" value={progressPercent} />
                    </Stack>
                )}

                {!visibleGroups.length ? (
                    <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
                        {t`No sources match the selected filter`}
                    </Typography>
                ) : (
                    <Stack sx={{ gap: 1 }}>
                        {visibleGroups.map((group) => {
                            const source = group.primary;
                            const state = getGroupCheckState(group, checkStates);
                            const result = state?.result;
                            const isChecking = !!state?.checking;
                            const isCloudflare = result?.status === SourceCloudflareStatus.CloudflareRequired;
                            const targetUrl = result?.url ?? source.homeUrl;
                            const detailText =
                                state?.error ?? (result?.status !== SourceCloudflareStatus.Ok ? result?.message : null);

                            return (
                                <Card key={group.key}>
                                    <ListCardContent sx={{ flexWrap: 'wrap', gap: 1.5 }}>
                                        <ListCardAvatar
                                            iconUrl={requestManager.getValidImgUrlFor(source.iconUrl)}
                                            alt={group.title}
                                            slots={{
                                                spinnerImageProps: {
                                                    ignoreQueue: true,
                                                },
                                            }}
                                        />
                                        <Stack sx={{ flex: '1 1 14rem', minWidth: 0, gap: 0.25 }}>
                                            <Stack
                                                sx={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    gap: 1,
                                                    flexWrap: 'wrap',
                                                    minWidth: 0,
                                                }}
                                            >
                                                <Typography variant="subtitle1" noWrap sx={{ maxWidth: '100%' }}>
                                                    {group.title}
                                                </Typography>
                                                {group.langs.length > 0 &&
                                                    (group.langs.length > 1 ? (
                                                        <CustomTooltip title={group.langs.join(', ')}>
                                                            <Chip
                                                                size="small"
                                                                label={group.langChipLabel}
                                                                variant="outlined"
                                                            />
                                                        </CustomTooltip>
                                                    ) : (
                                                        <Chip
                                                            size="small"
                                                            label={group.langChipLabel}
                                                            variant="outlined"
                                                        />
                                                    ))}
                                            </Stack>
                                            {targetUrl && (
                                                <Typography variant="caption" color="text.secondary" noWrap>
                                                    {targetUrl}
                                                </Typography>
                                            )}
                                            {detailText && (
                                                <CustomTooltip title={detailText}>
                                                    <Typography
                                                        variant="caption"
                                                        color="error"
                                                        sx={{
                                                            display: '-webkit-box',
                                                            WebkitLineClamp: 2,
                                                            WebkitBoxOrient: 'vertical',
                                                            overflow: 'hidden',
                                                            overflowWrap: 'anywhere',
                                                        }}
                                                    >
                                                        {detailText}
                                                    </Typography>
                                                </CustomTooltip>
                                            )}
                                        </Stack>

                                        <Stack
                                            sx={{
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                gap: 1,
                                                flexShrink: 0,
                                                flexWrap: 'wrap',
                                                width: { xs: '100%', sm: 'auto' },
                                                justifyContent: { xs: 'flex-start', sm: 'flex-end' },
                                            }}
                                        >
                                            {(() => {
                                                if (isChecking) {
                                                    return (
                                                        <Chip
                                                            size="small"
                                                            color="info"
                                                            icon={<CircularProgress size={14} color="inherit" />}
                                                            label={t`Scanning...`}
                                                        />
                                                    );
                                                }
                                                if (state?.error) {
                                                    return <Chip size="small" color="error" label={t`Error`} />;
                                                }
                                                if (!result) {
                                                    return (
                                                        <Chip size="small" variant="outlined" label={t`Not scanned`} />
                                                    );
                                                }
                                                switch (result.status) {
                                                    case SourceCloudflareStatus.CloudflareRequired:
                                                        return (
                                                            <Chip
                                                                size="small"
                                                                color="warning"
                                                                label={t`Cloudflare Required`}
                                                            />
                                                        );
                                                    case SourceCloudflareStatus.Ok:
                                                        return result.hasClearanceCookie ? (
                                                            <CustomTooltip title={t`Verified (cf_clearance)`}>
                                                                <Chip
                                                                    size="small"
                                                                    color="success"
                                                                    label={t`Verified`}
                                                                />
                                                            </CustomTooltip>
                                                        ) : (
                                                            <Chip size="small" color="success" label={t`OK`} />
                                                        );
                                                    case SourceCloudflareStatus.Error:
                                                    case SourceCloudflareStatus.Unsupported:
                                                        return (
                                                            <CustomTooltip title={result.message ?? t`Error`}>
                                                                <Chip size="small" color="error" label={t`Error`} />
                                                            </CustomTooltip>
                                                        );
                                                    default:
                                                        return null;
                                                }
                                            })()}

                                            <CustomTooltip title={t`Scan source`}>
                                                <span>
                                                    <IconButton
                                                        size="small"
                                                        onClick={() => checkOne(source.id)}
                                                        disabled={isChecking || isScanningAll}
                                                        aria-label={t`Scan source`}
                                                    >
                                                        <RefreshIcon fontSize="small" />
                                                    </IconButton>
                                                </span>
                                            </CustomTooltip>

                                            <Button
                                                size="small"
                                                variant={isCloudflare ? 'contained' : 'outlined'}
                                                startIcon={<IconWebView />}
                                                disabled={!targetUrl || isChecking}
                                                onClick={() => handleOpenWebView(group)}
                                            >
                                                {t`Open in WebView`}
                                            </Button>

                                            <CustomTooltip title={t`Browse`}>
                                                <IconButton
                                                    size="small"
                                                    component={Link}
                                                    to={AppRoutes.sources.children.browse.path(source.id)}
                                                    aria-label={t`Browse`}
                                                >
                                                    <OpenInNewIcon fontSize="small" />
                                                </IconButton>
                                            </CustomTooltip>
                                        </Stack>
                                    </ListCardContent>
                                </Card>
                            );
                        })}
                    </Stack>
                )}
            </Stack>
        </Box>
    );
};
