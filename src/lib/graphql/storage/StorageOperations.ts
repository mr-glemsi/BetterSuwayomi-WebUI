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

export const GET_NON_LIBRARY_MANGA_DATA = gql`
    query GET_NON_LIBRARY_MANGA_DATA(
        $filter: NonLibraryDataFilter = HAS_DATA_NEVER_IN_LIBRARY
        $search: String = null
        $offset: Int = 0
        $limit: Int = 80
    ) {
        nonLibraryMangaData(filter: $filter, search: $search, offset: $offset, limit: $limit) {
            totalCount
            filteredCount
            hasMore
            hasDataNeverInLibraryCount
            hasDataNeverInLibrarySizeBytes
            hiddenFromHistoryCount
            inHistoryCount
            removedFromLibraryCount
            visitedOnlyCount
            totalSizeBytes
            filteredSizeBytes
            logsSizeBytes
            logsFileCount
            backupsSizeBytes
            backupsFileCount
            databaseType
            databaseSizeBytes
            items {
                mangaId
                title
                sourceId
                sourceName
                thumbnailUrl
                status
                neverInLibrary
                hasData
                chapterCount
                readChapterCount
                lastReadAt
                cacheSizeBytes
                downloadsSizeBytes
                totalSizeBytes
            }
        }
    }
`;

export const PURGE_MANGA_DATA = gql`
    mutation PURGE_MANGA_DATA($input: PurgeMangaDataInput!) {
        purgeMangaData(input: $input) {
            clientMutationId
            deletedMangaCount
            resetLibraryMangaCount
            freedBytes
            deletedFiles
            purgedMangaIds
        }
    }
`;

export const CLEAR_SERVER_LOGS = gql`
    mutation CLEAR_SERVER_LOGS($input: ClearStorageCacheInput = {}) {
        clearServerLogs(input: $input) {
            clientMutationId
            freedBytes
            deletedFiles
            deletedDirectories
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

export const GET_AI_UPSCALE_STATUS = gql`
    query GET_AI_UPSCALE_STATUS {
        aiUpscaleStatus {
            installed
            installing
            installProgress
            installStage
            installError
            platformSupported
            gpuName
            benchmarkMs
            tier
            recommended
            testedAt
            cacheSizeBytes
            cacheFileCount
        }
    }
`;

export const INSTALL_AI_UPSCALE_ENGINE = gql`
    mutation INSTALL_AI_UPSCALE_ENGINE($input: AiUpscaleActionInput = {}) {
        installAiUpscaleEngine(input: $input) {
            clientMutationId
            status {
                installed
                installing
                installProgress
                installStage
                installError
                platformSupported
                gpuName
                benchmarkMs
                tier
                recommended
                testedAt
                cacheSizeBytes
                cacheFileCount
            }
        }
    }
`;

export const BENCHMARK_AI_UPSCALE = gql`
    mutation BENCHMARK_AI_UPSCALE($input: AiUpscaleActionInput = {}) {
        benchmarkAiUpscale(input: $input) {
            clientMutationId
            status {
                installed
                installing
                installProgress
                installStage
                installError
                platformSupported
                gpuName
                benchmarkMs
                tier
                recommended
                testedAt
                cacheSizeBytes
                cacheFileCount
            }
        }
    }
`;

export const CLEAR_AI_UPSCALE_CACHE = gql`
    mutation CLEAR_AI_UPSCALE_CACHE($input: AiUpscaleActionInput = {}) {
        clearAiUpscaleCache(input: $input) {
            clientMutationId
            freedBytes
            deletedFiles
        }
    }
`;

const AI_CATALOG_FIELDS = `
    hardware {
        gpuName
        vramMb
        isDiscreteGpu
        isSoftwareRenderer
        cpuCores
        totalRamMb
        platformSupported
        detectedAt
    }
    activeUpscaleModelId
    activeColorizeModelId
    cacheSizeBytes
    cacheFileCount
    models {
        id
        name
        kind
        runtime
        speedTier
        scaleFactor
        supportsModes
        usesCoverReference
        downloadSizeMb
        minVramMb
        recommendedVramMb
        license
        description
        installed
        installing
        installProgress
        installStage
        installError
        active
        compatibilityTier
        compatibilityRecommended
        benchmarkMs
        testedAt
        files
    }
`;

export const GET_AI_CATALOG = gql`
    query GET_AI_CATALOG($refreshHardware: Boolean = false) {
        aiCatalog(refreshHardware: $refreshHardware) {
            ${AI_CATALOG_FIELDS}
        }
    }
`;

export const INSTALL_AI_MODEL = gql`
    mutation INSTALL_AI_MODEL($input: AiModelActionInput!) {
        installAiModel(input: $input) {
            clientMutationId
            catalog {
                ${AI_CATALOG_FIELDS}
            }
        }
    }
`;

export const UNINSTALL_AI_MODEL = gql`
    mutation UNINSTALL_AI_MODEL($input: AiModelActionInput!) {
        uninstallAiModel(input: $input) {
            clientMutationId
            catalog {
                ${AI_CATALOG_FIELDS}
            }
        }
    }
`;

export const BENCHMARK_AI_MODEL = gql`
    mutation BENCHMARK_AI_MODEL($input: AiModelActionInput!) {
        benchmarkAiModel(input: $input) {
            clientMutationId
            catalog {
                ${AI_CATALOG_FIELDS}
            }
        }
    }
`;

export const SET_ACTIVE_AI_MODEL = gql`
    mutation SET_ACTIVE_AI_MODEL($input: AiModelActionInput!) {
        setActiveAiModel(input: $input) {
            clientMutationId
            catalog {
                ${AI_CATALOG_FIELDS}
            }
        }
    }
`;
