/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import HdIcon from '@mui/icons-material/Hd';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import type { AiActiveSharpnessLevel } from '@/features/reader/services/ReaderAiPreferences.ts';
import {
    getLastActiveAiSharpnessLevel,
    setAiSharpnessLevel,
    useAiSharpnessLevel,
} from '@/features/reader/services/ReaderAiPreferences.ts';

const handleLevelChange = (nextLevel: AiActiveSharpnessLevel) => {
    setAiSharpnessLevel(nextLevel);
};

export const ReaderNavBarDesktopSharpness = () => {
    const sharpnessLevel = useAiSharpnessLevel();
    const isActive = sharpnessLevel !== 'off';
    const selectedLevel: AiActiveSharpnessLevel = isActive ? sharpnessLevel : getLastActiveAiSharpnessLevel();

    const handleToggleClick = () => {
        if (isActive) {
            setAiSharpnessLevel('off');
            return;
        }
        setAiSharpnessLevel(getLastActiveAiSharpnessLevel());
    };

    return (
        <Stack sx={{ flexDirection: 'row', gap: 0.75, alignItems: 'center' }}>
            <CustomTooltip title="Halo-free AMD CAS sharpening for crisp line art even at 100% zoom. Works standalone or on top of AI Upscale.">
                <Button
                    sx={{ justifyContent: 'start', textTransform: 'unset', flexGrow: 1, minWidth: 0 }}
                    size="large"
                    onClick={handleToggleClick}
                    color={isActive ? 'secondary' : 'primary'}
                    variant="contained"
                    startIcon={<HdIcon />}
                >
                    Sharpness
                </Button>
            </CustomTooltip>

            <Select
                size="small"
                value={selectedLevel}
                onChange={(e) => handleLevelChange(e.target.value as AiActiveSharpnessLevel)}
                aria-label="CAS sharpness level"
                sx={{ width: 122, '& .MuiSelect-select': { fontSize: '0.78rem', py: 0.75 } }}
            >
                <MenuItem value="low">Low (Subtle)</MenuItem>
                <MenuItem value="medium">Medium (Crisp)</MenuItem>
                <MenuItem value="high">High (4K CAS)</MenuItem>
            </Select>
        </Stack>
    );
};
