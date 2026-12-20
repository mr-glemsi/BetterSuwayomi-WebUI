/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import gql from 'graphql-tag';

export const GET_STORAGE_STATS = gql`
    query GET_STORAGE_STATS {
        storageStats {
            databaseType
            databaseSizeBytes
            pageCacheSizeBytes
            pageCacheFileCount
            thumbnailCacheSizeBytes
            thumbnailCacheFileCount
            downloadsSizeBytes
            memoryPageCacheSizeBytes
            memoryPageCacheEntryCount
        }
    }
`;

export const CLEAR_PAGE_CACHE = gql`
    mutation CLEAR_PAGE_CACHE($input: ClearStorageCacheInput = {}) {
        clearPageCache(input: $input) {
            clientMutationId
            freedBytes
            deletedFiles
            deletedDirectories
        }
    }
`;

export const CLEAR_THUMBNAIL_CACHE = gql`
    mutation CLEAR_THUMBNAIL_CACHE($input: ClearStorageCacheInput = {}) {
        clearThumbnailCache(input: $input) {
            clientMutationId
            freedBytes
            deletedFiles
            deletedDirectories
        }
    }
`;

export const COMPACT_DATABASE = gql`
    mutation COMPACT_DATABASE($input: CompactDatabaseInput = {}) {
        compactDatabase(input: $input) {
            clientMutationId
            compacted
            sizeBeforeBytes
            sizeAfterBytes
            message
        }
    }
`;

export const GET_LIBRARY_HEALTH = gql`
    query GET_LIBRARY_HEALTH($staleDays: Int = 180) {
        libraryHealth(staleDays: $staleDays) {
            totalLibraryCount
            completedStillUpdatingCount
            brokenSourceMangas {
                id
                title
                sourceId
                sourceName
                thumbnailUrl
                status
                chapterCount
                unreadCount
                latestUploadDate
                chaptersLastFetchedAt
                trackCount
                reason
            }
            staleMangas {
                id
                title
                sourceId
                sourceName
                thumbnailUrl
                status
                chapterCount
                unreadCount
                latestUploadDate
                chaptersLastFetchedAt
                trackCount
                reason
            }
            duplicateGroups {
                normalizedTitle
                displayTitle
                mangas {
                    id
                    title
                    sourceId
                    sourceName
                    thumbnailUrl
                    status
                    chapterCount
                    unreadCount
                    latestUploadDate
                    chaptersLastFetchedAt
                    trackCount
                    reason
                }
            }
        }
    }
`;
