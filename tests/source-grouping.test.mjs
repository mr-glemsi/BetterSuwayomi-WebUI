/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { getGroupCheckState, groupCloudflareSources, normalizeHostname } from '@/features/cloudflare/SourceGrouping.ts';

const makeSource = (overrides) => ({
    id: '1',
    name: 'MangaSite',
    displayName: 'MangaSite (EN)',
    lang: 'en',
    homeUrl: 'https://example.com',
    iconUrl: '/icon.png',
    extension: { pkgName: 'eu.kanade.tachiyomi.extension.all.mangasite' },
    ...overrides,
});

test('normalizeHostname strips www prefix and ignores invalid URLs', () => {
    assert.equal(normalizeHostname('https://WWW.Example.com/tr/latest'), 'example.com');
    assert.equal(normalizeHostname('https://tr.example.com/manga'), 'tr.example.com');
    assert.equal(normalizeHostname('not-a-url'), null);
    assert.equal(normalizeHostname(null), null);
});

test('collapses multi-language sources sharing extension and hostname into one card with preferred lang first', () => {
    const langs = ['de', 'fr', 'en', 'tr', 'es', 'pt', 'it', 'ru', 'id', 'pl'];
    const sources = langs.map((lang, idx) =>
        makeSource({
            id: String(idx + 1),
            lang,
            displayName: `MangaSite (${lang.toUpperCase()})`,
            homeUrl: idx % 2 === 0 ? 'https://example.com' : `https://www.example.com/${lang}`,
        }),
    );

    const groups = groupCloudflareSources(sources, 'tr-TR');
    assert.equal(groups.length, 1);
    const [group] = groups;
    assert.equal(group.primary.lang, 'tr');
    assert.equal(group.title, 'MangaSite');
    assert.equal(group.hostname, 'example.com');
    assert.equal(group.langs[0], 'TR');
    assert.equal(group.langs[1], 'DE');
    assert.equal(group.langs.length, 10);
    assert.equal(group.langChipLabel, 'TR, DE, +8');

    const enGroups = groupCloudflareSources(sources, 'ja');
    assert.equal(enGroups[0].primary.lang, 'en');
    assert.equal(enGroups[0].langChipLabel, 'EN, DE, +8');
});

test('keeps distinct subdomains and domains as separate cards and falls back cleanly for missing URLs', () => {
    const sources = [
        makeSource({ id: '1', lang: 'tr', displayName: 'SplitSite (TR)', homeUrl: 'https://tr.example.com' }),
        makeSource({ id: '2', lang: 'en', displayName: 'SplitSite (EN)', homeUrl: 'https://en.example.com' }),
        makeSource({ id: '3', lang: 'es', displayName: 'MirrorSite (ES)', homeUrl: 'https://other.example.org' }),
        makeSource({ id: '4', lang: 'en', displayName: 'NoUrlA (EN)', homeUrl: null }),
        makeSource({ id: '5', lang: 'tr', displayName: 'NoUrlB (TR)', homeUrl: '' }),
    ];

    const groups = groupCloudflareSources(sources, 'tr');
    assert.equal(groups.length, 5);
    assert.equal(groups[0].title, 'SplitSite (TR)');
    assert.equal(groups[0].langChipLabel, 'TR');
    assert.equal(groups[3].key, 'source:4');
});

test('getGroupCheckState prefers primary state and falls back to member cached state', () => {
    const primary = makeSource({ id: '10', lang: 'tr' });
    const member = makeSource({ id: '11', lang: 'en' });
    const group = { primary, sources: [primary, member] };

    assert.equal(
        getGroupCheckState(group, { 11: { checking: false, result: { status: 'OK' } } })?.result?.status,
        'OK',
    );
    assert.equal(
        getGroupCheckState(group, {
            10: { checking: false, result: { status: 'CLOUDFLARE_REQUIRED' } },
            11: { checking: false, result: { status: 'OK' } },
        })?.result?.status,
        'CLOUDFLARE_REQUIRED',
    );
});
