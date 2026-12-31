/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { CSSProperties, Ref } from 'react';
import { useState, useEffect, useCallback, useRef } from 'react';
import { STABLE_EMPTY_OBJECT } from '@/base/Base.constants.ts';
import CircularProgress from '@mui/material/CircularProgress';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import BrokenImageIcon from '@mui/icons-material/BrokenImage';
import RefreshIcon from '@mui/icons-material/Refresh';
import ImageIcon from '@mui/icons-material/Image';
import type { SxProps, Theme } from '@mui/material/styles';
import { useLingui } from '@lingui/react/macro';
import { usePrevious } from '@mantine/hooks';
import type { ImageRequest } from '@/lib/requests/RequestManager.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { Priority } from '@/lib/Queue.ts';
import { applyStyles } from '@/base/utils/ApplyStyles.ts';
import { useIntersectionObserver } from '@/base/hooks/useIntersectionObserver.tsx';
import { noOp } from '@/lib/HelperFunctions.ts';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';
import { AuthManager } from '@/features/authentication/AuthManager.ts';
import { ImageCache } from '@/lib/service-worker/ImageCache.ts';

const SPINNER_SHOW_DELAY_MS = 180;

export interface SpinnerImageProps {
    shouldLoad?: boolean;

    src: string;
    overrideSrc?: string | null;
    alt: string;

    spinnerSx?: SxProps<Theme> & { small?: boolean };
    spinnerStyle?: CSSProperties;
    imgSx?: SxProps<Theme>;
    imgStyle?: CSSProperties;
    hideImgSx?: Omit<SxProps<Theme>, 'accentColor'>;
    hideImgStyle?: CSSProperties;

    onLoad?: () => void;
    onError?: () => void;

    shouldDecode?: boolean;
    useFetchApi?: boolean;
    disableCors?: boolean;
    ignoreQueue?: boolean;

    priority?: Priority;

    retryKeyPrefix?: string;

    ref?: Ref<HTMLImageElement | HTMLDivElement | null>;
}

