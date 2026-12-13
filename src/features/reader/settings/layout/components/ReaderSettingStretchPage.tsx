/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import { useLingui } from '@lingui/react/macro';
import type { IReaderSettings } from '@/features/reader/Reader.types.ts';
import { READER_PAGE_SCALE_MODE_TO_SCALING_ALLOWED } from '@/features/reader/settings/ReaderSettings.constants.tsx';
import { ResetButton } from '@/base/components/buttons/ResetButton.tsx';

export const ReaderSettingStretchPage = ({
    pageScaleMode,
    shouldStretchPage,
    setShouldStretchPage,
    isDefaultable,
    onDefault,
}: Pick<IReaderSettings, 'pageScaleMode' | 'shouldStretchPage'> & {
    isDefaultable?: boolean;
    onDefault?: () => void;
    setShouldStretchPage: (mode: IReaderSettings['shouldStretchPage']) => void;
}) => {
    const { t } = useLingui();

    if (!READER_PAGE_SCALE_MODE_TO_SCALING_ALLOWED[pageScaleMode]) {
        return null;
    }

    return (
        <Stack sx={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
            <Button
                onClick={() => setShouldStretchPage(!shouldStretchPage)}
                variant={shouldStretchPage ? 'contained' : 'outlined'}
            >
                {t`Stretch small pages`}
            </Button>
            {isDefaultable && onDefault && <ResetButton onClick={onDefault} variant="outlined" />}
        </Stack>
    );
};
