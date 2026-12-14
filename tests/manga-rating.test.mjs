/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCompactVoteCount } from '@/features/manga/components/details/MangaRating.utils.ts';

test('formatCompactVoteCount formats nulls, hundreds, thousands, and millions', () => {
    assert.equal(formatCompactVoteCount(null), null);
    assert.equal(formatCompactVoteCount(undefined), null);
    assert.equal(formatCompactVoteCount(0), null);
    assert.equal(formatCompactVoteCount(842), '842');
    assert.equal(formatCompactVoteCount(1000), '1k');
    assert.equal(formatCompactVoteCount(10768), '10.8k');
    assert.equal(formatCompactVoteCount(1250000), '1.3M');
});
