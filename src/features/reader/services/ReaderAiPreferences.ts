/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';

const FORWARD_BUFFER_KEY = 'betterSuwayomi.aiUpscaleForwardBuffer.v1';
const COLORIZE_BUFFER_KEY = 'betterSuwayomi.aiColorizeForwardBuffer.v1';
const SHARPNESS_LEVEL_KEY = 'betterSuwayomi.aiSharpnessLevel.v1';
const SHARPNESS_LAST_ACTIVE_KEY = 'betterSuwayomi.aiSharpnessLastActive.v1';
const HIDDEN_READER_MODELS_KEY = 'betterSuwayomi.hiddenReaderAiModels.v1';

export type AiForwardBufferSize = 3 | 6 | 10;
export type AiColorizeBufferSize = 2 | 4 | 6 | 10;
export type AiSharpnessLevel = 'off' | 'low' | 'medium' | 'high';
export type AiActiveSharpnessLevel = Exclude<AiSharpnessLevel, 'off'>;

const DEFAULT_FORWARD_BUFFER: AiForwardBufferSize = 6;
const DEFAULT_COLORIZE_BUFFER: AiColorizeBufferSize = 4;
const DEFAULT_SHARPNESS_LEVEL: AiSharpnessLevel = 'off';
const DEFAULT_ACTIVE_SHARPNESS: AiActiveSharpnessLevel = 'medium';
const listeners = new Set<() => void>();

const notifyListeners = () => {
    listeners.forEach((fn) => fn());
};

export const subscribeAiPreferences = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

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
    notifyListeners();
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
    notifyListeners();
};

export const getAiSharpnessLevel = (): AiSharpnessLevel => {
    try {
        const raw = localStorage.getItem(SHARPNESS_LEVEL_KEY);
        if (raw === 'off' || raw === 'low' || raw === 'medium' || raw === 'high') {
            return raw;
        }
    } catch {
        // ignore storage errors
    }
    return DEFAULT_SHARPNESS_LEVEL;
};

export const getLastActiveAiSharpnessLevel = (): AiActiveSharpnessLevel => {
    try {
        const raw = localStorage.getItem(SHARPNESS_LAST_ACTIVE_KEY);
        if (raw === 'low' || raw === 'medium' || raw === 'high') {
            return raw;
        }
    } catch {
        // ignore storage errors
    }
    return DEFAULT_ACTIVE_SHARPNESS;
};

export const setAiSharpnessLevel = (value: AiSharpnessLevel) => {
    try {
        localStorage.setItem(SHARPNESS_LEVEL_KEY, value);
        if (value !== 'off') {
            localStorage.setItem(SHARPNESS_LAST_ACTIVE_KEY, value);
        }
    } catch {
        // ignore storage errors
    }
    notifyListeners();
};

export const useAiSharpnessLevel = (): AiSharpnessLevel => {
    const [level, setLevel] = useState<AiSharpnessLevel>(() => getAiSharpnessLevel());
    useEffect(() => subscribeAiPreferences(() => setLevel(getAiSharpnessLevel())), []);
    return level;
};

export const getHiddenReaderAiModels = (): Set<string> => {
    try {
        const raw = localStorage.getItem(HIDDEN_READER_MODELS_KEY);
        if (!raw) {
            return new Set();
        }
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return new Set(parsed.filter((item): item is string => typeof item === 'string'));
        }
    } catch {
        // ignore storage errors
    }
    return new Set();
};

export const setModelVisibleInReader = (modelId: string, visible: boolean) => {
    const hidden = getHiddenReaderAiModels();
    if (visible) {
        hidden.delete(modelId);
    } else {
        hidden.add(modelId);
    }
    try {
        localStorage.setItem(HIDDEN_READER_MODELS_KEY, JSON.stringify(Array.from(hidden)));
    } catch {
        // ignore storage errors
    }
    notifyListeners();
};

export const useHiddenReaderAiModels = (): ReadonlySet<string> => {
    const [hidden, setHidden] = useState<Set<string>>(() => getHiddenReaderAiModels());
    useEffect(() => subscribeAiPreferences(() => setHidden(getHiddenReaderAiModels())), []);
    return hidden;
};
