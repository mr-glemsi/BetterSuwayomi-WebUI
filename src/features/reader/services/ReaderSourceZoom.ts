/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ReaderAiColorizeStrength, ReaderAiUpscaleMode } from '@/features/reader/Reader.types.ts';
import { PAGE_ZOOM } from '@/features/reader/settings/ReaderSettings.constants.tsx';
import { coerceIn } from '@/lib/HelperFunctions.ts';

const SOURCE_PAGE_ZOOM_KEY = 'betterSuwayomi.sourcePageZoom.v1';

const readSourceZoomMap = (): Record<string, number> => {
    try {
        const raw = localStorage.getItem(SOURCE_PAGE_ZOOM_KEY);
        if (!raw) {
            return {};
        }
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, number>;
        }
    } catch {
        // ignore storage errors
    }
    return {};
};

const writeSourceZoomMap = (map: Record<string, number>) => {
    try {
        localStorage.setItem(SOURCE_PAGE_ZOOM_KEY, JSON.stringify(map));
    } catch {
        // ignore storage errors
    }
};

export const getSourceDefaultZoom = (sourceId: string | undefined): number | null => {
    if (!sourceId) {
        return null;
    }
    const map = readSourceZoomMap();
    const val = map[sourceId];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
        return null;
    }
    return coerceIn(val, PAGE_ZOOM.min, PAGE_ZOOM.max);
};

export const setSourceDefaultZoom = (sourceId: string, zoomPercent: number) => {
    const map = readSourceZoomMap();
    const clamped = coerceIn(Math.round(zoomPercent), PAGE_ZOOM.min, PAGE_ZOOM.max);
    if (clamped === PAGE_ZOOM.default) {
        delete map[sourceId];
    } else {
        map[sourceId] = clamped;
    }
    writeSourceZoomMap(map);
};

export const appendAiUpscaleParam = (
    url: string,
    enabled: boolean,
    mode: ReaderAiUpscaleMode,
    modelId?: string | null,
): string => {
    if (!enabled || !url) {
        return url;
    }
    if (url.startsWith('blob:') || url.startsWith('data:')) {
        return url;
    }
    const separator = url.includes('?') ? '&' : '?';
    const modelPart = modelId ? `&upscaleModel=${encodeURIComponent(modelId)}` : '';
    return `${url}${separator}upscale=${encodeURIComponent(mode)}${modelPart}`;
};

export const appendAiColorizeParam = (
    url: string,
    enabled: boolean,
    strength: ReaderAiColorizeStrength,
    modelId?: string | null,
): string => {
    if (!enabled || !url) {
        return url;
    }
    if (url.startsWith('blob:') || url.startsWith('data:')) {
        return url;
    }
    const separator = url.includes('?') ? '&' : '?';
    const modelPart = modelId ? `&colorizeModel=${encodeURIComponent(modelId)}` : '';
    return `${url}${separator}colorize=${encodeURIComponent(strength)}${modelPart}`;
};
