/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { AiActiveSharpnessLevel, AiSharpnessLevel } from '@/features/reader/services/ReaderAiPreferences.ts';

const MAX_CAS_CACHE = 40;

const casCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string | null>>();

const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
    vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
    gl_Position = vec4(aPos, 0.0, 1.0);
}`;

// Asymmetric Luminance Adaptive Sharpening (Manga/Manhwa 4K Crispness):
// - Operates on luminance only (zero chroma fringing)
// - Combines 3x3 fine edge sharpening + 5x5 local clarity pop
// - Noise-gated so smooth walls/skin WebP compression blocks stay clean
// - Asymmetric tanh soft-clip: tightens dark ink lines crisply while strictly limiting bright overshoot (no white halos)
const FRAG_SRC = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform float uStrength;
uniform float uClarity;
uniform float uNoiseFloor;
uniform float uMaxBright;
uniform float uMaxDark;
in vec2 vUv;
out vec4 outColor;

float luma(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
}

float sLum(vec2 off) {
    return luma(texture(uTex, vUv + off * uTexelSize).rgb);
}

void main() {
    vec4 center = texture(uTex, vUv);
    float e = luma(center.rgb);
    float b = sLum(vec2(0.0, -1.0));
    float d = sLum(vec2(-1.0, 0.0));
    float f = sLum(vec2(1.0, 0.0));
    float h = sLum(vec2(0.0, 1.0));
    float a = sLum(vec2(-1.0, -1.0));
    float c = sLum(vec2(1.0, -1.0));
    float g = sLum(vec2(-1.0, 1.0));
    float i = sLum(vec2(1.0, 1.0));

    float blur3 = (4.0 * e + 2.0 * (b + d + f + h) + (a + c + g + i)) / 16.0;
    float detail3 = e - blur3;

    float wide = (
        sLum(vec2(0.0, -2.0)) + sLum(vec2(0.0, 2.0)) +
        sLum(vec2(-2.0, 0.0)) + sLum(vec2(2.0, 0.0)) +
        sLum(vec2(-2.0, -2.0)) + sLum(vec2(2.0, -2.0)) +
        sLum(vec2(-2.0, 2.0)) + sLum(vec2(2.0, 2.0))
    ) / 8.0;
    float blur5 = 0.5 * blur3 + 0.5 * wide;
    float detail5 = e - blur5;

    float mn = min(e, min(min(b, d), min(f, h)));
    float mx = max(e, max(max(b, d), max(f, h)));
    float gate = smoothstep(uNoiseFloor, uNoiseFloor * 2.6 + 0.001, mx - mn);

    float rawDelta = (detail3 * uStrength + detail5 * uClarity) * gate;
    float delta;
    if (rawDelta >= 0.0) {
        float inkProtect = smoothstep(0.05, 0.28, mn);
        float effMaxB = uMaxBright * (0.35 + 0.65 * inkProtect);
        delta = effMaxB * tanh((rawDelta * 0.55) / max(effMaxB, 0.0001));
    } else {
        delta = -uMaxDark * tanh((-rawDelta) / max(uMaxDark, 0.0001));
    }

    vec3 rgb = clamp(center.rgb + vec3(delta), 0.0, 1.0);
    outColor = vec4(rgb, center.a);
}`;

interface WebGlCasEngine {
    canvas: HTMLCanvasElement;
    gl: WebGL2RenderingContext;
    program: WebGLProgram;
    uTexelSize: WebGLUniformLocation;
    uStrength: WebGLUniformLocation;
    uClarity: WebGLUniformLocation;
    uNoiseFloor: WebGLUniformLocation;
    uMaxBright: WebGLUniformLocation;
    uMaxDark: WebGLUniformLocation;
    texture: WebGLTexture;
    maxTexSize: number;
}

interface SharpnessParams {
    strength: number;
    clarity: number;
    noiseFloor: number;
    maxBright: number;
    maxDark: number;
}

let cachedEngine: WebGlCasEngine | null | undefined;

