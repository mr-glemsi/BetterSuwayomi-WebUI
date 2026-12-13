/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { TExtension } from '@/features/extension/Extensions.types.ts';

type Package = { pkgName: string; store: string | null };
type ExtensionBackup = { format: 'suwayomi-extensions-v1'; installed: Package[]; favorites: string[] };

const storeOf = (extension: TExtension): string | null => {
    const url = extension.extensionStore?.indexUrl;
    if (!url || !URL.canParse(url)) {
        return null;
    }
    const parsed = new URL(url);
    // Never put credentials or query parameters in the exported store list.
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
        return null;
    }
    return url;
};

export const createExtensionBackup = (extensions: TExtension[], favorites: string[]): ExtensionBackup => ({
    format: 'suwayomi-extensions-v1',
    installed: extensions
        .filter((item) => item.isInstalled)
        .map((item) => ({ pkgName: item.pkgName, store: storeOf(item) })),
    favorites: [...new Set(favorites)],
});

const validId = (id: unknown): id is string =>
    typeof id === 'string' && id.length <= 255 && /^[\w]+(?:\.[\w]+)+$/.test(id);

export function parseExtensionBackup(text: string): ExtensionBackup {
    const data = JSON.parse(text);
    if (
        data?.format !== 'suwayomi-extensions-v1' ||
        !Array.isArray(data.installed) ||
        !Array.isArray(data.favorites) ||
        !data.favorites.every(validId) ||
        !data.installed.every(
            (item: Package) => validId(item?.pkgName) && (item.store === null || typeof item.store === 'string'),
        )
    ) {
        throw new Error('Invalid extension backup');
    }
    return data;
}

export function planExtensionRestore(backup: ExtensionBackup, extensions: TExtension[]) {
    const current = new Map(extensions.map((item) => [item.pkgName, item]));
    const available: TExtension[] = [];
    const unavailable: string[] = [];
    const seen = new Set<string>();
    for (const { pkgName, store } of backup.installed) {
        const item = current.get(pkgName);
        if (seen.has(pkgName) || item?.isInstalled) {
            continue;
        }
        seen.add(pkgName);
        if (item && !item.isObsolete && store && store === storeOf(item)) {
            available.push(item);
        } else {
            unavailable.push(pkgName);
        }
    }
    return { available, unavailable, favorites: [...new Set(backup.favorites)] };
}
