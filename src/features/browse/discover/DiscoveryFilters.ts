/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { TriState, type FilterChangeInput } from '@/lib/graphql/generated/graphql-base.types.ts';
import { enhancedCleanup } from '@/base/utils/Strings.ts';

type Node = {
    __typename: string;
    name?: string;
    filters?: Node[];
    values?: string[];
    CheckBoxFilterDefault?: boolean;
};
type Target = { path: number[]; state: Partial<FilterChangeInput> };
export type Choice = {
    key: string;
    label: string;
    kind: 'include' | 'exclude' | 'asc' | 'desc' | 'text';
    targets: Map<string, Target>;
};
export type Selection = { key: string; label: string; text?: string };

const aliases = [
    ['genre', 'genres', 'tür', 'türler', 'genre list', 'manga genres', 'select genres', 'géneros', 'genres include'],
    [
        'status',
        'publication status',
        'publishing status',
        'series status',
        'manga status',
        'durum',
        'yayın durumu',
        'estado',
    ],
    ['type', 'types', 'format', 'manga type', 'comic type', 'series type', 'tip', 'tipi', 'yayın tipi'],
    ['sort', 'sort by', 'order by', 'order', 'sorting', 'sıralama', 'sırala'],
    ['tag', 'tags', 'etiket', 'etiketler'],
    ['author', 'authors', 'yazar'],
    ['artist', 'artists', 'çizer'],
    ['ongoing', 'on going', 'devam ediyor', 'devam eden', 'en curso'],
    ['completed', 'complete', 'tamamlandı', 'tamamlanmış', 'bitti', 'finalizado'],
    ['hiatus', 'on hiatus', 'arada', 'ara verildi'],
    ['action', 'aksiyon', 'acción'],
    ['adventure', 'macera', 'aventura'],
    ['comedy', 'komedi', 'comedia'],
    ['fantasy', 'fantastik', 'fantasia'],
    ['romance', 'romantik'],
    ['drama', 'dram'],
    ['horror', 'korku'],
    ['sci fi', 'science fiction', 'bilim kurgu'],
    ['slice of life', 'hayattan kesitler'],
    ['mystery', 'gizem'],
    ['psychological', 'psikolojik'],
    ['supernatural', 'doğaüstü'],
    ['school life', 'okul hayatı'],
    ['sports', 'sport', 'spor'],
    ['historical', 'tarihi'],
    ['shounen', 'shonen'],
    ['shoujo', 'shojo'],
    ['martial arts', 'dövüş sanatları'],
    ['popular', 'popularity', 'popüler', 'popülerlik'],
    ['latest update', 'last updated', 'last update', 'son güncelleme'],
    ['ntr', 'netorare'],
    ['adult', '18+', '+18', 'yetişkin'],
    ['smut', 'erotica'],
];
const MAX_CLEAN_CACHE = 4096;
const cleanCache = new Map<string, string>();

const clean = (s: string) => {
    const cached = cleanCache.get(s);
    if (cached !== undefined) {
        return cached;
    }
    const result = enhancedCleanup(s.toLowerCase().normalize('NFKD').replaceAll(/\p{M}/gu, '').replaceAll('ı', 'i'));
    if (cleanCache.size >= MAX_CLEAN_CACHE) {
        const oldest = cleanCache.keys().next().value;
        if (oldest !== undefined) {
            cleanCache.delete(oldest);
        }
    }
    cleanCache.set(s, result);
    return result;
};
const names = new Map(aliases.flatMap((group) => group.map((label) => [clean(label), group[0]] as const)));
const canonical = (s: string) => names.get(clean(s)) ?? clean(s);

export function cleanFilterText(s: string): string {
    return clean(s);
}

export function normalizeFilterQuery(query: string): { term: string; normalized: string } {
    return {
        term: clean(query),
        normalized: canonical(query),
    };
}

// Match typed aliases even when the first extension supplied a different display language.
export function searchChoices<T extends Selection>(options: T[], query: string, limit?: number): T[] {
    const { term, normalized } = normalizeFilterQuery(query);
    const matched = options.filter(
        (option) => !term || clean(option.label).includes(term) || option.key.includes(normalized),
    );
    return limit !== undefined ? matched.slice(0, limit) : matched;
}

export function mergeFilters(catalogs: Record<string, Node[]>): Choice[] {
    const options = new Map<string, Choice>();
    for (const [id, nodes] of Object.entries(catalogs)) {
        const visit = (items: Node[], parents: string[], positions: number[]) => {
            items.forEach((node, position) => {
                const path = [...positions, position];
                const name = node.name?.trim() ?? '';
                if (node.filters) {
                    visit(node.filters, name ? [...parents, name] : parents, path);
                    return;
                }
                const add = (labels: string[], kind: Choice['kind'], state: Partial<FilterChangeInput>) => {
                    const parts = labels.filter(Boolean);
                    if (!parts.length) {
                        return;
                    }
                    const key = JSON.stringify([kind, ...parts.map(canonical)]);
                    const entry = options.get(key) ?? {
                        key,
                        kind,
                        label: parts.join(' · '),
                        targets: new Map<string, Target>(),
                    };
                    if (!entry.targets.has(id)) {
                        entry.targets.set(id, { path, state });
                    }
                    options.set(key, entry);
                };
                const labels = [...parents, name];
                switch (node.__typename) {
                    case 'CheckBoxFilter':
                        add(labels, 'include', { checkBoxState: true });
                        if (node.CheckBoxFilterDefault) {
                            add(labels, 'exclude', { checkBoxState: false });
                        }
                        break;
                    case 'TriStateFilter':
                        add(labels, 'include', { triState: TriState.Include });
                        add(labels, 'exclude', { triState: TriState.Exclude });
                        break;
                    case 'SelectFilter':
                        node.values?.forEach((value, index) => {
                            if (value.trim() && !['all', 'any', 'tumu', 'hepsi', 'default'].includes(clean(value))) {
                                add([...labels, value.trim()], 'include', { selectState: index });
                            }
                        });
                        break;
                    case 'SortFilter':
                        node.values?.forEach((value, index) => {
                            add([...labels, value], 'asc', { sortState: { index, ascending: true } });
                            add([...labels, value], 'desc', { sortState: { index, ascending: false } });
                        });
                        break;
                    case 'TextFilter':
                        add(labels, 'text', {});
                        break;
                    default:
                        break;
                }
            });
        };
        visit(nodes, [], []);
    }
    return [...options.values()].sort((a, b) => b.targets.size - a.targets.size || a.label.localeCompare(b.label));
}

// A source must implement every choice. Never silently drop a constraint or send two values to a single selector.
export function changesFor(
    id: string,
    choices: Map<string, Choice>,
    selected: Selection[],
): FilterChangeInput[] | null {
    const changes: FilterChangeInput[] = [];
    const used = new Set<string>();
    for (const item of selected) {
        const option = choices.get(item.key);
        const target = option?.targets.get(id);
        if (!target || used.has(target.path.join('.'))) {
            return null;
        }
        const pathKey = target.path.join('.');
        const path = [...target.path];
        let change: FilterChangeInput = { position: path.pop()!, ...target.state };
        if (option?.kind === 'text') {
            if (!item.text?.trim()) {
                continue;
            }
            change.textState = item.text.trim();
        }
        used.add(pathKey);
        while (path.length) {
            change = { position: path.pop()!, groupChange: change };
        }
        changes.push(change);
    }
    return changes;
}
