/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Popover from '@mui/material/Popover';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import LockIcon from '@mui/icons-material/Lock';
import SaveIcon from '@mui/icons-material/Save';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type { TranslatedBubble } from '@/features/reader/services/ReaderTranslationService.ts';
import {
    patchCachedBubbleTranslation,
    TRANSLATION_FONT_STACKS,
    upsertGlossaryTerm,
    useTranslationEditMode,
    useTranslationFontChoice,
    useTranslationFontScale,
    useTranslationOriginalPeek,
} from '@/features/reader/services/ReaderTranslationService.ts';

interface ReaderTranslationOverlayProps {
    mangaId?: number;
    chapterId?: number;
    pageIndex?: number;
    bubbles: TranslatedBubble[];
    targetLang: string;
    loading: boolean;
    error: string | null;
    enabled: boolean;
}

/**
 * Estimates an optimal CSS font size (in px) so [text] fits cleanly inside a speech bubble
 * of pixel dimensions [boxW] x [boxH], respecting user [fontScalePercent] and [tone].
 */
const resolveDetectedFontFamily = (detectedStyle: string | undefined, userFallbackCss: string): string => {
    switch (detectedStyle?.toLowerCase()) {
        case 'bold_impact':
            return '"Impact", "Bahnschrift Condensed", "Arial Narrow", "Trebuchet MS", sans-serif';
        case 'serif':
            return 'Georgia, "Times New Roman", Cambria, serif';
        case 'handwritten':
            return '"Segoe Print", "Bradley Hand", "Comic Neue", "Trebuchet MS", cursive';
        case 'italic':
            return '"Trebuchet MS", "Segoe UI", Arial, sans-serif';
        default:
            return userFallbackCss;
    }
};

const computeBubbleFontPx = (
    text: string,
    boxW: number,
    boxH: number,
    tone: string,
    fontScalePercent: number,
): number => {
    const usableW = Math.max(24, boxW * 0.82);
    const usableH = Math.max(18, boxH * 0.78);
    const charCount = Math.max(1, text.trim().length);
    const areaPerChar = (usableW * usableH) / charCount;
    let px = Math.sqrt(areaPerChar / 0.76);

    if (tone === 'shout') {
        px *= 1.08;
    } else if (tone === 'whisper') {
        px *= 0.85;
    }
    px *= fontScalePercent / 100;

    const longestWord = text.split(/\s+/).reduce((maxLen, word) => Math.max(maxLen, word.length), 1);
    const maxPxForLongestWord = (usableW / Math.max(1, longestWord * 0.6)) * 1.02;
    px = Math.min(px, maxPxForLongestWord, usableH * 0.72);

    return Math.max(9.5, Math.min(84, Math.round(px * 10) / 10));
};

interface AutoFitBubbleTextProps {
    text: string;
    initialFontPx: number;
    boxWidth: number;
    boxHeight: number;
    fontFamily: string;
    fontWeight: number;
    fontStyle: 'normal' | 'italic';
    letterSpacing: string;
    color: string;
    textShadow: string;
    lang: string;
    dir: 'rtl' | 'auto';
}

/**
 * Measures real DOM text overflow inside the bubble box and automatically shrinks the font size
 * when a translated sentence is longer than the original (e.g. 6 words vs 3 words), keeping the
 * text strictly inside the original speech bubble without ever breaking the frame.
 */
const AutoFitBubbleText = memo(
    ({
        text,
        initialFontPx,
        boxWidth,
        boxHeight,
        fontFamily,
        fontWeight,
        fontStyle,
        letterSpacing,
        color,
        textShadow,
        lang,
        dir,
    }: AutoFitBubbleTextProps) => {
        const ref = useRef<HTMLDivElement | null>(null);
        const [fittedPx, setFittedPx] = useState(initialFontPx);

        useLayoutEffect(() => {
            const el = ref.current;
            if (!el) {
                setFittedPx(initialFontPx);
                return;
            }
            let cur = initialFontPx;
            el.style.fontSize = `${cur}px`;
            const minPx = 8.5;
            let guard = 0;
            while (
                guard < 16 &&
                cur > minPx &&
                (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
            ) {
                cur = Math.max(minPx, Math.round(cur * 0.91 * 10) / 10);
                el.style.fontSize = `${cur}px`;
                guard += 1;
            }
            setFittedPx(cur);
        }, [text, initialFontPx, boxWidth, boxHeight, fontFamily, fontWeight, fontStyle]);

        return (
            <Box
                ref={ref}
                lang={lang}
                dir={dir}
                sx={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    overflow: 'hidden',
                    color,
                    fontFamily,
                    fontSize: `${fittedPx}px`,
                    fontWeight,
                    fontStyle,
                    lineHeight: 1.1,
                    letterSpacing,
                    wordBreak: 'normal',
                    overflowWrap: 'break-word',
                    textWrap: 'balance',
                    textShadow,
                    userSelect: 'none',
                }}
            >
                {text}
            </Box>
        );
    },
);

