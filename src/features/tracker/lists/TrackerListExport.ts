/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { TrackerListEntryItem, TrackerListMeta } from '@/features/tracker/lists/TrackerLists.types.ts';

export type TrackerExportFormat = 'ai' | 'compact' | 'csv';
export type TrackerExportScope = 'all' | 'filtered';

const FORMAT_LABELS: Record<string, string> = {
    manga: 'Manga',
    manhwa: 'Manhwa',
    manhua: 'Manhua',
    one_shot: 'One-shot',
    doujinshi: 'Doujinshi',
    oel: 'OEL',
};

const PUBLISHING_STATUS_LABELS: Record<string, string> = {
    ongoing: 'Ongoing',
    completed: 'Completed',
    hiatus: 'Hiatus',
    cancelled: 'Cancelled',
    not_yet_released: 'Not yet released',
};

function formatChapterNum(val: number): string {
    return Number.isInteger(val) ? val.toString() : val.toFixed(1);
}

function getFormatLabel(value: string): string {
    if (!value) {
        return '';
    }
    return FORMAT_LABELS[value] ?? value;
}

function getPublishingStatusLabel(value: string): string {
    if (!value) {
        return '';
    }
    return PUBLISHING_STATUS_LABELS[value] ?? value;
}

function compareByScoreThenTitle(a: TrackerListEntryItem, b: TrackerListEntryItem): number {
    const av = a.normalizedUserScore;
    const bv = b.normalizedUserScore;
    const aMissing = av === null || av <= 0;
    const bMissing = bv === null || bv <= 0;
    if (aMissing && bMissing) {
        return a.title.localeCompare(b.title);
    }
    if (aMissing) {
        return 1;
    }
    if (bMissing) {
        return -1;
    }
    if (av === bv) {
        return a.title.localeCompare(b.title);
    }
    return bv - av;
}

function escapeCsvField(raw: string | number | boolean | null | undefined): string {
    if (raw === null || raw === undefined) {
        return '';
    }
    const str = String(raw);
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replaceAll('"', '""')}"`;
    }
    return str;
}

export interface FormatTrackerListExportOptions {
    tracker: TrackerListMeta;
    entries: TrackerListEntryItem[];
    statusLabelMap: Map<number, string>;
    format: TrackerExportFormat;
    includeGenres: boolean;
    includeCommunityScore: boolean;
}

function formatAiExport(options: FormatTrackerListExportOptions): string {
    const { tracker, entries, statusLabelMap, includeGenres, includeCommunityScore } = options;
    const lines: string[] = [`# ${tracker.name} Manga List (${entries.length} titles)`, ''];

    const orderedStatusIds: number[] = tracker.statuses.map((s) => s.value);
    const seen = new Set<number>(orderedStatusIds);
    for (const entry of entries) {
        if (!seen.has(entry.status)) {
            seen.add(entry.status);
            orderedStatusIds.push(entry.status);
        }
    }

    const grouped = new Map<number, TrackerListEntryItem[]>();
    for (const entry of entries) {
        const list = grouped.get(entry.status);
        if (list) {
            list.push(entry);
        } else {
            grouped.set(entry.status, [entry]);
        }
    }

    for (const statusId of orderedStatusIds) {
        const group = grouped.get(statusId);
        if (!group || group.length === 0) {
            continue;
        }
        group.sort(compareByScoreThenTitle);
        const statusName = statusLabelMap.get(statusId) ?? `Status ${statusId}`;
        lines.push(`## ${statusName} (${group.length})`);

        for (const entry of group) {
            const parts: string[] = [];
            const fmt = getFormatLabel(entry.format);
            if (fmt) {
                parts.push(fmt);
            }
            const pub = getPublishingStatusLabel(entry.publishingStatus);
            if (pub) {
                parts.push(pub);
            }
            if (entry.normalizedUserScore !== null && entry.normalizedUserScore > 0) {
                const userScoreText = entry.displayScore || entry.normalizedUserScore.toFixed(1);
                parts.push(`My: ${userScoreText}`);
            }
            if (includeCommunityScore && entry.communityScore !== null && entry.communityScore > 0) {
                parts.push(`Avg: ${entry.communityScore.toFixed(1)}`);
            }
            if (entry.totalChapters > 0) {
                parts.push(`Ch: ${formatChapterNum(entry.lastChapterRead)}/${entry.totalChapters}`);
            } else if (entry.lastChapterRead > 0) {
                parts.push(`Ch: ${formatChapterNum(entry.lastChapterRead)}`);
            }
            if (includeGenres && entry.genres.length > 0) {
                parts.push(entry.genres.join(', '));
            }

            if (parts.length > 0) {
                lines.push(`- ${entry.title} [${parts.join(' | ')}]`);
            } else {
                lines.push(`- ${entry.title}`);
            }
        }
        lines.push('');
    }

    return lines.join('\n').trimEnd();
}

