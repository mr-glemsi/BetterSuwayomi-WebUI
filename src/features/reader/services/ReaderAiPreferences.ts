/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

const FORWARD_BUFFER_KEY = 'betterSuwayomi.aiUpscaleForwardBuffer.v1';
const COLORIZE_BUFFER_KEY = 'betterSuwayomi.aiColorizeForwardBuffer.v1';

export type AiForwardBufferSize = 3 | 6 | 10;
export type AiColorizeBufferSize = 2 | 4 | 6 | 10;

const DEFAULT_FORWARD_BUFFER: AiForwardBufferSize = 6;
const DEFAULT_COLORIZE_BUFFER: AiColorizeBufferSize = 4;
const listeners = new Set<() => void>();

export const getAiUpscaleForwardBuffer = (): AiForwardBufferSize => {
    try {
        const raw = Number(localStorage.getItem(FORWARD_BUFFER_KEY));
        if (raw === 3 || raw === 6 || raw === 10) {
            return raw;
        }
    } catch {
        // ignore storage errors
    }
    return DEFAULT_FORWARD_BUFFER;
};

export const setAiUpscaleForwardBuffer = (value: AiForwardBufferSize) => {
    try {
        localStorage.setItem(FORWARD_BUFFER_KEY, String(value));
    } catch {
        // ignore storage errors
    }
    listeners.forEach((fn) => fn());
};

export const getAiColorizeForwardBuffer = (): AiColorizeBufferSize => {
    try {
        const raw = Number(localStorage.getItem(COLORIZE_BUFFER_KEY));
        if (raw === 2 || raw === 4 || raw === 6 || raw === 10) {
            return raw;
        }
    } catch {
        // ignore storage errors
    }
    return DEFAULT_COLORIZE_BUFFER;
};

export const setAiColorizeForwardBuffer = (value: AiColorizeBufferSize) => {
    try {
        localStorage.setItem(COLORIZE_BUFFER_KEY, String(value));
    } catch {
        // ignore storage errors
    }
    listeners.forEach((fn) => fn());
};

export const subscribeAiPreferences = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};
