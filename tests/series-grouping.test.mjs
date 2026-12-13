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
    canonicalSeriesKey,
    groupSeriesList,
    groupSeriesPages,
    isTitleMatch,
} from '@/features/browse/discover/SeriesGrouping.ts';

test('groupSeriesPages merges identical titles and edition tags while preferring library entry', () => {
    const sourceA = [
        { id: 1, title: 'Secret Class', sourceId: 'src-a', inLibrary: false, thumbnailUrl: '/thumb/1' },
        { id: 2, title: 'Solo Leveling', sourceId: 'src-a', inLibrary: false, thumbnailUrl: '/thumb/2' },
    ];
    const sourceB = [
        { id: 11, title: 'Secret Class (Official)', sourceId: 'src-b', inLibrary: true, thumbnailUrl: '/thumb/11' },
        { id: 12, title: 'Omniscient Reader', sourceId: 'src-b', inLibrary: false, thumbnailUrl: '/thumb/12' },
    ];
    const sourceC = [
        { id: 21, title: 'Secret Class (Uncensored)', sourceId: 'src-c', inLibrary: false, thumbnailUrl: '/thumb/21' },
    ];

    const groups = groupSeriesPages([sourceA, sourceB, sourceC], false);
    assert.equal(groups.length, 3);

    const secretGroup = groups.find((g) => g.key === canonicalSeriesKey('Secret Class'));
    assert.ok(secretGroup);
    assert.equal(secretGroup.entries.length, 3);
    assert.equal(secretGroup.primary.id, 11);
    assert.deepEqual(
        secretGroup.entries.map((entry) => entry.sourceId),
        ['src-b', 'src-a', 'src-c'],
    );
});

test('groupSeriesPages with hideLibrary hides the whole group even if library copy is in a later source', () => {
    const copy = { id: 5, title: 'Tower of God', sourceId: 'src-a', inLibrary: false };
    const owned = { id: 7, title: 'Tower-of God', sourceId: 'src-b', inLibrary: true };
    const other = { id: 9, title: 'Other Series', sourceId: 'src-a', inLibrary: false };

    const groups = groupSeriesPages([[copy, other], [owned]], true);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].primary.id, 9);
});

test('groupSeriesList groups flat global search results across extensions cleanly', () => {
    const items = [
        { id: 101, title: 'SSS-Class Suicide Hunter', sourceId: 's1', inLibrary: false },
        { id: 102, title: 'SSS Class Suicide Hunter', sourceId: 's2', inLibrary: false },
        { id: 103, title: 'Different Manga', sourceId: 's1', inLibrary: false },
    ];

    const groups = groupSeriesList(items);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].entries.length, 2);
    assert.equal(groups[1].entries.length, 1);
});

test('isTitleMatch accepts title variants and alt titles while rejecting unrelated short words', () => {
    assert.equal(isTitleMatch('Secret Class (Uncensored)', ['Secret Class']), true);
    assert.equal(isTitleMatch('Attack on Titan', ['Shingeki no Kyojin', 'Attack on Titan']), true);
    assert.equal(isTitleMatch('Rebirth of the Urban Immortal', ['Rebirth']), false);
    assert.equal(isTitleMatch('The Beginning After the End', ['The Beginning']), false);
});
