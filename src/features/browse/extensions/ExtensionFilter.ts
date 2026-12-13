/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { TExtension } from '@/features/extension/Extensions.types.ts';

export type ExtensionFilter = 'all' | 'favorites' | 'installed' | 'available' | 'updates' | 'obsolete';

export function matchesExtensionFilter(
    extension: Pick<TExtension, 'pkgName' | 'isInstalled' | 'isObsolete' | 'hasUpdate'>,
    filter: ExtensionFilter,
    favorites: ReadonlySet<string>,
): boolean {
    switch (filter) {
        case 'favorites':
            return favorites.has(extension.pkgName);
        case 'installed':
            return extension.isInstalled;
        case 'available':
            return !extension.isInstalled;
        case 'updates':
            return extension.isInstalled && extension.hasUpdate && !extension.isObsolete;
        case 'obsolete':
            return extension.isObsolete;
        default:
            return filter === 'all';
    }
}
