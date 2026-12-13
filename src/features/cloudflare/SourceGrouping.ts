/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { SourceCheckState } from '@/features/cloudflare/SourceChecks.ts';

export type CloudflareSourceLike = {
    id: string;
    name: string;
    displayName: string;
    lang: string;
    homeUrl?: string | null;
    iconUrl: string;
    extension?: { pkgName?: string | null } | null;
};

export type CloudflareSourceGroup<T extends CloudflareSourceLike = CloudflareSourceLike> = {
    key: string;
    primary: T;
    sources: T[];
    hostname: string | null;
    title: string;
    langs: string[];
    langChipLabel: string;
};

export const normalizeHostname = (url?: string | null): string | null => {
    if (!url) {
        return null;
    }
    try {
        const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
        return host || null;
    } catch {
        return null;
    }
};

const getLangPriority = (lang: string, preferred: string): number => {
    const normalized = lang.toLowerCase();
    if (preferred && normalized === preferred) {
        return 0;
    }
    if (normalized === 'en') {
        return 1;
    }
    if (normalized === 'all') {
        return 2;
    }
    return 3;
};

const pickPrimarySource = <T extends CloudflareSourceLike>(sources: readonly T[], preferredLang: string): T =>
    sources.reduce((best, candidate) => {
        const bestRank = getLangPriority(best.lang, preferredLang);
        const candRank = getLangPriority(candidate.lang, preferredLang);
        if (candRank !== bestRank) {
            return candRank < bestRank ? candidate : best;
        }
        const langCmp = candidate.lang.toLowerCase().localeCompare(best.lang.toLowerCase());
        if (langCmp !== 0) {
            return langCmp < 0 ? candidate : best;
        }
        return candidate.id < best.id ? candidate : best;
    });

const formatLangChipLabel = (langs: readonly string[]): string => {
    if (langs.length <= 2) {
        return langs.join(', ');
    }
    return `${langs[0]}, ${langs[1]}, +${langs.length - 2}`;
};

export const groupCloudflareSources = <T extends CloudflareSourceLike>(
    sources: readonly T[],
    preferredLang?: string,
): CloudflareSourceGroup<T>[] => {
    const normalizedPreferred = preferredLang?.split(/[-_]/)[0]?.toLowerCase() ?? '';
    const buckets = new Map<string, { hostname: string | null; sources: T[] }>();

    for (const source of sources) {
        const hostname = normalizeHostname(source.homeUrl);
        const key = hostname
            ? `${source.extension?.pkgName ?? ''}::${source.name.toLowerCase()}::${hostname}`
            : `source:${source.id}`;
        const existing = buckets.get(key);
        if (existing) {
            existing.sources.push(source);
        } else {
            buckets.set(key, { hostname, sources: [source] });
        }
    }

    const groups: CloudflareSourceGroup<T>[] = [];
    for (const [key, bucket] of buckets) {
        const primary = pickPrimarySource(bucket.sources, normalizedPreferred);
        const primaryLang = primary.lang.toUpperCase();
        const otherLangs = [
            ...new Set(
                bucket.sources
                    .map((source) => source.lang.toUpperCase())
                    .filter((lang) => lang && lang !== primaryLang),
            ),
        ].toSorted();
        const langs = primaryLang ? [primaryLang, ...otherLangs] : otherLangs;

        groups.push({
            key,
            primary,
            sources: bucket.sources,
            hostname: bucket.hostname,
            title: bucket.sources.length > 1 ? primary.name : primary.displayName,
            langs,
            langChipLabel: formatLangChipLabel(langs),
        });
    }

    return groups;
};

export const getGroupCheckState = <T extends { id: string }>(
    group: { primary: T; sources: readonly T[] },
    checkStates: Record<string, SourceCheckState>,
): SourceCheckState | undefined => {
    if (checkStates[group.primary.id]) {
        return checkStates[group.primary.id];
    }
    for (const source of group.sources) {
        if (checkStates[source.id]) {
            return checkStates[source.id];
        }
    }
    return undefined;
};