const getWebGlEngine = (): WebGlCasEngine | null => {
    if (cachedEngine !== undefined) {
        return cachedEngine;
    }
    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            preserveDrawingBuffer: true,
            powerPreference: 'high-performance',
        });
        if (!gl) {
            cachedEngine = null;
            return null;
        }

        const compile = (type: number, source: string): WebGLShader => {
            const shader = gl.createShader(type);
            if (!shader) {
                throw new Error('Failed to create shader');
            }
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                const log = gl.getShaderInfoLog(shader) ?? 'unknown';
                gl.deleteShader(shader);
                throw new Error(`Shader compile failed: ${log}`);
            }
            return shader;
        };

        const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
        const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
        const program = gl.createProgram();
        if (!program) {
            cachedEngine = null;
            return null;
        }
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            cachedEngine = null;
            return null;
        }

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(program, 'aPos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        const texture = gl.createTexture();
        if (!texture) {
            cachedEngine = null;
            return null;
        }
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

        const uTexelSize = gl.getUniformLocation(program, 'uTexelSize');
        const uStrength = gl.getUniformLocation(program, 'uStrength');
        const uClarity = gl.getUniformLocation(program, 'uClarity');
        const uNoiseFloor = gl.getUniformLocation(program, 'uNoiseFloor');
        const uMaxBright = gl.getUniformLocation(program, 'uMaxBright');
        const uMaxDark = gl.getUniformLocation(program, 'uMaxDark');
        if (!uTexelSize || !uStrength || !uClarity || !uNoiseFloor || !uMaxBright || !uMaxDark) {
            cachedEngine = null;
            return null;
        }

        const maxTexSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192);
        cachedEngine = {
            canvas,
            gl,
            program,
            uTexelSize,
            uStrength,
            uClarity,
            uNoiseFloor,
            uMaxBright,
            uMaxDark,
            texture,
            maxTexSize,
        };
        return cachedEngine;
    } catch {
        cachedEngine = null;
        return null;
    }
};

const noop = () => {};

const getSharpnessParams = (level: AiActiveSharpnessLevel): SharpnessParams => {
    switch (level) {
        case 'low':
            return { strength: 0.9, clarity: 0.14, noiseFloor: 10 / 255, maxBright: 0.045, maxDark: 0.1 };
        case 'high':
            return { strength: 2.45, clarity: 0.42, noiseFloor: 8 / 255, maxBright: 0.105, maxDark: 0.24 };
        case 'medium':
        default:
            return { strength: 1.65, clarity: 0.28, noiseFloor: 9 / 255, maxBright: 0.075, maxDark: 0.17 };
    }
};

interface LoadedSourceImage {
    img: HTMLImageElement;
    cleanup: () => void;
}

const loadImageForSharpness = async (src: string): Promise<LoadedSourceImage> => {
    const isDirectLocal = src.startsWith('blob:') || src.startsWith('data:');
    let resolvedUrl = src;
    let releaseRequest = noop;

    if (!isDirectLocal) {
        const imageRequest = await requestManager.requestImage(src);
        try {
            resolvedUrl = await imageRequest.response;
            releaseRequest = imageRequest.cleanup;
        } catch (err) {
            imageRequest.cleanup();
            throw err;
        }
    }

    const img = new Image();
    if (!resolvedUrl.startsWith('blob:') && !resolvedUrl.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
    }

    try {
        await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Image load failed'));
            img.src = resolvedUrl;
            if (img.complete && img.naturalWidth > 0) {
                resolve();
            }
        });
    } catch (err) {
        releaseRequest();
        throw err;
    }

    return {
        img,
        cleanup: () => {
            releaseRequest();
            img.src = '';
        },
    };
};

const canvasToBlobUrl = (canvas: HTMLCanvasElement): Promise<string | null> =>
    new Promise((resolve) => {
        canvas.toBlob(
            (blob) => {
                if (!blob) {
                    resolve(null);
                    return;
                }
                resolve(URL.createObjectURL(blob));
            },
            'image/jpeg',
            0.93,
        );
    });

const renderWebGlTile = (
    engine: WebGlCasEngine,
    source: TexImageSource,
    w: number,
    h: number,
    params: SharpnessParams,
) => {
    const { canvas, gl, program, uTexelSize, uStrength, uClarity, uNoiseFloor, uMaxBright, uMaxDark, texture } = engine;
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform2f(uTexelSize, 1.0 / w, 1.0 / h);
    gl.uniform1f(uStrength, params.strength);
    gl.uniform1f(uClarity, params.clarity);
    gl.uniform1f(uNoiseFloor, params.noiseFloor);
    gl.uniform1f(uMaxBright, params.maxBright);
    gl.uniform1f(uMaxDark, params.maxDark);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.flush();
};

