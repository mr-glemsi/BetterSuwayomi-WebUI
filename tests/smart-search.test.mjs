/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { rankTitles, suggestTitles } from '@/features/global-search/SmartSearch.ts';

test('keeps alternative titles while ranking exact, partial and fuzzy matches first', () => {
    const entries = ['Alternative', 'One Piece 2', 'One Pieec', 'One Piece', 'Another'].map((title) => ({ title }));
    assert.deepEqual(rankTitles(entries, 'one piece'), [entries[3], entries[1], entries[2], entries[0], entries[4]]);
    assert.equal(rankTitles(entries, ''), entries);
});

test('suggests a correction for typos without repeating exact matches', () => {
    const titles = ['Someone Stop Her!', 'One Piece'];
    assert.deepEqual(suggestTitles(titles, 'Someon Stop Her'), [titles[0]]);
    assert.deepEqual(suggestTitles(titles, 'someone stop her'), []);
    assert.deepEqual(suggestTitles(titles, 'on'), []);
    assert.deepEqual(suggestTitles([], 'one piece'), []);
});

test('matches Turkish letters and punctuation', () => {
    const entries = [{ title: 'Alternative' }, { title: 'Işık – Öykü' }];
    assert.equal(rankTitles(entries, 'ışık öykü')[0], entries[1]);
});

test('normalizes dotted I inside words and suggests a title only once', () => {
    const names = ['BİR IŞIK', 'Bir Isik!', 'Another'];
    assert.deepEqual(suggestTitles(names, 'bir isik'), []);
    assert.deepEqual(suggestTitles(names, 'bir isikk'), [names[0]]);
});
