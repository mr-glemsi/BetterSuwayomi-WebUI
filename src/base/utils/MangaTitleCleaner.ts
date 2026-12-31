/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { enhancedCleanup, escapeRegex } from '@/base/utils/Strings.ts';

export type MangaCreatorMeta = {
    author?: string | null;
    artist?: string | null;
};

const BRACKET_BLOCK_REGEX = /[([【]([^()[\]【】]+)[)\]】]/gu;
const TRAILING_BRACKET_REGEX = /\s*[([【]([^()[\]【】]+)[)\]】]\s*$/u;
const PROTECTED_BRACKET_REGEX =
    /\b(?:(?:light|web)\s+novel|novel|doujin(?:shi)?|anthology|spin[\s-]*off|side[\s-]*stor(?:y|ies)|gaiden|part\s*\d+|season\s*\d+|arc\s*\d+|chapter\s*\d+|ch\.?\s*\d+|vol(?:ume)?\.?\s*\d+|one[\s-]*shot|oneshot|sequel|prequel|pilot|prologue)\b/i;
const AUTHOR_PREFIX_REGEX = /^(?:(?:story|art|written|illustrated|drawn)\s+)?by\s+/i;
const CONTRACTION_REGEX = /['’](s|re|ve|ll|d|m|t)\b/gi;
const TAG_TOKEN_SPLIT_REGEX = /[\s\-/,|·•~:&]+/u;
const NON_ALNUM_REGEX = /[^\p{L}\p{N}]+/gu;
const WHITESPACE_REGEX = /\s+/gu;

const PLACEHOLDER_AUTHORS = new Set(['unknown', 'n/a', 'na', 'none', 'anonymous', 'anon', '-']);

const KNOWN_NOISE_PHRASES = [
    'full color',
    'full colour',
    'all ages',
    'official release',
    'official translation',
    'official english',
    'official simulpub',
    'web comic',
    'long strip',
    'pocket comics',
    'seven seas',
    'yen press',
    'line webtoon',
    'k manga',
    'r-18',
    'r 18',
    'r-19',
    'r 19',
    'b&w',
    'b w',
] as const;

const KNOWN_NOISE_PHRASE_REGEXES = KNOWN_NOISE_PHRASES.map(
    (phrase) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(phrase)}(?![\\p{L}\\p{N}])`, 'gu'),
);

const KNOWN_NOISE_CORE_TOKENS = new Set([
    'official',
    'colored',
    'color',
    'colour',
    'coloured',
    'webtoon',
    'webcomic',
    'manhwa',
    'manhua',
    'manga',
    'comic',
    'comics',
    'toon',
    'uncensored',
    'censored',
    'remastered',
    'remaster',
    'raw',
    'raws',
    'digital',
    'hd',
    'hq',
    'complete',
    'completed',
    'vertical',
    'scroll',
    'serialized',
    'serialization',
    'simulpub',
    'scanlation',
    'scans',
    'scan',
    'tl',
    'mtl',
    'promo',
    'promotional',
    'mature',
    'adult',
    'nsfw',
    'sfw',
    '18+',
    'r18',
    '19+',
    'r19',
    '15+',
    'tr',
    'tur',
    'turkish',
    'turkce',
    'en',
    'eng',
    'english',
    'jp',
    'jpn',
    'japanese',
    'kr',
    'kor',
    'korean',
    'cn',
    'chn',
    'ch',
    'chinese',
    'es',
    'esp',
    'spanish',
    'fr',
    'fre',
    'french',
    'de',
    'ger',
    'german',
    'pt',
    'br',
    'portuguese',
    'ru',
    'rus',
    'russian',
    'id',
    'ind',
    'indonesian',
    'vi',
    'vie',
    'vietnamese',
    'ar',
    'ara',
    'arabic',
    'it',
    'ita',
    'italian',
    'pl',
    'pol',
    'polish',
    'th',
    'tha',
    'thai',
    'tapas',
    'tappytoon',
    'lezhin',
    'toomics',
    'manta',
    'comikey',
    'mangaplus',
    'viz',
    'kodansha',
    'bilibili',
    'kakaopage',
    'kakao',
    'naver',
    'bomtoon',
    'ridibooks',
    'ridi',
    'toptoon',
    'inkr',
    'mangamo',
    'azuki',
    'kmanga',
    'asura',
    'flame',
    'reaper',
    'rizz',
    'luminous',
    'vortex',
    'bato',
    'batoto',
    'mangadex',
]);

const KNOWN_NOISE_MODIFIER_TOKENS = new Set([
    'full',
    'web',
    'release',
    'edition',
    'ed',
    'version',
    'ver',
    'translation',
    'translated',
    'fan',
    'preview',
    'and',
    'by',
    'x',
    'team',
    'group',
    'studio',
    'studios',
    'ages',
    'r',
    '18',
    '19',
    '15',
    'only',
    'edit',
    'edited',
    'clean',
    'fixed',
    'revised',
    'bw',
    'monochrome',
    'strip',
]);

function foldDiacritics(raw: string): string {
    return raw.normalize('NFKD').replaceAll(/\p{M}/gu, '').replaceAll('ı', 'i').replaceAll('İ', 'I').toLowerCase();
}

function extractCreatorInfo(meta?: MangaCreatorMeta): { tokens: Set<string>; names: string[] } {
    const tokens = new Set<string>();
    const names: string[] = [];

    for (const raw of [meta?.author, meta?.artist]) {
        if (!raw) {
            continue;
        }
        const trimmed = raw.trim();
        if (!trimmed) {
            continue;
        }
        const folded = foldDiacritics(trimmed);
        if (PLACEHOLDER_AUTHORS.has(folded)) {
            continue;
        }
        const cleaned = folded.replaceAll(NON_ALNUM_REGEX, ' ').replaceAll(WHITESPACE_REGEX, ' ').trim();
        if (cleaned.length >= 2 && !PLACEHOLDER_AUTHORS.has(cleaned)) {
            names.push(cleaned);
        }
        for (const token of cleaned.split(' ')) {
            if (token.length >= 2 && !PLACEHOLDER_AUTHORS.has(token)) {
                tokens.add(token);
            }
        }
    }

    return { tokens, names };
}

function isKnownNoiseOrAuthorTag(rawContent: string, creatorTokens: Set<string>, creatorNames: string[]): boolean {
    const trimmed = rawContent.trim();
    if (!trimmed || PROTECTED_BRACKET_REGEX.test(trimmed)) {
        return false;
    }

    const folded = foldDiacritics(trimmed);
    const withoutAuthorPrefix = folded.replace(AUTHOR_PREFIX_REGEX, '').trim();

    let remaining = withoutAuthorPrefix;
    let matchedCoreNoise = false;
    for (const phraseRegex of KNOWN_NOISE_PHRASE_REGEXES) {
        phraseRegex.lastIndex = 0;
        if (phraseRegex.test(remaining)) {
            matchedCoreNoise = true;
            phraseRegex.lastIndex = 0;
            remaining = remaining.replaceAll(phraseRegex, ' ');
        }
    }

    const tokens = remaining
        .trim()
        .split(TAG_TOKEN_SPLIT_REGEX)
        .map((token) => token.replaceAll(/^[.!?]+|[.!?]+$/g, ''))
        .filter(Boolean);

    if (!tokens.length) {
        return matchedCoreNoise;
    }

    const normalizedContent = withoutAuthorPrefix
        .replaceAll(NON_ALNUM_REGEX, ' ')
        .replaceAll(WHITESPACE_REGEX, ' ')
        .trim();
    if (
        normalizedContent.length >= 3 &&
        creatorNames.some((name) => name === normalizedContent || name.includes(normalizedContent))
    ) {
        return true;
    }

    let matchedAuthor = false;
    for (const token of tokens) {
        if (KNOWN_NOISE_CORE_TOKENS.has(token)) {
            matchedCoreNoise = true;
        } else if (creatorTokens.has(token)) {
            matchedAuthor = true;
        } else if (!KNOWN_NOISE_MODIFIER_TOKENS.has(token)) {
            return false;
        }
    }

    return matchedCoreNoise || matchedAuthor;
}

export function normalizeTitleForCompare(raw: string): string {
    return enhancedCleanup(foldDiacritics(raw.replaceAll(CONTRACTION_REGEX, '$1')));
}

export function cleanMangaTitle(raw: string, meta?: MangaCreatorMeta): string {
    const trimmed = raw.trim();
    if (!trimmed) {
        return '';
    }

    const { tokens: creatorTokens, names: creatorNames } = extractCreatorInfo(meta);
    const matches = [...trimmed.matchAll(BRACKET_BLOCK_REGEX)];
    if (!matches.length) {
        return trimmed;
    }

    let current = trimmed;
    for (let i = matches.length - 1; i >= 0; i -= 1) {
        const match = matches[i]!;
        const start = match.index;
        const inner = match[1] ?? '';
        if (start === undefined || !isKnownNoiseOrAuthorTag(inner, creatorTokens, creatorNames)) {
            continue;
        }
        const candidate = `${current.slice(0, start)} ${current.slice(start + match[0].length)}`;
        if (candidate.replaceAll(NON_ALNUM_REGEX, '').length >= 2) {
            current = candidate;
        }
    }

    return current.replaceAll(WHITESPACE_REGEX, ' ').trim() || trimmed;
}

export function stripFallbackTrailingBrackets(cleanedTitle: string): string | null {
    let current = cleanedTitle.trim();
    let changed = false;

    while (true) {
        const match = TRAILING_BRACKET_REGEX.exec(current);
        if (!match) {
            break;
        }
        const inner = (match[1] ?? '').trim();
        if (!inner || PROTECTED_BRACKET_REGEX.test(inner)) {
            break;
        }
        const wordCount = inner.split(WHITESPACE_REGEX).filter(Boolean).length;
        if (wordCount > 5 || inner.length > 45) {
            break;
        }

        const candidate = current.slice(0, match.index).trim();
        const normalizedCandidate = normalizeTitleForCompare(candidate);
        const tokenCount = normalizedCandidate.split(' ').filter(Boolean).length;
        if (normalizedCandidate.length < 4 && tokenCount < 2) {
            break;
        }

        current = candidate;
        changed = true;
    }

    return changed && current !== cleanedTitle.trim() ? current : null;
}

export function getPreferredSearchTitle(raw: string, meta?: MangaCreatorMeta): string {
    const cleaned = cleanMangaTitle(raw, meta);
    return stripFallbackTrailingBrackets(cleaned) ?? cleaned;
}

function hasCreatorConflict(sourceMeta?: MangaCreatorMeta, candidateMeta?: MangaCreatorMeta): boolean {
    const sourceCreators = extractCreatorInfo(sourceMeta);
    const candidateCreators = extractCreatorInfo(candidateMeta);
    if (!sourceCreators.tokens.size || !candidateCreators.tokens.size) {
        return false;
    }
    for (const token of sourceCreators.tokens) {
        if (candidateCreators.tokens.has(token)) {
            return false;
        }
    }
    return true;
}

export function areTitlesEquivalentForMigration(
    sourceTitle: string,
    candidateTitle: string,
    sourceMeta?: MangaCreatorMeta,
    candidateMeta?: MangaCreatorMeta,
): boolean {
    const sourceNoAuthorClean = cleanMangaTitle(sourceTitle);
    const candidateNoAuthorClean = cleanMangaTitle(candidateTitle);
    const normSourceNoiseOnly = normalizeTitleForCompare(sourceNoAuthorClean);
    const normCandidateNoiseOnly = normalizeTitleForCompare(candidateNoAuthorClean);
    if (!normSourceNoiseOnly || !normCandidateNoiseOnly) {
        return false;
    }
    if (normSourceNoiseOnly === normCandidateNoiseOnly) {
        return true;
    }

    const sourceClean = cleanMangaTitle(sourceTitle, sourceMeta);
    const candidateClean = cleanMangaTitle(candidateTitle, candidateMeta);
    const normalizedSource = normalizeTitleForCompare(sourceClean);
    const normalizedCandidate = normalizeTitleForCompare(candidateClean);
    if (normalizedSource && normalizedSource === normalizedCandidate) {
        return !hasCreatorConflict(sourceMeta, candidateMeta);
    }

    const sourceBase = stripFallbackTrailingBrackets(sourceClean) ?? sourceClean;
    const candidateBase = stripFallbackTrailingBrackets(candidateClean) ?? candidateClean;
    if (sourceBase === sourceClean && candidateBase === candidateClean) {
        return false;
    }

    if (normalizeTitleForCompare(sourceBase) !== normalizeTitleForCompare(candidateBase)) {
        return false;
    }

    return !hasCreatorConflict(sourceMeta, candidateMeta);
}
