/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useState } from 'react';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Switch from '@mui/material/Switch';
import CircularProgress from '@mui/material/CircularProgress';
import { useLingui } from '@lingui/react/macro';
import { ListSubheader } from '@/base/components/lists/ListSubheader.tsx';
import { NumberSetting } from '@/base/components/settings/NumberSetting.tsx';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { ServerSettings as ServerSettingsType } from '@/features/settings/Settings.types.ts';
import { DatabaseType } from '@/lib/graphql/generated/graphql-base.types.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';

const formatBytes = (rawBytes: string | number | undefined): string => {
    const bytes = typeof rawBytes === 'string' ? Number(rawBytes) : (rawBytes ?? 0);
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return '0 B';
    }
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
        value /= 1024;
        unitIndex += 1;
    }
    let digits = 1;
    if (unitIndex === 0 || value >= 100) {
        digits = 0;
    }
    return `${value.toFixed(digits)} ${units[unitIndex]}`;
};

export const StorageMaintenanceSection = ({
    serverSettings,
    updateServerSetting,
}: {
    serverSettings: ServerSettingsType;
    updateServerSetting: <Setting extends keyof ServerSettingsType>(
        setting: Setting,
        value: ServerSettingsType[Setting],
    ) => Promise<void>;
}) => {
    const { t } = useLingui();
    const { data, loading, refetch } = requestManager.useGetStorageStats();
    const [busyAction, setBusyAction] = useState<'page' | 'thumb' | 'db' | null>(null);

    const stats = data?.storageStats;
    const isH2 = (stats?.databaseType ?? serverSettings.databaseType) === DatabaseType.H2;

    const handleClearPageCache = async () => {
        setBusyAction('page');
        try {
            const res = await requestManager.clearPageCache().response;
            const freed = formatBytes(res.data?.clearPageCache.freedBytes);
            Notifications.show(t`Online page cache cleared (${freed} freed)`, { variant: 'success' });
            await refetch();
        } catch (e) {
            Notifications.error(t`Failed to clear online page cache`, getErrorMessage(e));
        } finally {
            setBusyAction(null);
        }
    };

    const handleClearThumbnailCache = async () => {
        try {
            await Confirmation.show({
                title: t`Clear thumbnail cache?`,
                message: t`Covers will be re-downloaded from sources when viewed. Cloudflare cookies, library data, and downloads are not affected.`,
                actions: {
                    confirm: {
                        title: t`Clear`,
                    },
                },
            });
        } catch {
            return;
        }

        setBusyAction('thumb');
        try {
            const res = await requestManager.clearThumbnailCache().response;
            const freed = formatBytes(res.data?.clearThumbnailCache.freedBytes);
            Notifications.show(t`Thumbnail cache cleared (${freed} freed)`, { variant: 'success' });
            await refetch();
        } catch (e) {
            Notifications.error(t`Failed to clear thumbnail cache`, getErrorMessage(e));
        } finally {
            setBusyAction(null);
        }
    };

    const handleCompactDatabase = async () => {
        setBusyAction('db');
        try {
            const res = await requestManager.compactDatabase().response;
            const payload = res.data?.compactDatabase;
            if (payload?.compacted) {
                const before = formatBytes(payload.sizeBeforeBytes);
                const after = formatBytes(payload.sizeAfterBytes);
                Notifications.show(t`Database optimized (${before} → ${after})`, { variant: 'success' });
            } else {
                Notifications.show(payload?.message ?? t`Database optimization skipped`, { variant: 'info' });
            }
            await refetch();
        } catch (e) {
            Notifications.error(t`Failed to optimize database`, getErrorMessage(e));
        } finally {
            setBusyAction(null);
        }
    };

    const pageCacheMaxSizeLabel =
        serverSettings.pageCacheMaxSizeMb === 0 ? t`Unlimited` : `${serverSettings.pageCacheMaxSizeMb} MB`;
    const pageCacheMaxAgeLabel =
        serverSettings.pageCacheMaxAgeDays === 0 ? t`Never` : t`${serverSettings.pageCacheMaxAgeDays} days`;

    const fallbackSummary = loading ? t`Calculating…` : '—';

    let pageCacheSummary = fallbackSummary;
    if (stats) {
        const ramPart =
            Number(stats.memoryPageCacheSizeBytes) > 0 ? ` · RAM: ${formatBytes(stats.memoryPageCacheSizeBytes)}` : '';
        pageCacheSummary = `${formatBytes(stats.pageCacheSizeBytes)} (${stats.pageCacheFileCount} ${t`files`})${ramPart}`;
    }

    const thumbCacheSummary = stats
        ? `${formatBytes(stats.thumbnailCacheSizeBytes)} (${stats.thumbnailCacheFileCount} ${t`files`})`
        : fallbackSummary;

    const dbSummary = stats ? formatBytes(stats.databaseSizeBytes) : fallbackSummary;
    const downloadsSummary = stats ? formatBytes(stats.downloadsSizeBytes) : fallbackSummary;

    return (
        <List
            subheader={
                <ListSubheader component="div" id="server-settings-storage-cache">
                    {t`Storage & Cache`}
                </ListSubheader>
            }
        >
            <ListItem>
                <ListItemText
                    primary={t`Stream online pages in memory`}
                    secondary={t`Keep online-read pages in a bounded RAM cache (64 MB) instead of writing them to disk. Reduces SSD writes; downloaded chapters are unaffected.`}
                />
                <Switch
                    edge="end"
                    checked={serverSettings.streamOnlinePagesInMemory}
                    onChange={(e) => {
                        updateServerSetting('streamOnlinePagesInMemory', e.target.checked).catch(
                            defaultPromiseErrorHandler('StorageMaintenanceSection::streamOnlinePagesInMemory'),
                        );
                    }}
                />
            </ListItem>
            <NumberSetting
                settingTitle={t`Online page cache size limit`}
                dialogDescription={t`Maximum disk space used by temporary online-read pages (0 = unlimited). Does not affect downloads, covers, or cookies.`}
                settingValue={pageCacheMaxSizeLabel}
                value={serverSettings.pageCacheMaxSizeMb}
                defaultValue={512}
                minValue={0}
                maxValue={16384}
                stepSize={64}
                valueUnit="MB"
                handleUpdate={(value) => {
                    updateServerSetting('pageCacheMaxSizeMb', value).catch(
                        defaultPromiseErrorHandler('StorageMaintenanceSection::pageCacheMaxSizeMb'),
                    );
                }}
            />
            <NumberSetting
                settingTitle={t`Online page cache retention`}
                dialogDescription={t`Automatically delete cached online pages older than this many days (0 = never).`}
                settingValue={pageCacheMaxAgeLabel}
                value={serverSettings.pageCacheMaxAgeDays}
                defaultValue={7}
                minValue={0}
                maxValue={365}
                stepSize={1}
                valueUnit={t`Day`}
                handleUpdate={(value) => {
                    updateServerSetting('pageCacheMaxAgeDays', value).catch(
                        defaultPromiseErrorHandler('StorageMaintenanceSection::pageCacheMaxAgeDays'),
                    );
                }}
            />
            <ListItemButton disabled={busyAction !== null} onClick={handleClearPageCache}>
                <ListItemText
                    primary={t`Clear online page cache`}
                    secondary={t`Current size: ${pageCacheSummary}. Active downloads, covers, and Cloudflare cookies are preserved.`}
                />
                {busyAction === 'page' && <CircularProgress size={20} />}
            </ListItemButton>
            <ListItemButton disabled={busyAction !== null} onClick={handleClearThumbnailCache}>
                <ListItemText
                    primary={t`Clear thumbnail cache`}
                    secondary={t`Current size: ${thumbCacheSummary}. Covers will be fetched again when viewed.`}
                />
                {busyAction === 'thumb' && <CircularProgress size={20} />}
            </ListItemButton>
            {isH2 && (
                <ListItemButton disabled={busyAction !== null} onClick={handleCompactDatabase}>
                    <ListItemText
                        primary={t`Optimize database`}
                        secondary={t`Current size: ${dbSummary}. Reclaims unused space in the embedded H2 database online without interrupting access.`}
                    />
                    {busyAction === 'db' && <CircularProgress size={20} />}
                </ListItemButton>
            )}
            <ListItem>
                <ListItemText primary={t`Downloaded chapters storage`} secondary={downloadsSummary} />
            </ListItem>
        </List>
    );
};
