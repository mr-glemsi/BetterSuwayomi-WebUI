/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { isNewerServerVersion } from '@/features/app-updates/VersionCompare.ts';

test('detects newer semver tags without flagging identical or older tags', () => {
    assert.equal(isNewerServerVersion('v1.0.1', 'v1.0.0'), true);
    assert.equal(isNewerServerVersion('v1.1.0', 'v1.0.9'), true);
    assert.equal(isNewerServerVersion('v2.0.0', 'v1.9.9'), true);
    assert.equal(isNewerServerVersion('v1.0.0', 'v1.0.0'), false);
    assert.equal(isNewerServerVersion('v1.0.0', 'v1.0.1'), false);
    assert.equal(isNewerServerVersion(null, 'v1.0.0'), false);
    assert.equal(isNewerServerVersion('v1.0.1', undefined), false);
});

test('falls back to inequality for non-semver tags', () => {
    assert.equal(isNewerServerVersion('r3618', 'r3617'), true);
    assert.equal(isNewerServerVersion('r3618', 'r3618'), false);
});
