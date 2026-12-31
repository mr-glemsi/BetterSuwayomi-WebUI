/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';

// !!! IMPORTANT !!! - Update along with vite.config.ts workbox config
export enum ImageCacheKey {
    OTHER = 'image-cache-other',
    EXTENSION_ICONS = 'image-cache-extension-icons',
    MANGA_THUMBNAILS = 'image-cache-manga-thumbnails',
    CHAPTER_PAGES = 'image-cache-chapter-pages',
}

const IMAGE_CACHE_KEYS = Object.values(ImageCacheKey);
const MAX_SESSION_LOADED_URLS = 2000;

if (window.caches) {
    caches.delete('image-cache').catch(defaultPromiseErrorHandler('ImageCache: delete removed "image-cache"'));
}

export class ImageCache {
    private static readonly sessionLoadedUrls = new Set<string>();

    static isSessionLoaded(url: string): boolean {
        return !!url && this.sessionLoadedUrls.has(url);
    }

    static markSessionLoaded(url: string): void {
        if (!url || url.startsWith('blob:') || url.startsWith('data:')) {
            return;
        }

        if (this.sessionLoadedUrls.has(url)) {
            this.sessionLoadedUrls.delete(url);
        } else if (this.sessionLoadedUrls.size >= MAX_SESSION_LOADED_URLS) {
            const oldestUrl = this.sessionLoadedUrls.values().next().value;
            if (oldestUrl !== undefined) {
                this.sessionLoadedUrls.delete(oldestUrl);
            }
        }

        this.sessionLoadedUrls.add(url);
    }

    static forgetSessionLoaded(url: string): void {
        if (url) {
            this.sessionLoadedUrls.delete(url);
        }
    }

    static forgetMangaThumbnails(mangaIds: Iterable<number>): void {
        const idSet = new Set(mangaIds);
        if (idSet.size === 0 || this.sessionLoadedUrls.size === 0) {
            return;
        }
        for (const url of this.sessionLoadedUrls) {
            const match = url.match(/\/manga\/([0-9]+)\/thumbnail/);
            if (match && idSet.has(Number(match[1]))) {
                this.sessionLoadedUrls.delete(url);
            }
        }
    }

    // !!! IMPORTANT !!! - Update along with vite.config.ts workbox config
    static getKeyFor(url: string): ImageCacheKey {
        if (url.match(/\/chapter\/[0-9]+\/page\/[0-9]+/g)) {
            return ImageCacheKey.CHAPTER_PAGES;
        }

        if (url.match(/\/manga\/[0-9]+\/thumbnail/g)) {
            return ImageCacheKey.MANGA_THUMBNAILS;
        }

        if (url.includes('/extension/icon/')) {
            return ImageCacheKey.EXTENSION_ICONS;
        }

        return ImageCacheKey.OTHER;
    }

    static async has(url: string, key: ImageCacheKey = this.getKeyFor(url)): Promise<boolean> {
        if (this.isSessionLoaded(url)) {
            return true;
        }

        try {
            const cache = await caches.open(key);
            const response = await cache.match(url, { ignoreVary: true });

            return response !== undefined;
        } catch (error) {
            return false;
        }
    }

    static async get(url: string, key: ImageCacheKey = this.getKeyFor(url)): Promise<Response | null> {
        try {
            const cache = await caches.open(key);
            const response = await cache.match(url);

            return response || null;
        } catch (error) {
            return null;
        }
    }

    static async clear(key: ImageCacheKey): Promise<void> {
        this.sessionLoadedUrls.clear();
        const cache = await caches.open(key);
        const imageKeys = await cache.keys();

        await Promise.all(imageKeys.map((imageKey) => cache.delete(imageKey)));
    }

    static async clearAll(): Promise<void> {
        this.sessionLoadedUrls.clear();
        IMAGE_CACHE_KEYS.forEach(ImageCache.clear);
    }
}
