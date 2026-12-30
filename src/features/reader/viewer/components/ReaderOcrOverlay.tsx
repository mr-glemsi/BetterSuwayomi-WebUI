/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { OcrBubble, OcrLine } from '@/features/reader/services/ReaderOcrService.ts';

interface ReaderOcrOverlayProps {
    bubbles: OcrBubble[];
    ocrLang: string;
    visibleTextMode: boolean;
    cleanPageUrl?: string | null;
    enabled: boolean;
    loading: boolean;
    error: string | null;
}

const stopClickPropagation = (e: React.MouseEvent) => {
    e.stopPropagation();
};

const resolveHtmlLang = (ocrLang: string): string | undefined => {
    const normalized = ocrLang.trim().toLowerCase();
    if (!normalized || normalized === 'auto' || normalized === 'latin' || normalized === 'multi') {
        return undefined;
    }
    return normalized;
};

const getEffectiveLines = (bubble: OcrBubble): OcrLine[] => {
    if (bubble.lines && bubble.lines.length > 0) {
        return bubble.lines.filter((l) => l.text.trim().length > 0);
    }
    const trimmed = bubble.text.trim();
    if (!trimmed) {
        return [];
    }
    return [
        {
            x: bubble.x,
            y: bubble.y,
            width: bubble.width,
            height: bubble.height,
            text: trimmed,
        },
    ];
};

const computeTextBounds = (bubble: OcrBubble, lines: OcrLine[]) => {
    if (lines.length === 0) {
        return {
            x: bubble.x,
            y: bubble.y,
            width: bubble.width,
            height: bubble.height,
        };
    }
    const minX = Math.min(...lines.map((l) => l.x));
    const minY = Math.min(...lines.map((l) => l.y));
    const maxX = Math.max(...lines.map((l) => l.x + l.width));
    const maxY = Math.max(...lines.map((l) => l.y + l.height));
    return {
        x: minX,
        y: minY,
        width: Math.max(0.01, maxX - minX),
        height: Math.max(0.001, maxY - minY),
    };
};

const normalizeComparable = (value: string): string => value.replaceAll(/\s+/g, ' ').trim();

let sharedMeasureCtx: CanvasRenderingContext2D | null | undefined;
const measureTextWidth = (text: string, fontPx: number): number => {
    if (sharedMeasureCtx === undefined) {
        const canvas = document.createElement('canvas');
        sharedMeasureCtx = canvas.getContext('2d');
    }
    if (!sharedMeasureCtx) {
        return text.length * fontPx * 0.6;
    }
    sharedMeasureCtx.font = `700 ${fontPx}px "Segoe UI", "Trebuchet MS", Arial, sans-serif`;
    return sharedMeasureCtx.measureText(text).width;
};

interface BubbleTextBoxProps {
    bubble: OcrBubble;
    visibleTextMode: boolean;
    cleanBgReady: boolean;
    onTranslatedChange: (bubbleId: number, translated: boolean) => void;
    lang?: string;
}

/**
 * Dual-mode precision overlay per speech bubble:
 * 1. Transparent selectable mode (`!showSolid`):
 *    Renders each OCR line as an inline `<span>` inside ONE `<p>`, positioned at its exact pixel-locked
 *    `(x, y, width, height)` with canvas-calibrated `fontSize` + `letterSpacing` (zero CSS transform).
 *    - Highlighting a single word selects THAT exact word under the cursor (never a wrong word).
 *    - Dragging across lines selects one smooth space-separated sentence for DeepL / Google Translate.
 *    - Browser "Translate page" sees one `<p>` phrasing sentence and translates it fluently as a whole.
 * 2. Translated / visible mode (`showSolid`):
 *    Flips the `<span>`s to `position: static; display: inline` via CSS (never touching browser-mutated DOM nodes),
 *    preserves original tilt angle, alignment, font weight, and original line-height ceiling, and blends cleanly
 *    over the text-erased page image (LaMa / outline-safe background cleaner) when loaded.
 */
