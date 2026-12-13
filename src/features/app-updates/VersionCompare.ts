/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

const SEMVER_REGEX = /^v?(\d+)\.(\d+)\.(\d+)$/i;

export const isNewerServerVersion = (latestTag?: string | null, currentVersion?: string | null): boolean => {
    const latest = latestTag?.trim();
    const current = currentVersion?.trim();
    if (!latest || !current || latest === current) {
        return false;
    }

    const latestMatch = SEMVER_REGEX.exec(latest);
    const currentMatch = SEMVER_REGEX.exec(current);
    if (latestMatch && currentMatch) {
        for (let i = 1; i <= 3; i += 1) {
            const latestPart = Number(latestMatch[i]);
            const currentPart = Number(currentMatch[i]);
            if (latestPart !== currentPart) {
                return latestPart > currentPart;
            }
        }
        return false;
    }

    return latest !== current;
};
