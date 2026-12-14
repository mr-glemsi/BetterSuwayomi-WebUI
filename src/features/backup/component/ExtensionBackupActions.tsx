/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useRef, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import {
    createExtensionBackup,
    parseExtensionBackup,
    planExtensionRestore,
} from '@/features/backup/ExtensionBackup.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import {
    getMetadataServerSettings,
    updateMetadataServerSettings,
} from '@/features/settings/services/ServerSettingsMetadata.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';

export function useExtensionBackup() {
    const { t } = useLingui();
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [plan, setPlan] = useState<ReturnType<typeof planExtensionRestore>>();
    const [ids, setIds] = useState<string[]>([]);
    const [merge, setMerge] = useState(true);
    const [restoreError, setRestoreError] = useState<string>();

    const prepare = async (file?: File) => {
        if (busy || plan) {
            return;
        }
        setBusy(true);
        try {
            if (file && file.size > 2 * 1024 * 1024) {
                throw new Error(t`File size must be under 2 MiB`);
            }
            const backup = file ? parseExtensionBackup(await file.text()) : undefined;
            const { data, error } = await requestManager.getExtensionListFetch().response;
            if (error || !data?.fetchExtensions) {
                throw error ?? new Error(t`Unable to load data`);
            }
            const { extensions } = data.fetchExtensions;
            if (backup) {
                const nextPlan = planExtensionRestore(backup, extensions);
                setIds(nextPlan.available.map((item) => item.pkgName));
                setMerge(true);
                setRestoreError(undefined);
                setPlan(nextPlan);
                return;
            }
            const settings = await getMetadataServerSettings({ fetchPolicy: 'network-only' });
            const json = JSON.stringify(createExtensionBackup(extensions, settings.favoriteExtensions), null, 2);
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
            link.download = 'suwayomi.extensions.json';
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        } catch (e) {
            Notifications.error(t`Extension backup failed`, getErrorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    const restore = async () => {
        if (!plan || busy) {
            return;
        }
        setBusy(true);
        setRestoreError(undefined);
        let favoritesMerged = false;
        try {
            if (merge && plan.favorites.length) {
                const settings = await getMetadataServerSettings({ fetchPolicy: 'network-only' });
                await updateMetadataServerSettings('favoriteExtensions', [
                    ...new Set([...settings.favoriteExtensions, ...plan.favorites]),
                ]);
                favoritesMerged = true;
            }
            if (ids.length) {
                const { data, error } = await requestManager.updateExtensions(ids, { install: true }).response;
                if (error) {
                    throw error;
                }
                const installed = new Set(
                    data?.updateExtensions?.extensions.filter((item) => item.isInstalled).map((item) => item.pkgName),
                );
                const failed = ids.filter((id) => !installed.has(id));
                if (failed.length) {
                    setPlan((prev) =>
                        prev
                            ? {
                                  ...prev,
                                  available: prev.available.filter((item) => !installed.has(item.pkgName)),
                                  favorites: favoritesMerged ? [] : prev.favorites,
                              }
                            : undefined,
                    );
                    setIds(failed);
                    throw new Error(failed.join(', '));
                }
            }
            Notifications.success(t`Extension restore complete`);
            setPlan(undefined);
        } catch (e) {
            const msg = getErrorMessage(e);
            setRestoreError(msg);
            Notifications.error(t`Could not restore backup`, msg);
        } finally {
            setBusy(false);
        }
    };
    const installMissingFromLibrary = async () => {
        if (busy || plan) {
            return;
        }
        setBusy(true);
        try {
            const { data, error } = await requestManager.installMissingExtensionsFromLibrary().response;
            if (error || !data?.installMissingExtensionsFromLibrary) {
                throw error ?? new Error(t`Unable to load data`);
            }
            const payload = data.installMissingExtensionsFromLibrary;
            if (!payload.requestedSources.length) {
                Notifications.info(t`All library extensions are already installed`);
                return;
            }
            const installedCount = payload.installedExtensions.length;
            const unmatchedCount = payload.unmatchedSources.length;
            if (installedCount > 0) {
                Notifications.success(
                    t`Installed ${installedCount} missing extension(s)`,
                    unmatchedCount > 0
                        ? t`${unmatchedCount} source(s) could not be matched in configured stores`
                        : undefined,
                );
                await requestManager.getExtensionListFetch().response.catch(() => undefined);
            } else {
                Notifications.warn(t`No matching extensions found for ${unmatchedCount} missing library source(s)`);
            }
        } catch (e) {
            Notifications.error(t`Could not install missing extensions`, getErrorMessage(e));
        } finally {
            setBusy(false);
        }
    };
    const close = () => {
        if (!busy) {
            setPlan(undefined);
            setRestoreError(undefined);
        }
    };
    const controls = (
        <>
            <ListItemButton disabled={busy} onClick={() => prepare()}>
                <ListItemText
                    primary={t`Export extensions and favorites`}
                    secondary={t`Save a JSON list without extension files`}
                />
            </ListItemButton>
            <ListItemButton disabled={busy} onClick={() => input.current?.click()}>
                <ListItemText
                    primary={t`Restore extensions and favorites`}
                    secondary={t`Review missing extensions before installing`}
                />
            </ListItemButton>
            <ListItemButton disabled={busy} onClick={() => void installMissingFromLibrary()}>
                <ListItemText
                    primary={t`Install missing extensions from library`}
                    secondary={t`Find and install extensions for library manga whose source is missing`}
                />
            </ListItemButton>
            <input
                hidden
                ref={input}
                type="file"
                accept=".json"
                onChange={(event) => {
                    const picker = event.currentTarget;
                    const file = picker.files?.[0];
                    picker.value = '';
                    if (file) {
                        void prepare(file);
                    }
                }}
            />
            {plan && (
                <Dialog open onClose={close} fullWidth maxWidth="sm">
                    <DialogTitle>{t`Restore extensions and favorites`}</DialogTitle>
                    <DialogContent dividers sx={{ overflowWrap: 'anywhere' }}>
                        <Stack sx={{ gap: 2 }}>
                            {restoreError && <Alert severity="error">{restoreError}</Alert>}
                            {!!plan.favorites.length && (
                                <Stack sx={{ gap: 0.5 }}>
                                    <Typography variant="subtitle2">{t`Favorites`}</Typography>
                                    <FormControlLabel
                                        control={
                                            <Checkbox
                                                checked={merge}
                                                disabled={busy}
                                                onChange={(_, value) => setMerge(value)}
                                            />
                                        }
                                        label={t`Merge favorites (${plan.favorites.length})`}
                                    />
                                </Stack>
                            )}
                            {!!plan.available.length && (
                                <Stack sx={{ gap: 0.5 }}>
                                    {!!plan.favorites.length && <Divider />}
                                    <Stack
                                        sx={{
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            flexWrap: 'wrap',
                                            gap: 1,
                                        }}
                                    >
                                        <Typography variant="subtitle2">
                                            {t`Ready to install (${plan.available.length})`}
                                        </Typography>
                                        <FormControlLabel
                                            control={
                                                <Checkbox
                                                    size="small"
                                                    disabled={busy}
                                                    checked={ids.length === plan.available.length}
                                                    indeterminate={ids.length > 0 && ids.length < plan.available.length}
                                                    onChange={(_, checked) =>
                                                        setIds(
                                                            checked ? plan.available.map((item) => item.pkgName) : [],
                                                        )
                                                    }
                                                />
                                            }
                                            label={
                                                ids.length === plan.available.length ? t`Deselect all` : t`Select all`
                                            }
                                        />
                                    </Stack>
                                    {plan.available.map((item) => (
                                        <FormControlLabel
                                            key={item.pkgName}
                                            disableTypography
                                            sx={{ display: 'flex', mx: 0 }}
                                            control={
                                                <Checkbox
                                                    disabled={busy}
                                                    checked={ids.includes(item.pkgName)}
                                                    onChange={(_, value) =>
                                                        setIds((prev) =>
                                                            value
                                                                ? [...prev, item.pkgName]
                                                                : prev.filter((id) => id !== item.pkgName),
                                                        )
                                                    }
                                                />
                                            }
                                            label={
                                                <ListItemText
                                                    primary={item.name}
                                                    secondary={[item.pkgName, item.extensionStore?.name]
                                                        .filter(Boolean)
                                                        .join(' · ')}
                                                />
                                            }
                                        />
                                    ))}
                                </Stack>
                            )}
                            {!!plan.unavailable.length && (
                                <Stack sx={{ gap: 0.5 }}>
                                    {(!!plan.favorites.length || !!plan.available.length) && <Divider />}
                                    <Typography variant="subtitle2" color="warning.main">
                                        {t`Unavailable or different store (${plan.unavailable.length})`}
                                    </Typography>
                                    {plan.unavailable.map((id) => (
                                        <Typography
                                            key={id}
                                            variant="body2"
                                            color="text.secondary"
                                            sx={{ fontFamily: 'monospace' }}
                                        >
                                            {id}
                                        </Typography>
                                    ))}
                                </Stack>
                            )}
                            {!plan.available.length && !plan.unavailable.length && (
                                <Typography>{t`No missing extensions`}</Typography>
                            )}
                        </Stack>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={close} disabled={busy}>{t`Cancel`}</Button>
                        <Button
                            variant="contained"
                            startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}
                            onClick={restore}
                            disabled={busy || (!ids.length && !(merge && plan.favorites.length))}
                        >
                            {busy ? t`Restoring...` : t`Restore`}
                        </Button>
                    </DialogActions>
                </Dialog>
            )}
        </>
    );
    return { controls, prepare };
}
