/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

// adopted from: https://github.com/tachiyomiorg/tachiyomi/blob/master/app/src/main/java/eu/kanade/tachiyomi/widget/EmptyView.kt

import { type JSX, useMemo, useState } from 'react';
import Typography from '@mui/material/Typography';
import type { SxProps, Theme } from '@mui/material/styles';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Collapse from '@mui/material/Collapse';
import { useLingui } from '@lingui/react/macro';
import { extractCloudflareWebViewUrl, extractGraphqlExceptionInfo } from '@/lib/HelperFunctions.ts';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';
import { IconWebView } from '@/assets/icons/IconWebView.tsx';
import { WebViewModal } from '@/base/AppAwaitableComponent.ts';

const ERROR_FACES = ['(･o･;)', 'Σ(ಠ_ಠ)', 'ಥ_ಥ', '(˘･_･˘)', '(；￣Д￣)', '(･Д･。'];

function getRandomErrorFace() {
    const randIndex = Math.floor(Math.random() * ERROR_FACES.length);
    return ERROR_FACES[randIndex];
}

export interface EmptyViewProps {
    message: string;
    messageExtra?: JSX.Element | string;
    retry?: () => void;
    noFaces?: boolean;
    sx?: SxProps<Theme>;
}

const ExtraMessage = ({ messageExtra }: Pick<EmptyViewProps, 'messageExtra'>) => {
    const { t } = useLingui();

    const [showFullError, setShowFullError] = useState(false);

    const { isGraphqlException, graphqlError, graphqlStackTrace } = extractGraphqlExceptionInfo(messageExtra);

    if (!isGraphqlException) {
        return (
            <Typography
                variant="body1"
                sx={{ wordBreak: 'break-word', whiteSpace: 'pre-line', maxWidth: '68ch', pointerEvents: 'all' }}
                color="textSecondary"
            >
                {messageExtra}
            </Typography>
        );
    }

    return (
        <>
            <Stack
                sx={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    gap: 1,
                    justifyContent: 'center',
                    alignItems: 'center',
                }}
            >
                <Typography
                    variant="body1"
                    sx={{ wordBreak: 'break-word', whiteSpace: 'pre-line', pointerEvents: 'all' }}
                >
                    {graphqlError}…
                </Typography>
                <Button variant="text" onClick={() => setShowFullError(!showFullError)} sx={{ pointerEvents: 'all' }}>
                    {showFullError ? t`Show less` : t`Show more`}
                </Button>
            </Stack>
            <Collapse in={showFullError}>
                <Typography
                    variant="body1"
                    color="textSecondary"
                    sx={{ wordBreak: 'break-word', whiteSpace: 'pre-line', maxWidth: '68ch', pointerEvents: 'all' }}
                >
                    {graphqlStackTrace}
                </Typography>
            </Collapse>
        </>
    );
};

export function EmptyView({ message, messageExtra, retry, noFaces, sx }: EmptyViewProps) {
    const { t } = useLingui();

    const errorFace = useMemo(() => getRandomErrorFace(), []);
    const cloudflareUrl = useMemo(() => extractCloudflareWebViewUrl(messageExtra), [messageExtra]);

    const handleOpenWebView = async () => {
        if (!cloudflareUrl) {
            return;
        }

        try {
            await WebViewModal.show({ url: cloudflareUrl, hasRetry: !!retry });
            if (retry) {
                await new Promise((resolve) => {
                    setTimeout(resolve, 400);
                });
                retry();
            }
        } catch {
            // Dismissed by user
        }
    };

    return (
        <Stack
            sx={MUIUtil.mergeSx(
                {
                    p: 2,
                    textAlign: 'center',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: '100%',
                    maxWidth: '100%',
                    minHeight: '100%',
                    pointerEvents: 'none',
                },
                sx,
            )}
        >
            {!noFaces && (
                <Typography variant="h3" gutterBottom sx={{ pointerEvents: 'all' }}>
                    {errorFace}
                </Typography>
            )}
            <Typography variant="h5" sx={{ wordBreak: 'break-word', whiteSpace: 'pre-line', pointerEvents: 'all' }}>
                {message}
            </Typography>
            <ExtraMessage messageExtra={messageExtra} />
            {(cloudflareUrl || retry) && (
                <Stack sx={{ flexDirection: 'row', gap: 1, mt: 1, flexWrap: 'wrap', justifyContent: 'center' }}>
                    {cloudflareUrl && (
                        <Button
                            variant="contained"
                            startIcon={<IconWebView />}
                            onClick={handleOpenWebView}
                            sx={{ pointerEvents: 'all' }}
                        >
                            {t`Open in WebView`}
                        </Button>
                    )}
                    {retry && (
                        <Button onClick={retry} sx={{ pointerEvents: 'all' }}>
                            {t`Retry`}
                        </Button>
                    )}
                </Stack>
            )}
        </Stack>
    );
}
