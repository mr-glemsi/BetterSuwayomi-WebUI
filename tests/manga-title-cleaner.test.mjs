/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
    areTitlesEquivalentForMigration,
    cleanMangaTitle,
    getPreferredSearchTitle,
    stripFallbackTrailingBrackets,
} from '@/base/utils/MangaTitleCleaner.ts';

test('cleanMangaTitle strips edition, compound, platform, and creator brackets while protecting work tags', () => {
    assert.equal(cleanMangaTitle('Solo Leveling (Official) [TR]'), 'Solo Leveling');
    assert.equal(cleanMangaTitle('Secret Class (Official Colored) (R-18) [Tapas]'), 'Secret Class');
    assert.equal(
        cleanMangaTitle('But You’re the Same Age as My Daughter?! (Kkan)', { author: 'Kkan', artist: 'MOAI' }),
        'But You’re the Same Age as My Daughter?!',
    );
    assert.equal(
        cleanMangaTitle('Chainsaw Man (Tatsuki Fujimoto)', { author: 'Fujimoto, Tatsuki' }),
        'Chainsaw Man',
    );
    assert.equal(
        cleanMangaTitle('Some Manhwa (Official - Kkan / MOAI)', { author: 'Kkan', artist: 'MOAI' }),
        'Some Manhwa',
    );
    // Protected tags & bracket-only titles remain intact
    assert.equal(cleanMangaTitle('Kaguya-sama (Doujinshi)'), 'Kaguya-sama (Doujinshi)');
    assert.equal(cleanMangaTitle('Re:Zero (Light Novel)'), 'Re:Zero (Light Novel)');
    assert.equal(cleanMangaTitle('Some Series (Part 2)'), 'Some Series (Part 2)');
    assert.equal(cleanMangaTitle('[Oshi no Ko]'), '[Oshi no Ko]');
});

test('stripFallbackTrailingBrackets strips unknown trailing author tags safely', () => {
    assert.equal(stripFallbackTrailingBrackets('Chainsaw Man (Tatsuki Fujimoto)'), 'Chainsaw Man');
    assert.equal(stripFallbackTrailingBrackets('Her Rejuvenation (Some Author)'), 'Her Rejuvenation');
    assert.equal(stripFallbackTrailingBrackets('Kaguya-sama (Doujinshi)'), null);
    assert.equal(stripFallbackTrailingBrackets('Re:Zero (Arc 3)'), null);
    assert.equal(stripFallbackTrailingBrackets('[Oshi no Ko]'), null);
    assert.equal(stripFallbackTrailingBrackets('Plain Title'), null);
});

test('getPreferredSearchTitle produces clean search queries for migration and trackers', () => {
    assert.equal(getPreferredSearchTitle('Solo Leveling (Official Colored)'), 'Solo Leveling');
    assert.equal(getPreferredSearchTitle('Her Rejuvenation (UnknownAuthor)'), 'Her Rejuvenation');
    assert.equal(getPreferredSearchTitle('[Oshi no Ko]'), '[Oshi no Ko]');
});

test('areTitlesEquivalentForMigration matches edition/author-suffixed titles and blocks protected or conflicting matches', () => {
    assert.equal(areTitlesEquivalentForMigration('Solo Leveling (Official)', 'Solo Leveling'), true);
    assert.equal(areTitlesEquivalentForMigration('Solo Leveling', 'Solo Leveling (Official Colored)'), true);
    assert.equal(
        areTitlesEquivalentForMigration(
            'But You’re the Same Age as My Daughter?! (Kkan)',
            "But You're the Same Age as My Daughter?!",
            { author: 'Kkan' },
            { author: null },
        ),
        true,
    );
    assert.equal(
        areTitlesEquivalentForMigration('Her Rejuvenation (UnknownAuthor)', 'Her Rejuvenation'),
        true,
    );
    assert.equal(
        areTitlesEquivalentForMigration(
            'Shared Title (AuthorA)',
            'Shared Title',
            { author: 'AuthorA' },
            { author: 'Completely Different' },
        ),
        false,
    );
    assert.equal(areTitlesEquivalentForMigration('Kaguya-sama (Doujinshi)', 'Kaguya-sama'), false);
    assert.equal(areTitlesEquivalentForMigration('Re:Zero (Arc 2)', 'Re:Zero (Arc 3)'), false);
});