function formatCompactExport(options: FormatTrackerListExportOptions): string {
    const { entries, statusLabelMap } = options;
    return entries
        .map((entry) => {
            const statusName = statusLabelMap.get(entry.status) ?? `Status ${entry.status}`;
            let scorePart = '';
            if (entry.normalizedUserScore !== null && entry.normalizedUserScore > 0) {
                scorePart = ` | My: ${entry.displayScore || entry.normalizedUserScore.toFixed(1)}`;
            }
            let chapterPart = '';
            if (entry.totalChapters > 0) {
                chapterPart = ` | Ch: ${formatChapterNum(entry.lastChapterRead)}/${entry.totalChapters}`;
            } else if (entry.lastChapterRead > 0) {
                chapterPart = ` | Ch: ${formatChapterNum(entry.lastChapterRead)}`;
            }
            return `${entry.title} — ${statusName}${scorePart}${chapterPart}`;
        })
        .join('\n');
}

function formatCsvExport(options: FormatTrackerListExportOptions): string {
    const { entries, statusLabelMap } = options;
    const header = [
        'Title',
        'Status',
        'MyScore',
        'MyScore10',
        'CommunityScore',
        'ChaptersRead',
        'TotalChapters',
        'PublishingStatus',
        'Format',
        'Genres',
        'InLibrary',
        'Url',
    ].join(',');

    const rows = entries.map((entry) => {
        const statusName = statusLabelMap.get(entry.status) ?? `Status ${entry.status}`;
        const hasUserScore = entry.normalizedUserScore !== null && entry.normalizedUserScore > 0;
        const myScoreRaw = hasUserScore ? entry.displayScore : '';
        const myScore10 = hasUserScore ? entry.normalizedUserScore!.toFixed(2) : '';
        const commScore =
            entry.communityScore !== null && entry.communityScore > 0 ? entry.communityScore.toFixed(2) : '';

        return [
            escapeCsvField(entry.title),
            escapeCsvField(statusName),
            escapeCsvField(myScoreRaw),
            escapeCsvField(myScore10),
            escapeCsvField(commScore),
            escapeCsvField(formatChapterNum(entry.lastChapterRead)),
            escapeCsvField(entry.totalChapters > 0 ? entry.totalChapters : ''),
            escapeCsvField(getPublishingStatusLabel(entry.publishingStatus)),
            escapeCsvField(getFormatLabel(entry.format)),
            escapeCsvField(entry.genres.join('; ')),
            escapeCsvField(entry.inLibrary ? 'Yes' : 'No'),
            escapeCsvField(entry.trackingUrl),
        ].join(',');
    });

    return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

export function formatTrackerListExport(options: FormatTrackerListExportOptions): string {
    if (options.format === 'compact') {
        return formatCompactExport(options);
    }
    if (options.format === 'csv') {
        return formatCsvExport(options);
    }
    return formatAiExport(options);
}

export function buildExportFilename(
    trackerName: string,
    scope: TrackerExportScope,
    format: TrackerExportFormat,
): string {
    const slug = trackerName
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/g, '-')
        .replaceAll(/^-|-$/g, '');
    const date = new Date().toISOString().slice(0, 10);
    const scopePart = scope === 'filtered' ? '-filtered' : '';
    const ext = format === 'csv' ? 'csv' : 'txt';
    return `${slug || 'tracker'}-manga-list${scopePart}-${date}.${ext}`;
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
}