const BubbleTextBox = memo(
    ({ bubble, visibleTextMode, cleanBgReady, onTranslatedChange, lang }: BubbleTextBoxProps) => {
        const containerRef = useRef<HTMLDivElement | null>(null);
        const textRef = useRef<HTMLParagraphElement | null>(null);
        const [browserTranslated, setBrowserTranslated] = useState(false);
        const onTranslatedChangeRef = useRef(onTranslatedChange);
        onTranslatedChangeRef.current = onTranslatedChange;

        const lines = useMemo(() => getEffectiveLines(bubble), [bubble]);
        const textBounds = useMemo(() => computeTextBounds(bubble, lines), [bubble, lines]);
        const sentenceKey = useMemo(() => lines.map((l) => l.text.trim()).join(' '), [lines]);
        // Once the cleaned page background covers all bubbles on the page, every bubble must render visibly
        // so short/unchanged bubbles (e.g. "OK", "...") never vanish while other bubbles are translated.
        const showSolid = visibleTextMode || browserTranslated || cleanBgReady;
        const rotationDeg = bubble.angle && Math.abs(bubble.angle) >= 0.5 ? bubble.angle : 0;
        const solidTextAlign: 'left' | 'center' = bubble.textAlign === 'left' ? 'left' : 'center';
        const solidFontWeight = bubble.fontWeight ?? 700;
        const useTransparentCleanBg = showSolid && cleanBgReady;

        // Keep tilted blocks and clean-background blocks locked to textBounds so rotation around center
        // lands 1:1 on the original lettering without colliding into neighboring bubbles.
        const activeBounds =
            showSolid && !useTransparentCleanBg && rotationDeg === 0
                ? {
                      x: bubble.x,
                      y: bubble.y,
                      width: bubble.width,
                      height: bubble.height,
                  }
                : textBounds;

        const fitLayout = useCallback(() => {
            const container = containerRef.current;
            const p = textRef.current;
            if (!container || !p) {
                return;
            }
            // Use unrotated local layout dimensions (offsetWidth/offsetHeight) so CSS rotate() never inflates font size
            const boxW = container.offsetWidth;
            const boxH = container.offsetHeight;
            if (boxW <= 4 || boxH <= 4) {
                return;
            }

            if (!showSolid) {
                p.style.fontSize = '';
                p.style.lineHeight = '';
                const spans = p.querySelectorAll<HTMLSpanElement>('span[data-ocr-line="true"]');
                for (const span of spans) {
                    const lineW = span.offsetWidth;
                    const lineH = span.offsetHeight;
                    const text = (span.textContent ?? '').trim();
                    if (!text || lineW <= 2 || lineH <= 2) {
                        continue;
                    }
                    let fontPx = Math.max(8, Math.min(72, lineH * 0.84));
                    const measured = measureTextWidth(text, fontPx);
                    if (measured > lineW && measured > 1) {
                        fontPx = Math.max(7, fontPx * (lineW / measured));
                    }
                    const fittedW = measureTextWidth(text, fontPx);
                    const gapCount = Math.max(1, text.length - 1);
                    let letterSpacing = 0;
                    if (text.length > 1 && fittedW < lineW) {
                        letterSpacing = Math.min(fontPx * 0.35, (lineW - fittedW) / gapCount);
                    }
                    span.style.fontSize = `${Math.round(fontPx * 10) / 10}px`;
                    span.style.letterSpacing = `${Math.round(letterSpacing * 100) / 100}px`;
                }
                return;
            }

            // Clear inline per-line font/spacing overrides before measuring translated paragraph
            const spans = p.querySelectorAll<HTMLSpanElement>('span[data-ocr-line="true"]');
            for (const span of spans) {
                span.style.fontSize = '';
                span.style.letterSpacing = '';
            }

            // Cap translated font size at the original measured line height so small document/paper text
            // never inflates into oversized bubble text; shrink cleanly only when translated text is longer.
            const style = window.getComputedStyle(container);
            const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
            const availH = Math.max(12, boxH - padY);

            const overlayH = container.parentElement?.offsetHeight ?? 0;
            let origLinePx = 0;
            if (overlayH > 20) {
                if (bubble.lineHeightRatio && bubble.lineHeightRatio > 0) {
                    origLinePx = bubble.lineHeightRatio * overlayH;
                } else if (lines.length > 0) {
                    const sortedH = lines.map((l) => l.height).sort((a, b) => a - b);
                    origLinePx = sortedH[Math.floor(sortedH.length / 2)] * overlayH;
                }
            }
            const origCapPx = origLinePx > 0 ? Math.min(48, Math.max(9.5, origLinePx * 0.9)) : 48;

            p.style.lineHeight = '1.16';
            let low = 7.5;
            let high = Math.min(origCapPx, Math.max(11, availH * 0.88));
            if (high < low) {
                high = low;
            }
            let best = low;

            for (let iter = 0; iter < 11; iter += 1) {
                const mid = (low + high) / 2;
                p.style.fontSize = `${mid}px`;
                const fitsHeight = p.scrollHeight <= availH + 2;
                const fitsWidth = p.scrollWidth <= p.clientWidth + 2;
                if (fitsHeight && fitsWidth) {
                    best = mid;
                    low = mid;
                } else {
                    high = mid;
                }
            }
            p.style.fontSize = `${Math.floor(best * 10) / 10}px`;
        }, [showSolid, bubble.lineHeightRatio, lines]);

        const fitRef = useRef(fitLayout);
        fitRef.current = fitLayout;

        // Build uncontrolled inline spans once per bubble text so browser Translate never clashes with React
        useEffect(() => {
            const p = textRef.current;
            if (!p) {
                return undefined;
            }
            p.textContent = '';
            lines.forEach((line, idx) => {
                const span = document.createElement('span');
                span.dataset.ocrLine = 'true';
                span.dataset.ocrSelectable = 'true';
                const relLeft = ((line.x - textBounds.x) / textBounds.width) * 100;
                const relTop = ((line.y - textBounds.y) / textBounds.height) * 100;
                const relWidth = (line.width / textBounds.width) * 100;
                const relHeight = (line.height / textBounds.height) * 100;
                span.style.left = `${relLeft}%`;
                span.style.top = `${relTop}%`;
                span.style.width = `${relWidth}%`;
                span.style.height = `${relHeight}%`;
                span.textContent = idx < lines.length - 1 ? `${line.text.trim()} ` : line.text.trim();
                p.appendChild(span);
            });

            setBrowserTranslated(false);
            onTranslatedChangeRef.current(bubble.id, false);
            const originalComparable = normalizeComparable(sentenceKey);

            const observer = new MutationObserver(() => {
                const currentComparable = normalizeComparable(p.textContent ?? '');
                const translatedNow = currentComparable.length > 0 && currentComparable !== originalComparable;
                setBrowserTranslated(translatedNow);
                onTranslatedChangeRef.current(bubble.id, translatedNow);
                window.requestAnimationFrame(() => fitRef.current());
            });
            observer.observe(p, {
                characterData: true,
                childList: true,
                subtree: true,
            });
            window.requestAnimationFrame(() => fitRef.current());
            return () => {
                observer.disconnect();
                onTranslatedChangeRef.current(bubble.id, false);
            };
        }, [bubble.id, lines, textBounds, sentenceKey]);

        useLayoutEffect(() => {
            fitLayout();
            const el = containerRef.current;
            if (!el || typeof ResizeObserver === 'undefined') {
                return undefined;
            }
            const observer = new ResizeObserver(() => fitRef.current());
            observer.observe(el);
            return () => observer.disconnect();
        }, [fitLayout, showSolid, cleanBgReady]);

        let subtleHaloShadow: string | undefined;
        if (useTransparentCleanBg && bubble.hasComplexBg) {
            subtleHaloShadow = bubble.isDarkBg ? '0 0 3px rgba(0, 0, 0, 0.75)' : '0 0 3px rgba(255, 255, 255, 0.85)';
        }

        return (
            <Box
                ref={containerRef}
                data-ocr-selectable="true"
                lang={lang}
                translate="yes"
                onClick={stopClickPropagation}
                sx={{
                    position: 'absolute',
                    left: `${activeBounds.x * 100}%`,
                    top: `${activeBounds.y * 100}%`,
                    width: `${activeBounds.width * 100}%`,
                    height: `${activeBounds.height * 100}%`,
                    transform: rotationDeg ? `rotate(${rotationDeg}deg)` : undefined,
                    transformOrigin: rotationDeg ? 'center center' : undefined,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: showSolid && solidTextAlign === 'left' ? 'flex-start' : 'center',
                    textAlign: showSolid ? solidTextAlign : 'center',
                    boxSizing: 'border-box',
                    px: showSolid && !useTransparentCleanBg ? '3%' : 0,
                    py: showSolid && !useTransparentCleanBg ? '2%' : 0,
                    borderRadius: showSolid && !useTransparentCleanBg ? '12px' : 0,
                    backgroundColor: showSolid && !useTransparentCleanBg ? bubble.bgColorHex : 'transparent',
                    color: showSolid ? bubble.textColorHex : 'rgba(0, 0, 0, 0.004)',
                    boxShadow: showSolid && !useTransparentCleanBg ? `0 0 4px 2px ${bubble.bgColorHex}` : 'none',
                    textShadow: subtleHaloShadow,
                    overflow: showSolid ? 'visible' : 'visible',
                    pointerEvents: 'auto',
                    cursor: 'text',
                    userSelect: 'text',
                    WebkitUserSelect: 'text',
                    '& span[data-ocr-line="true"]': showSolid
                        ? {
                              position: 'static',
                              display: 'inline',
                              width: 'auto',
                              height: 'auto',
                              fontSize: 'inherit',
                              letterSpacing: 'normal',
                              whiteSpace: 'normal',
                          }
                        : {
                              position: 'absolute',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              whiteSpace: 'nowrap',
                              lineHeight: 1,
                              overflow: 'visible',
                              userSelect: 'text',
                              WebkitUserSelect: 'text',
                          },
                    '& ::selection': showSolid
                        ? {
                              backgroundColor: 'rgba(0, 120, 215, 0.35)',
                          }
                        : {
                              backgroundColor: 'rgba(0, 120, 215, 0.40)',
                              color: 'rgba(0, 0, 0, 0.004)',
                          },
                    '& ::-moz-selection': showSolid
                        ? {
                              backgroundColor: 'rgba(0, 120, 215, 0.35)',
                          }
                        : {
                              backgroundColor: 'rgba(0, 120, 215, 0.40)',
                              color: 'rgba(0, 0, 0, 0.004)',
                          },
                }}
            >
                <Typography
                    ref={textRef}
                    component="p"
                    data-ocr-selectable="true"
                    translate="yes"
                    sx={{
                        position: showSolid ? 'static' : 'relative',
                        m: 0,
                        width: '100%',
                        height: showSolid ? 'auto' : '100%',
                        fontWeight: showSolid ? solidFontWeight : 700,
                        fontFamily: '"Segoe UI", "Trebuchet MS", Arial, sans-serif',
                        color: 'inherit',
                        whiteSpace: 'normal',
                        overflowWrap: 'break-word',
                        wordBreak: 'normal',
                        userSelect: 'text',
                        WebkitUserSelect: 'text',
                    }}
                />
            </Box>
        );
    },
);