const BaseReaderTranslationOverlay = ({
    mangaId,
    chapterId,
    pageIndex,
    bubbles,
    targetLang,
    loading,
    error,
    enabled,
}: ReaderTranslationOverlayProps) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [dims, setDims] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
    const fontChoice = useTranslationFontChoice();
    const fontScale = useTranslationFontScale();
    const peekingOriginal = useTranslationOriginalPeek(enabled);
    const editMode = useTranslationEditMode();

    const [altHeld, setAltHeld] = useState(false);
    const [editingBubble, setEditingBubble] = useState<TranslatedBubble | null>(null);
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
    const [draftTranslation, setDraftTranslation] = useState('');
    const [glossarySource, setGlossarySource] = useState('');
    const [glossaryTarget, setGlossaryTarget] = useState('');
    const [glossaryType, setGlossaryType] = useState('TERM');
    const [savingEdit, setSavingEdit] = useState(false);

    useEffect(() => {
        if (!enabled) {
            setAltHeld(false);
            return undefined;
        }
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Alt') {
                setAltHeld(true);
            }
        };
        const onKeyUp = (e: KeyboardEvent) => {
            if (e.key === 'Alt') {
                setAltHeld(false);
            }
        };
        const onBlur = () => setAltHeld(false);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', onBlur);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('blur', onBlur);
        };
    }, [enabled]);

    useEffect(() => {
        const el = containerRef.current;
        if (!el || typeof ResizeObserver === 'undefined') {
            return undefined;
        }
        const update = () => {
            const rect = el.getBoundingClientRect();
            setDims((prev) =>
                Math.abs(prev.width - rect.width) > 1 || Math.abs(prev.height - rect.height) > 1
                    ? { width: rect.width, height: rect.height }
                    : prev,
            );
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    if (!enabled) {
        return null;
    }

    const fontMeta = TRANSLATION_FONT_STACKS[fontChoice] ?? TRANSLATION_FONT_STACKS['comic-scanlation'];
    const fontStack = fontMeta.css;
    const useUppercase = Boolean(fontMeta.uppercase);
    const isRtlTarget = targetLang === 'ar';
    const interactiveBubbles = editMode || altHeld;

    const openBubbleEditor = (bubble: TranslatedBubble, target: HTMLElement) => {
        setEditingBubble(bubble);
        setAnchorEl(target);
        setDraftTranslation(bubble.translatedText);
        setGlossarySource(bubble.originalText);
        setGlossaryTarget(bubble.translatedText);
        setGlossaryType('TERM');
    };

    const closeBubbleEditor = () => {
        setEditingBubble(null);
        setAnchorEl(null);
    };

    const handleSaveBubbleEdit = async () => {
        if (!editingBubble || chapterId === undefined || pageIndex === undefined) {
            return;
        }
        setSavingEdit(true);
        try {
            await patchCachedBubbleTranslation(
                chapterId,
                pageIndex,
                editingBubble.id,
                targetLang,
                draftTranslation.trim(),
            );
            Notifications.success('Bubble translation updated');
            closeBubbleEditor();
        } catch (e) {
            Notifications.error('Failed to update bubble', getErrorMessage(e));
        } finally {
            setSavingEdit(false);
        }
    };

    const handleLockToGlossary = async () => {
        if (!mangaId || !glossarySource.trim() || !glossaryTarget.trim()) {
            return;
        }
        setSavingEdit(true);
        try {
            await upsertGlossaryTerm(mangaId, {
                targetLang,
                sourceTerm: glossarySource.trim(),
                translatedTerm: glossaryTarget.trim(),
                termType: glossaryType,
                isLocked: true,
            });
            Notifications.success(`Locked "${glossarySource.trim()}" → "${glossaryTarget.trim()}" in Series Glossary`);
        } catch (e) {
            Notifications.error('Failed to lock term in glossary', getErrorMessage(e));
        } finally {
            setSavingEdit(false);
        }
    };

    return (
        <Box
            ref={containerRef}
            sx={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                overflow: 'hidden',
                zIndex: 2,
                opacity: peekingOriginal ? 0 : 1,
                transition: 'opacity 110ms ease-out',
            }}
        >
            {bubbles.map((bubble) => {
                const boxW = dims.width > 0 ? bubble.width * dims.width : 120;
                const boxH = dims.height > 0 ? bubble.height * dims.height : 60;
                const fontSizePx = computeBubbleFontPx(bubble.translatedText, boxW, boxH, bubble.tone, fontScale);
                const isShout = bubble.tone === 'shout' || bubble.fontStyle === 'bold_impact';
                const isWhisper = bubble.tone === 'whisper';
                const isItalic = isWhisper || bubble.fontStyle === 'italic';
                const outlineColor = bubble.isDarkBg ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.92)';
                const isBlankMask = bubble.translatedText.trim().length === 0;
                const shouldUppercase =
                    useUppercase || Boolean(bubble.isUppercase) || bubble.fontStyle === 'bold_impact';
                const resolvedFont = resolveDetectedFontFamily(bubble.fontStyle, fontStack);
                const hasPixelMask = Boolean(bubble.maskDataUrl);
                const hasEraseRects = !hasPixelMask && Array.isArray(bubble.eraseRects) && bubble.eraseRects.length > 0;
                const hasCustomErase = hasPixelMask || hasEraseRects;

                let renderedText = bubble.translatedText;
                if (shouldUppercase) {
                    renderedText =
                        targetLang === 'tr'
                            ? bubble.translatedText.toLocaleUpperCase('tr-TR')
                            : bubble.translatedText.toUpperCase();
                }

                let bubbleFontWeight = 700;
                if (isShout) {
                    bubbleFontWeight = 800;
                } else if (isWhisper) {
                    bubbleFontWeight = 500;
                }

                return (
                    <Box key={bubble.id} sx={{ display: 'contents' }}>
                        {hasPixelMask && (
                            <Box
                                component="img"
                                src={bubble.maskDataUrl!}
                                alt=""
                                draggable={false}
                                sx={{
                                    position: 'absolute',
                                    left: `${bubble.x * 100}%`,
                                    top: `${bubble.y * 100}%`,
                                    width: `${bubble.width * 100}%`,
                                    height: `${bubble.height * 100}%`,
                                    objectFit: 'fill',
                                    pointerEvents: 'none',
                                    userSelect: 'none',
                                }}
                            />
                        )}
                        {hasEraseRects &&
                            bubble.eraseRects!.map((rect) => (
                                <Box
                                    key={`${bubble.id}-erase-${rect.x}-${rect.y}-${rect.width}-${rect.height}`}
                                    sx={{
                                        position: 'absolute',
                                        left: `${rect.x * 100}%`,
                                        top: `${rect.y * 100}%`,
                                        width: `${rect.width * 100}%`,
                                        height: `${rect.height * 100}%`,
                                        borderRadius: '6px',
                                        backgroundColor: bubble.bgColorHex,
                                        boxShadow: `0 0 2px 1px ${bubble.bgColorHex}`,
                                        pointerEvents: 'none',
                                    }}
                                />
                            ))}
                        <Box
                            onClick={
                                editMode && !isBlankMask
                                    ? (e) => {
                                          e.stopPropagation();
                                          openBubbleEditor(bubble, e.currentTarget);
                                      }
                                    : undefined
                            }
                            onDoubleClick={
                                interactiveBubbles && !isBlankMask
                                    ? (e) => {
                                          e.stopPropagation();
                                          openBubbleEditor(bubble, e.currentTarget);
                                      }
                                    : undefined
                            }
                            sx={{
                                position: 'absolute',
                                left: `${bubble.x * 100}%`,
                                top: `${bubble.y * 100}%`,
                                width: `${bubble.width * 100}%`,
                                height: `${bubble.height * 100}%`,
                                padding: '2% 4%',
                                boxSizing: 'border-box',
                                borderRadius: hasCustomErase ? '0px' : '10px',
                                backgroundColor: hasCustomErase ? 'transparent' : bubble.bgColorHex,
                                boxShadow: hasCustomErase ? 'none' : `0 0 2px 2px ${bubble.bgColorHex}`,
                                pointerEvents: interactiveBubbles && !isBlankMask ? 'auto' : 'none',
                                cursor: interactiveBubbles && !isBlankMask ? 'pointer' : 'default',
                                outline: editMode && !isBlankMask ? '1.5px dashed rgba(25, 118, 210, 0.7)' : undefined,
                            }}
                        >
                            {!isBlankMask && (
                                <AutoFitBubbleText
                                    text={renderedText}
                                    initialFontPx={fontSizePx}
                                    boxWidth={boxW}
                                    boxHeight={boxH}
                                    fontFamily={resolvedFont}
                                    fontWeight={bubbleFontWeight}
                                    fontStyle={isItalic ? 'italic' : 'normal'}
                                    letterSpacing={bubble.fontStyle === 'bold_impact' ? '0.03em' : '-0.01em'}
                                    color={bubble.textColorHex}
                                    textShadow={
                                        bubble.bgVariance > 28
                                            ? `-1px -1px 0 ${outlineColor}, 1px -1px 0 ${outlineColor}, -1px 1px 0 ${outlineColor}, 1px 1px 0 ${outlineColor}`
                                            : 'none'
                                    }
                                    lang={targetLang}
                                    dir={isRtlTarget ? 'rtl' : 'auto'}
                                />
                            )}
                        </Box>
                    </Box>
                );
            })}

            {loading && (
                <Box
                    sx={{
                        position: 'absolute',
                        top: 10,
                        right: 10,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.75,
                        px: 1.25,
                        py: 0.5,
                        borderRadius: 999,
                        backgroundColor: 'rgba(15, 23, 42, 0.78)',
                        color: '#fff',
                        backdropFilter: 'blur(4px)',
                    }}
                >
                    <CircularProgress size={13} color="inherit" />
                    <Typography variant="caption" sx={{ fontSize: '0.72rem', fontWeight: 600 }}>
                        Translating…
                    </Typography>
                </Box>
            )}

            {!loading && error && (
                <Box
                    sx={{
                        position: 'absolute',
                        top: 10,
                        right: 10,
                        maxWidth: '75%',
                        px: 1.25,
                        py: 0.5,
                        borderRadius: 1.5,
                        backgroundColor: 'rgba(185, 28, 28, 0.88)',
                        color: '#fff',
                    }}
                >
                    <Typography variant="caption" sx={{ fontSize: '0.7rem', display: 'block' }}>
                        Live Translation: {error}
                    </Typography>
                </Box>
            )}

            <Popover
                open={Boolean(editingBubble && anchorEl)}
                anchorEl={anchorEl}
                onClose={closeBubbleEditor}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                slotProps={{ paper: { sx: { p: 1.75, width: 320 } } }}
            >
                {editingBubble && (
                    <Stack sx={{ gap: 1.25 }} onClick={(e) => e.stopPropagation()}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                            Edit Bubble #{editingBubble.id}
                        </Typography>
                        {editingBubble.originalText && (
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ p: 0.75, borderRadius: 1, bgcolor: 'action.hover', display: 'block' }}
                            >
                                Original: {editingBubble.originalText}
                            </Typography>
                        )}
                        <TextField
                            size="small"
                            label="Translation"
                            multiline
                            minRows={2}
                            value={draftTranslation}
                            onChange={(e) => setDraftTranslation(e.target.value)}
                            fullWidth
                        />
                        <Button
                            size="small"
                            variant="contained"
                            startIcon={<SaveIcon />}
                            disabled={savingEdit}
                            onClick={() => {
                                void handleSaveBubbleEdit();
                            }}
                        >
                            Save Bubble Text
                        </Button>

                        {mangaId && (
                            <>
                                <Divider />
                                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                                    Lock Term to Series Glossary
                                </Typography>
                                <Stack sx={{ flexDirection: 'row', gap: 0.75 }}>
                                    <TextField
                                        size="small"
                                        label="Source"
                                        value={glossarySource}
                                        onChange={(e) => setGlossarySource(e.target.value)}
                                        fullWidth
                                    />
                                    <TextField
                                        size="small"
                                        label="Target"
                                        value={glossaryTarget}
                                        onChange={(e) => setGlossaryTarget(e.target.value)}
                                        fullWidth
                                    />
                                </Stack>
                                <Stack sx={{ flexDirection: 'row', gap: 0.75 }}>
                                    <Select
                                        size="small"
                                        value={glossaryType}
                                        onChange={(e) => setGlossaryType(e.target.value)}
                                        sx={{ minWidth: 115 }}
                                    >
                                        <MenuItem value="CHARACTER">CHARACTER</MenuItem>
                                        <MenuItem value="SKILL">SKILL</MenuItem>
                                        <MenuItem value="LOCATION">LOCATION</MenuItem>
                                        <MenuItem value="HONORIFIC">HONORIFIC</MenuItem>
                                        <MenuItem value="TERM">TERM</MenuItem>
                                    </Select>
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        startIcon={<LockIcon />}
                                        disabled={savingEdit}
                                        onClick={() => {
                                            void handleLockToGlossary();
                                        }}
                                        fullWidth
                                    >
                                        Lock Rule
                                    </Button>
                                </Stack>
                            </>
                        )}
                    </Stack>
                )}
            </Popover>
        </Box>
    );
};

export const ReaderTranslationOverlay = memo(BaseReaderTranslationOverlay);