const applyCasToImage = async (src: string, level: AiActiveSharpnessLevel): Promise<string | null> => {
    const engine = getWebGlEngine();
    if (!engine) {
        return null;
    }
    const loaded = await loadImageForSharpness(src);
    try {
        const { img } = loaded;
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (w < 8 || h < 8) {
            return null;
        }
        const params = getSharpnessParams(level);

        if (w <= engine.maxTexSize && h <= engine.maxTexSize) {
            renderWebGlTile(engine, img, w, h, params);
            return await canvasToBlobUrl(engine.canvas);
        }

        // Mega-tall webtoon strip: slice vertically into GPU-safe tiles with 2px overlap (zero seams)
        const outCanvas = document.createElement('canvas');
        outCanvas.width = w;
        outCanvas.height = h;
        const tileCanvas = document.createElement('canvas');
        tileCanvas.width = Math.min(w, engine.maxTexSize);
        try {
            const outCtx = outCanvas.getContext('2d');
            if (!outCtx) {
                return null;
            }
            const tileCtx = tileCanvas.getContext('2d');
            if (!tileCtx) {
                return null;
            }

            const stepH = Math.max(512, engine.maxTexSize - 8);
            for (let y = 0; y < h; y += stepH) {
                const srcY = Math.max(0, y - 2);
                const endY = Math.min(h, y + stepH + 2);
                const sliceH = endY - srcY;
                tileCanvas.height = sliceH;
                tileCtx.drawImage(img, 0, srcY, w, sliceH, 0, 0, tileCanvas.width, sliceH);
                renderWebGlTile(engine, tileCanvas, tileCanvas.width, sliceH, params);
                const topPad = y - srcY;
                const copyH = Math.min(stepH, h - y);
                outCtx.drawImage(engine.canvas, 0, topPad, tileCanvas.width, copyH, 0, y, w, copyH);
            }

            return await canvasToBlobUrl(outCanvas);
        } finally {
            tileCanvas.width = 0;
            tileCanvas.height = 0;
            outCanvas.width = 0;
            outCanvas.height = 0;
        }
    } finally {
        loaded.cleanup();
    }
};

const putCasCache = (key: string, blobUrl: string) => {
    const existing = casCache.get(key);
    if (existing) {
        casCache.delete(key);
        if (existing !== blobUrl) {
            URL.revokeObjectURL(existing);
        }
    }
    casCache.set(key, blobUrl);
    while (casCache.size > MAX_CAS_CACHE) {
        const oldestKey = casCache.keys().next().value;
        if (!oldestKey) {
            break;
        }
        const oldestVal = casCache.get(oldestKey);
        casCache.delete(oldestKey);
        if (oldestVal) {
            URL.revokeObjectURL(oldestVal);
        }
    }
};

let activeJobs = 0;
const jobQueue: Array<() => void> = [];
const MAX_CONCURRENT_CAS = 1;

const scheduleCasJob = <T>(fn: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
        const run = () => {
            activeJobs += 1;
            fn()
                .then(resolve, reject)
                .finally(() => {
                    activeJobs -= 1;
                    const next = jobQueue.shift();
                    if (next) {
                        next();
                    } else if (activeJobs === 0 && cachedEngine) {
                        // Release large GPU framebuffer backing store once the queue is idle
                        cachedEngine.canvas.width = 1;
                        cachedEngine.canvas.height = 1;
                    }
                });
        };
        if (activeJobs < MAX_CONCURRENT_CAS) {
            run();
        } else {
            jobQueue.push(run);
        }
    });

export const useReaderCasSharpness = (
    src: string | null | undefined,
    level: AiSharpnessLevel,
    shouldRun: boolean,
): string | null => {
    const enabled = shouldRun && level !== 'off' && Boolean(src);
    const cacheKey = enabled && src ? `${level}:${src}` : '';

    const [casBlobUrl, setCasBlobUrl] = useState<string | null>(() =>
        cacheKey ? (casCache.get(cacheKey) ?? null) : null,
    );

    useEffect(() => {
        if (!shouldRun || !src || !cacheKey || level === 'off') {
            setCasBlobUrl(null);
            return undefined;
        }

        const cached = casCache.get(cacheKey);
        if (cached) {
            setCasBlobUrl(cached);
            return undefined;
        }

        let cancelled = false;
        let promise = inFlight.get(cacheKey);
        if (!promise) {
            promise = scheduleCasJob(() => applyCasToImage(src, level))
                .then((blobUrl) => {
                    if (blobUrl) {
                        putCasCache(cacheKey, blobUrl);
                    }
                    return blobUrl;
                })
                .catch(() => null)
                .finally(() => {
                    inFlight.delete(cacheKey);
                });
            inFlight.set(cacheKey, promise);
        }

        void promise.then((blobUrl) => {
            if (!cancelled && blobUrl) {
                setCasBlobUrl(blobUrl);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [shouldRun, src, cacheKey, level]);

    return enabled ? casBlobUrl : null;
};
