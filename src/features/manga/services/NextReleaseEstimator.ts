/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { MangaStatus } from '@/lib/graphql/generated/graphql-base.types.ts';

export interface NextReleaseEstimate {
    intervalDays: number;
    expectedDate: Date;
    daysUntil: number;
    sampleCount: number;
}

const MS_PER_DAY = 86_400_000;
const MIN_RELEASE_DAYS = 3;
const MAX_RELEASE_DAYS = 10;
const MIN_INTERVAL_DAYS = 1;
const MAX_INTERVAL_DAYS = 60;

const FINISHED_STATUSES = new Set<MangaStatus>([
    MangaStatus.Completed,
    MangaStatus.Cancelled,
    MangaStatus.PublishingFinished,
]);

const getDayStartMs = (timestampMs: number): number => {
    const date = new Date(timestampMs);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

const getLocalDayKey = (timestampMs: number): string => {
    const date = new Date(timestampMs);
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

const parseChapterTimestampMs = (chapter: { uploadDate?: string | null; fetchedAt?: string | null }): number | null => {
    const uploadDateMs = Number(chapter.uploadDate);
    if (Number.isFinite(uploadDateMs) && uploadDateMs > 0) {
        return uploadDateMs;
    }

    const fetchedAtSec = Number(chapter.fetchedAt);
    if (Number.isFinite(fetchedAtSec) && fetchedAtSec > 0) {
        return fetchedAtSec * 1000;
    }

    return null;
};

export const estimateNextRelease = (
    chapters: ReadonlyArray<{ uploadDate?: string | null; fetchedAt?: string | null }>,
    status?: MangaStatus | null,
    now: Date = new Date(),
): NextReleaseEstimate | null => {
    if (status && FINISHED_STATUSES.has(status)) {
        return null;
    }

    const maxAllowedMs = now.getTime() + MS_PER_DAY;
    const dayToLatestMs = new Map<string, number>();

    for (const chapter of chapters) {
        const ts = parseChapterTimestampMs(chapter);
        if (ts == null || ts <= 0 || ts > maxAllowedMs) {
            continue;
        }

        const key = getLocalDayKey(ts);
        const existing = dayToLatestMs.get(key);
        if (existing === undefined || ts > existing) {
            dayToLatestMs.set(key, ts);
        }
    }

    const releaseDays = [...dayToLatestMs.values()].toSorted((a, b) => b - a).slice(0, MAX_RELEASE_DAYS);
    if (releaseDays.length < MIN_RELEASE_DAYS) {
        return null;
    }

    const gaps: number[] = [];
    for (let i = 0; i < releaseDays.length - 1; i += 1) {
        const diffDays = Math.round((getDayStartMs(releaseDays[i]) - getDayStartMs(releaseDays[i + 1])) / MS_PER_DAY);
        if (diffDays > 0) {
            gaps.push(diffDays);
        }
    }

    if (!gaps.length) {
        return null;
    }

    const sortedGaps = gaps.toSorted((a, b) => a - b);
    const mid = Math.floor(sortedGaps.length / 2);
    const rawMedian =
        sortedGaps.length % 2 === 0 ? Math.round((sortedGaps[mid - 1] + sortedGaps[mid]) / 2) : sortedGaps[mid];
    const intervalDays = Math.min(MAX_INTERVAL_DAYS, Math.max(MIN_INTERVAL_DAYS, rawMedian));

    const latestDayStart = getDayStartMs(releaseDays[0]);
    const expectedDate = new Date(latestDayStart + intervalDays * MS_PER_DAY);
    const daysUntil = Math.round((expectedDate.getTime() - getDayStartMs(now.getTime())) / MS_PER_DAY);

    return {
        intervalDays,
        expectedDate,
        daysUntil,
        sampleCount: releaseDays.length,
    };
};
