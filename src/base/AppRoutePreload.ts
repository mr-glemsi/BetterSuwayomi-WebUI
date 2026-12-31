/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { AppRoutes } from '@/base/AppRoute.constants.ts';

export const RouteLoaders = {
    browse: () => import('@/features/browse/screens/Browse.tsx'),
    discover: () => import('@/features/browse/discover/Discover.tsx'),
    trackerLists: () => import('@/features/tracker/screens/TrackerLists.tsx'),
    cloudflare: () => import('@/features/cloudflare/screens/CloudflareManager.tsx'),
    downloads: () => import('@/features/downloads/screens/DownloadQueue.tsx'),
    library: () => import('@/features/library/screens/Library.tsx'),
    manga: () => import('@/features/manga/screens/Manga.tsx'),
    settings: () => import('@/features/settings/screens/Settings.tsx'),
    about: () => import('@/features/settings/screens/About.tsx'),
    sourceMangas: () => import('@/features/source/browse/screens/SourceMangas.tsx'),
    updates: () => import('@/features/updates/screens/Updates.tsx'),
    history: () => import('@/features/history/screens/History.tsx'),
    more: () => import('@/features/settings/screens/More.tsx'),
} as const;

type RouteLoader = () => Promise<unknown>;

const preloadedLoaders = new Set<RouteLoader>();

const resolveLoaderForPath = (path: string): RouteLoader | null => {
    const [pathname] = path.split('?');

    if (pathname.startsWith('/manga/') && !pathname.includes('/chapter/')) {
        return RouteLoaders.manga;
    }
    if (pathname === AppRoutes.library.path()) {
        return RouteLoaders.library;
    }
    if (pathname === AppRoutes.updates.path) {
        return RouteLoaders.updates;
    }
    if (pathname === AppRoutes.history.path) {
        return RouteLoaders.history;
    }
    if (pathname === AppRoutes.browse.path()) {
        return RouteLoaders.browse;
    }
    if (pathname === AppRoutes.discover.path) {
        return RouteLoaders.discover;
    }
    if (pathname === AppRoutes.trackerLists.path) {
        return RouteLoaders.trackerLists;
    }
    if (pathname === AppRoutes.downloads.path) {
        return RouteLoaders.downloads;
    }
    if (pathname === AppRoutes.cloudflare.path) {
        return RouteLoaders.cloudflare;
    }
    if (pathname === AppRoutes.settings.path || pathname.startsWith(`${AppRoutes.settings.path}/`)) {
        return RouteLoaders.settings;
    }
    if (pathname === AppRoutes.about.path) {
        return RouteLoaders.about;
    }
    if (pathname === AppRoutes.more.path) {
        return RouteLoaders.more;
    }
    if (pathname.startsWith('/sources/') && !pathname.endsWith('/configure') && !pathname.endsWith('/search')) {
        return RouteLoaders.sourceMangas;
    }

    return null;
};

export const preloadRoutePath = (path: string | undefined): void => {
    if (!path) {
        return;
    }

    const loader = resolveLoaderForPath(path);
    if (!loader || preloadedLoaders.has(loader)) {
        return;
    }

    preloadedLoaders.add(loader);
    loader().catch(() => {
        preloadedLoaders.delete(loader);
    });
};
