/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CloseIcon from '@mui/icons-material/Close';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { AwaitableComponentProps } from 'awaitable-component';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';

export const WebViewDialog = ({
    url,
    hasRetry = false,
    isVisible,
    onExitComplete,
    onDismiss,
    onSubmit,
}: AwaitableComponentProps<boolean> & {
    url: string;
    hasRetry?: boolean;
}) => {
    const { t } = useLingui();
    const webviewUrl = requestManager.getWebviewUrl(url);

    return (
        <Dialog
            open={isVisible}
            onTransitionExited={onExitComplete}
            onClose={onDismiss}
            maxWidth="xl"
            fullWidth
            slotProps={{
                paper: {
                    sx: { height: '85dvh', maxHeight: '85dvh' },
                },
            }}
        >
            <DialogTitle sx={{ py: 1.5, px: 2 }}>
                <Stack
                    sx={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 1,
                    }}
                >
                    <Typography variant="h6" component="span">
                        {t`WebView`}
                    </Typography>
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                        <Button
                            component="a"
                            href={webviewUrl}
                            target="_blank"
                            rel="noreferrer"
                            size="small"
                            startIcon={<OpenInNewIcon />}
                        >
                            {t`Open in new tab`}
                        </Button>
                        <IconButton onClick={onDismiss} size="small" aria-label={t`Close`}>
                            <CloseIcon />
                        </IconButton>
                    </Stack>
                </Stack>
            </DialogTitle>
            <DialogContent
                dividers
                sx={{ p: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 }}
            >
                {isVisible && (
                    <iframe
                        src={webviewUrl}
                        title={t`WebView`}
                        style={{ border: 0, width: '100%', flex: '1 1 0', minHeight: 0 }}
                    />
                )}
            </DialogContent>
            <DialogActions sx={{ justifyContent: 'space-between', px: 2, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
                <Typography variant="body2" color="text.secondary">
                    {t`Complete the verification above, then click Done to sync cookies.`}
                </Typography>
                <Stack sx={{ flexDirection: 'row', gap: 1 }}>
                    <Button onClick={onDismiss}>{t`Cancel`}</Button>
                    <Button variant="contained" onClick={() => onSubmit(true)}>
                        {hasRetry ? t`Done & Retry` : t`Done`}
                    </Button>
                </Stack>
            </DialogActions>
        </Dialog>
    );
};
