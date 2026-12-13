/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
// Node's built-in test runner does not resolve Vite aliases.
// oxlint-disable-next-line no-relative-import-paths/no-relative-import-paths
import {
    createExtensionBackup,
    parseExtensionBackup,
    planExtensionRestore,
} from '../src/features/backup/ExtensionBackup.ts';

const extension = (pkgName, indexUrl = 'https://example.org/index.json') => ({
    pkgName,
    isInstalled: true,
    extensionStore: { indexUrl },
});

test('round trip keeps unique favorites and offers only missing packages from the same store', () => {
    const original = ['test.same', 'test.moved', 'test.gone', 'test.obsolete', 'test.ready'].map((id) => extension(id));
    const backup = createExtensionBackup(original, ['test.ready', 'test.ready']);
    const catalog = [
        original[0],
        { ...extension('test.moved', 'https://other.example.org'), isInstalled: false },
        { ...original[3], isObsolete: true, isInstalled: false },
        { ...original[4], isInstalled: false },
    ];
    const plan = planExtensionRestore(parseExtensionBackup(JSON.stringify(backup)), catalog);
    assert.deepEqual(plan.available, [catalog[3]]);
    assert.deepEqual(plan.unavailable, ['test.moved', 'test.gone', 'test.obsolete']);
    assert.deepEqual(plan.favorites, ['test.ready']);
});

test('unknown stores and URLs with private query parameters are not exported as install sources', () => {
    const backup = createExtensionBackup(
        [extension('test.one', 'https://example.org/?q=1'), extension('test.two', null)],
        [],
    );
    assert.deepEqual(
        backup.installed.map((item) => item.store),
        [null, null],
    );
});

test('rejects corrupt or unrelated files before preview', () => {
    const backup = createExtensionBackup([], []);
    for (const value of [
        '{}',
        'bad',
        JSON.stringify({ ...backup, installed: [null] }),
        JSON.stringify({ ...backup, favorites: ['bad name'] }),
    ]) {
        assert.throws(() => parseExtensionBackup(value));
    }
});
