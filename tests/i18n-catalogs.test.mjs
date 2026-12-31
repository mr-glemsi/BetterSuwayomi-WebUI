import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const WEBUI_ROOT = path.resolve(import.meta.dirname, '..');
const BUILD_ASSETS_DIR = path.join(WEBUI_ROOT, 'build', 'assets');

test('all compiled Lingui message IDs in built assets exist in compiled en and tr catalogs', async (t) => {
    if (!fs.existsSync(BUILD_ASSETS_DIR)) {
        t.skip('build/assets not present');
        return;
    }

    const files = fs
        .readdirSync(BUILD_ASSETS_DIR)
        .filter((f) => f.endsWith('.js') && !f.includes('-legacy-'));

    const loadCatalog = async (locale) => {
        const re = new RegExp(`^${locale}-[A-Za-z0-9_-]+\\.js$`);
        for (const f of files) {
            if (!re.test(f)) continue;
            const txt = fs.readFileSync(path.join(BUILD_ASSETS_DIR, f), 'utf8');
            if (txt.includes('JSON.parse(`{"') && txt.includes('as messages')) {
                const mod = await import(pathToFileURL(path.join(BUILD_ASSETS_DIR, f)).href);
                return { file: f, keys: new Set(Object.keys(mod.messages ?? {})) };
            }
        }
        return null;
    };

    const en = await loadCatalog('en');
    const tr = await loadCatalog('tr');
    assert.ok(en, 'Compiled English catalog chunk must exist');
    assert.ok(tr, 'Compiled Turkish catalog chunk must exist');

    const pat =
        /(?:\._\(\s*\{id:\s*[`"']([^`"']+)[`"']|\bTrans\s*,\s*\{[^{}]*?\bid:\s*[`"']([^`"']+)[`"']|\{id:\s*[`"']([A-Za-z0-9+/_-]{6})[`"']\s*(?:,\s*(?:values|comment|message|components):|\}))/g;

    const missingEn = [];
    const missingTr = [];
    for (const f of files) {
        const txt = fs.readFileSync(path.join(BUILD_ASSETS_DIR, f), 'utf8');
        if (txt.includes('JSON.parse(`{"') && txt.includes('as messages')) continue;
        let match;
        while ((match = pat.exec(txt)) !== null) {
            const id = match[1] || match[2] || match[3];
            if (!en.keys.has(id)) {
                missingEn.push(`${id} (${f})`);
            }
            if (!tr.keys.has(id)) {
                missingTr.push(`${id} (${f})`);
            }
        }
    }

    assert.deepEqual(
        [...new Set(missingEn)],
        [],
        'Found Lingui message IDs missing from en catalog (run pnpm i18n:extract before vite build)',
    );
    assert.deepEqual(
        [...new Set(missingTr)],
        [],
        'Found Lingui message IDs missing from tr catalog',
    );
});