const BaseReaderOcrOverlay = ({
    bubbles,
    ocrLang,
    visibleTextMode,
    cleanPageUrl,
    enabled,
    loading,
    error,
}: ReaderOcrOverlayProps) => {
    const [translatedIds, setTranslatedIds] = useState<Set<number>>(() => new Set());
    const [loadedCleanUrl, setLoadedCleanUrl] = useState<string | null>(null);

    const handleTranslatedChange = useCallback((bubbleId: number, translated: boolean) => {
        setTranslatedIds((prev) => {
            const has = prev.has(bubbleId);
            if (has === translated) {
                return prev;
            }
            const next = new Set(prev);
            if (translated) {
                next.add(bubbleId);
            } else {
                next.delete(bubbleId);
            }
            return next;
        });
    }, []);

    if (!enabled) {
        return null;
    }

    const htmlLang = resolveHtmlLang(ocrLang);
    const shouldLoadCleanBg = Boolean(
        cleanPageUrl && bubbles.length > 0 && (visibleTextMode || translatedIds.size > 0),
    );
    const cleanBgReady = Boolean(shouldLoadCleanBg && cleanPageUrl && loadedCleanUrl === cleanPageUrl);

    return (
        <Box
            sx={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                zIndex: 5,
                lineHeight: 'normal',
                userSelect: 'none',
                WebkitUserSelect: 'none',
            }}
        >
            {shouldLoadCleanBg && cleanPageUrl && (
                <img
                    src={cleanPageUrl}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    onLoad={() => setLoadedCleanUrl(cleanPageUrl)}
                    onError={() => setLoadedCleanUrl(null)}
                    style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'fill',
                        pointerEvents: 'none',
                        userSelect: 'none',
                        opacity: cleanBgReady ? 1 : 0,
                    }}
                />
            )}

            {bubbles.map((bubble) => (
                <BubbleTextBox
                    key={bubble.id}
                    bubble={bubble}
                    visibleTextMode={visibleTextMode}
                    cleanBgReady={cleanBgReady}
                    onTranslatedChange={handleTranslatedChange}
                    lang={htmlLang}
                />
            ))}

            {error && !loading && (
                <Box
                    sx={{
                        position: 'absolute',
                        top: 8,
                        left: 8,
                        maxWidth: '85%',
                        px: 1.25,
                        py: 0.5,
                        borderRadius: 1,
                        bgcolor: 'rgba(180, 35, 24, 0.9)',
                        color: '#fff',
                        fontSize: 12,
                        pointerEvents: 'auto',
                    }}
                >
                    OCR: {error}
                </Box>
            )}
        </Box>
    );
};

export const ReaderOcrOverlay = memo(BaseReaderOcrOverlay);
