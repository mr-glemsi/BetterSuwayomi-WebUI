/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import React, { useEffect, useState, type JSX } from 'react';
import CircularProgress from '@mui/material/CircularProgress';
import Box from '@mui/material/Box';

const SPINNER_SHOW_DELAY_MS = 160;

export function LoadingPlaceholder({
    children,
    shouldRender,
    component,
    componentProps,
    usePadding,
    size,
}: {
    shouldRender?: boolean | (() => boolean);
    children?: React.ReactNode;
    component?: string | React.FunctionComponent<any> | React.ComponentClass<any, any>;
    componentProps?: any;
    usePadding?: boolean;
    size?: number;
}) {
    let condition = true;
    if (shouldRender !== undefined) {
        condition = shouldRender instanceof Function ? shouldRender() : shouldRender;
    }

    const isShowingPlaceholder = !(condition && (component || children));
    const [showSpinner, setShowSpinner] = useState(false);

    useEffect(() => {
        if (!isShowingPlaceholder) {
            setShowSpinner(false);
            return undefined;
        }

        const timer = window.setTimeout(() => {
            setShowSpinner(true);
        }, SPINNER_SHOW_DELAY_MS);

        return () => window.clearTimeout(timer);
    }, [isShowingPlaceholder]);

    if (condition) {
        if (component) {
            return React.createElement(component, componentProps);
        }

        if (children) {
            return children as JSX.Element;
        }
    }

    return (
        <Box
            sx={{
                margin: '0px auto',
                marginTop: usePadding ? 'unset' : '10px',
                marginBottom: usePadding ? 'unset' : '10px',
                padding: usePadding ? '10px 0' : 'unset',
                minHeight: size ?? 40,
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
            }}
        >
            {showSpinner && (
                <Box sx={{ display: 'inline-flex', animation: 'bs-fade-in 140ms ease-out both' }}>
                    <CircularProgress thickness={5} size={size} />
                </Box>
            )}
        </Box>
    );
}