export const SpinnerImage = ({ ref, ...props }: SpinnerImageProps) => {
    const {
        shouldLoad = true,
        shouldDecode,
        useFetchApi,
        disableCors,
        ignoreQueue,
        src,
        overrideSrc,
        alt,
        onLoad,
        onError,
        spinnerSx: { small, ...spinnerSx } = STABLE_EMPTY_OBJECT,
        spinnerStyle,
        imgSx,
        imgStyle,
        hideImgSx,
        hideImgStyle,
        priority,
        retryKeyPrefix,
    } = props;

    const { t } = useLingui();

    const loadingIndicatorRef = useRef<HTMLDivElement | null>(null);
    const onLoadRef = useRef(onLoad);
    onLoadRef.current = onLoad;
    const notifiedSyncSrcRef = useRef<string | null>(null);

    const showMissingImageIcon = !src.length;
    const effectiveUseFetchApi = useFetchApi ?? AuthManager.isAuthRequired();
    const isSyncCacheEligible = Boolean(src && shouldLoad && !effectiveUseFetchApi && !hideImgSx);
    const initialCachedUrl = isSyncCacheEligible && ImageCache.isSessionLoaded(src) ? src : undefined;

    const [imageSourceUrl, setImageSourceUrl] = useState<string | undefined>(initialCachedUrl);
    const [wasSyncCached, setWasSyncCached] = useState<boolean>(initialCachedUrl !== undefined);
    const [imgLoadRetryKey, setImgLoadRetryKey] = useState(0);
    const [autoRetryCount, setAutoRetryCount] = useState(0);
    const [isLoading, setIsLoading] = useState<boolean | undefined>(initialCachedUrl !== undefined ? false : undefined);
    const [hasError, setHasError] = useState(false);
    const [isVisible, setIsVisible] = useState(false);
    const [showSpinner, setShowSpinner] = useState(false);

    const previousSrc = usePrevious(src);
    const previousImgLoadRetryKey = usePrevious(imgLoadRetryKey);
    const previousRetryKeyPrefix = usePrevious(retryKeyPrefix);
    const previousAutoRetryCount = usePrevious(autoRetryCount);
    const effectiveShouldLoad = Boolean(shouldLoad || isVisible);

    const updateImageState = (loading: boolean, error: boolean = false, aborted: boolean = false) => {
        setIsLoading(loading);
        setHasError(error);

        if (error && !loading && !aborted) {
            onError?.();
        }

        if (!loading && !error && !aborted) {
            onLoad?.();
        }
    };

    const handleSyncCachedImgError = useCallback(() => {
        if (!wasSyncCached) {
            return;
        }
        ImageCache.forgetSessionLoaded(src);
        notifiedSyncSrcRef.current = null;
        setWasSyncCached(false);
        setImageSourceUrl(undefined);
        setIsLoading(true);
        setHasError(false);
    }, [wasSyncCached, src]);

    useIntersectionObserver(
        loadingIndicatorRef,
        useCallback((entries) => setIsVisible(entries[0].isIntersecting), []),
    );

    useEffect(() => {
        if (wasSyncCached && imageSourceUrl === src && notifiedSyncSrcRef.current !== src) {
            notifiedSyncSrcRef.current = src;
            onLoadRef.current?.();
        }
        if (!wasSyncCached) {
            notifiedSyncSrcRef.current = null;
        }
    }, [wasSyncCached, imageSourceUrl, src]);

    useEffect(() => {
        if (!isVisible || !isLoading) {
            setShowSpinner(false);
            return undefined;
        }
        const timer = window.setTimeout(() => {
            setShowSpinner(true);
        }, SPINNER_SHOW_DELAY_MS);
        return () => window.clearTimeout(timer);
    }, [isVisible, isLoading]);

    useEffect(() => {
        if (previousSrc !== undefined && previousSrc !== src) {
            const cachedUrl = isSyncCacheEligible && ImageCache.isSessionLoaded(src) ? src : undefined;
            setImageSourceUrl(cachedUrl);
            setWasSyncCached(cachedUrl !== undefined);
            setHasError(false);
            setIsLoading(cachedUrl !== undefined ? false : undefined);
            setAutoRetryCount(0);
        }
    }, [src, previousSrc, isSyncCacheEligible]);

    // Auto-heal transient CDN/network failures (up to 2 retries) while the page is inside the active load window.
    useEffect(() => {
        if (!hasError || isLoading !== false || !effectiveShouldLoad || showMissingImageIcon || autoRetryCount >= 2) {
            return undefined;
        }
        const delayMs = autoRetryCount === 0 ? 900 : 2200;
        const timer = window.setTimeout(() => {
            setAutoRetryCount((count) => count + 1);
        }, delayMs);
        return () => window.clearTimeout(timer);
    }, [hasError, isLoading, effectiveShouldLoad, showMissingImageIcon, autoRetryCount]);

    useEffect(() => {
        const didSrcChange = previousSrc !== src;
        const isLoadedAndSrcUnchanged = !!imageSourceUrl && !didSrcChange;

        const isLocalRetry =
            hasError && previousImgLoadRetryKey !== undefined && previousImgLoadRetryKey !== imgLoadRetryKey;
        const isGlobalRetry =
            hasError && previousRetryKeyPrefix !== undefined && previousRetryKeyPrefix !== retryKeyPrefix;
        const isAutoRetry =
            hasError && previousAutoRetryCount !== undefined && previousAutoRetryCount !== autoRetryCount;
        const isRetry = isLocalRetry || isGlobalRetry || isAutoRetry;

        if (!isRetry && isSyncCacheEligible && ImageCache.isSessionLoaded(src)) {
            if (imageSourceUrl !== src || !wasSyncCached || isLoading !== false || hasError) {
                setImageSourceUrl(src);
                setWasSyncCached(true);
                setIsLoading(false);
                setHasError(false);
            }
            return () => {};
        }

        const finalShouldLoad = effectiveShouldLoad || isRetry;

        if (showMissingImageIcon || !finalShouldLoad || isLoadedAndSrcUnchanged) {
            if (!finalShouldLoad && !imageSourceUrl) {
                setIsLoading(false);
            }
            return () => {};
        }

        let isAborted = false;
        let imageRequest: ImageRequest = {
            response: Promise.resolve(''),
            cleanup: noOp,
            abortRequest: noOp,
            fromCache: false,
        };
        const abortRequest = () => {
            isAborted = true;
            imageRequest.cleanup();
            imageRequest.abortRequest(new Error('Component was unmounted'));
        };
        const fetchImage = async () => {
            try {
                imageRequest = await requestManager.requestImage(src, {
                    priority,
                    shouldDecode,
                    useFetchApi,
                    disableCors,
                    ignoreQueue,
                });

                // In case the request got aborted before it was queued, abort the actual queued request and stop immediately
                // so a cancelled effect can never clobber loading/loaded state of a newer effect.
                if (isAborted) {
                    abortRequest();
                    return;
                }

                if (!imageRequest.fromCache) {
                    updateImageState(true);
                }

                const image = await imageRequest.response;
                if (isAborted) {
                    return;
                }

                if (!effectiveUseFetchApi && !image.startsWith('blob:')) {
                    ImageCache.markSessionLoaded(src);
                }

                setImageSourceUrl(image);
                updateImageState(false);
            } catch (e) {
                if (isAborted) {
                    return;
                }
                const wasAborted =
                    e instanceof Error && (e.name === 'AbortError' || e.message === 'Component was unmounted');
                updateImageState(false, !wasAborted, wasAborted);
            }
        };

        fetchImage().catch(() => {});

        return () => {
            abortRequest();
        };
    }, [
        src,
        imgLoadRetryKey,
        retryKeyPrefix,
        autoRetryCount,
        showMissingImageIcon,
        effectiveShouldLoad,
        wasSyncCached,
        isSyncCacheEligible,
        effectiveUseFetchApi,
    ]);

    const shouldFadeIn = !wasSyncCached && !hideImgSx && !!imageSourceUrl && !isLoading && !hasError;

    return (
        <>
            {showMissingImageIcon ? (
                <Stack
                    ref={ref}
                    sx={MUIUtil.mergeSx(
                        {
                            height: '100%',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: (theme) => theme.vars.palette.background.default,
                        },
                        spinnerSx,
                    )}
                    style={spinnerStyle}
                >
                    <ImageIcon fontSize="large" />
                </Stack>
            ) : (
                <Box
                    component="img"
                    key={`${src}_${imgLoadRetryKey}_${retryKeyPrefix}`}
                    sx={[
                        ...(Array.isArray(imgSx) ? (imgSx ?? []) : [imgSx]),
                        applyStyles(shouldFadeIn, {
                            animation: 'bs-fade-in 150ms cubic-bezier(0.2, 0, 0, 1)',
                        }),
                        applyStyles(!imageSourceUrl || isLoading || hasError, {
                            ...hideImgSx,
                            ...applyStyles(!hideImgSx, {
                                display: 'none',
                            }),
                        }),
                    ]}
                    style={{
                        ...imgStyle,
                        ...hideImgStyle,
                    }}
                    ref={ref}
                    crossOrigin={disableCors ? undefined : 'anonymous'}
                    src={overrideSrc || imageSourceUrl}
                    alt={alt}
                    draggable={false}
                    onError={wasSyncCached ? handleSyncCachedImgError : undefined}
                />
            )}
            {(!!isLoading || (src && !imageSourceUrl) || hasError) && (
                <Stack
                    ref={loadingIndicatorRef}
                    sx={MUIUtil.mergeSx(
                        {
                            height: '100%',
                            justifyContent: 'center',
                            alignItems: 'center',
                        },
                        spinnerSx,
                    )}
                    style={spinnerStyle}
                >
                    <Stack
                        sx={{
                            height: '100%',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        {showSpinner && (
                            <Box sx={{ display: 'inline-flex', animation: 'bs-fade-in 140ms ease-out both' }}>
                                <CircularProgress thickness={5} />
                            </Box>
                        )}
                        {hasError && isLoading === false && (
                            <>
                                <BrokenImageIcon />
                                <Button
                                    startIcon={!small && <RefreshIcon />}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        setAutoRetryCount(0);
                                        setImgLoadRetryKey((prevState) => (prevState + 1) % 100);
                                    }}
                                    size={small ? 'small' : 'large'}
                                >
                                    {small ? <RefreshIcon /> : t`Retry`}
                                </Button>
                            </>
                        )}
                    </Stack>
                </Stack>
            )}
        </>
    );
};
