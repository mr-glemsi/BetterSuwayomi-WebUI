import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeFilters, changesFor, searchChoices } from '@/features/browse/discover/DiscoveryFilters.ts';
import { DiscoveryCache } from '@/lib/storage/DiscoveryCache.ts';

const group = (name, ...filters) => ({ __typename: 'GroupFilter', name, filters });
const checkbox = (name) => ({ __typename: 'CheckBoxFilter', name });
const tri = (name) => ({ __typename: 'TriStateFilter', name });
const select = (name, ...values) => ({ __typename: 'SelectFilter', name, values });
const catalogs = {
    a: [
        { __typename: 'HeaderFilter', name: 'Example' },
        group('Genres', checkbox('Fantasy'), tri('Action')),
        select('Publication Status', 'All', 'Completed', 'Ongoing'),
    ],
    b: [select('Durum', 'Devam ediyor', 'Tamamlandı'), group('Türler', checkbox('Aksiyon'))],
    c: [select('Genre', 'Any', 'Action', 'Fantasy')],
};
const choices = mergeFilters(catalogs);
const index = new Map(choices.map((option) => [option.key, option]));
const action = choices.find((o) => o.label === 'Genres · Action' && o.kind === 'include');
test('translates one common choice to three different positions and data types', () => {
    assert.equal(action.targets.size, 3);
    assert.deepEqual(changesFor('a', index, [action]), [
        { position: 1, groupChange: { position: 1, triState: 'INCLUDE' } },
    ]);
    assert.deepEqual(changesFor('b', index, [action]), [
        { position: 1, groupChange: { position: 0, checkBoxState: true } },
    ]);
    assert.deepEqual(changesFor('c', index, [action]), [{ position: 0, selectState: 1 }]);
    const exclude = choices.find((o) => o.kind === 'exclude');
    assert.equal(changesFor('b', index, [exclude]), null);
    assert.equal(changesFor('a', index, [action, exclude]), null);
});
test('does not silently ignore missing filters or conflicting single selections', () => {
    const ongoing = choices.find((o) => o.label.endsWith('Ongoing'));
    assert.equal(ongoing.targets.size, 2);
    assert.equal(changesFor('b', index, [ongoing])[0].selectState, 0);
    assert.equal(changesFor('c', index, [action, ongoing]), null);
    const fantasy = choices.find((o) => o.label.endsWith('Fantasy'));
    assert.equal(changesFor('c', index, [action, fantasy]), null);
    assert.equal(changesFor('a', index, [action, fantasy]).length, 2);
    assert.equal(changesFor('a', index, [{ key: 'removed' }]), null);
});
test('keeps nested text, separate groups, sorting and direction', () => {
    const opts = mergeFilters({
        x: [
            group('Genre', checkbox('Action')),
            group('Tags', checkbox('Action')),
            group('Other', group('People', { __typename: 'TextFilter', name: 'Author' })),
            { __typename: 'SortFilter', name: 'Order by', values: ['Rating', 'Latest'] },
        ],
    });
    const lookup = new Map(opts.map((o) => [o.key, o]));
    assert.equal(opts.filter((o) => o.label.includes('Action')).length, 2);
    const text = opts.find((o) => o.kind === 'text');
    const sort = opts.find((o) => o.kind === 'desc' && o.label.endsWith('Latest'));
    assert.deepEqual(changesFor('x', lookup, [{ ...text, text: '  name  ' }, sort]), [
        { position: 2, groupChange: { position: 0, groupChange: { position: 0, textState: 'name' } } },
        { position: 3, sortState: { index: 1, ascending: false } },
    ]);
});
test('filtered pagination never serves a different filter from cache', async () => {
    const cache = new DiscoveryCache();
    const read = (state) =>
        cache.load(
            { source: 'x', type: 'SEARCH', page: 1, filters: [{ position: 0, selectState: state }] },
            false,
            new AbortController().signal,
            async () => state,
        );
    assert.equal(await read(1), 1);
    assert.equal(await read(2), 2);
});

test('finds merged options by their alternative Turkish names', () => {
    assert.ok(searchChoices(choices, 'Aksiyon').includes(action));
    assert.ok(searchChoices(choices, 'Türler').includes(action));
});
