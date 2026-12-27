import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {links, tidy, type Entry} from '../../src/lib/sidebar.ts';

const link = (path: string, label = path.split('/').pop()!): Entry => ({type: 'link', label, href: `/es/plugins/x/m405/${path}/`, isCurrent: false, badge: undefined, attrs: {}});
const group = (label: string, ...entries: Entry[]): Entry => ({type: 'group', label, entries, collapsed: false, badge: undefined});
const texts: Record<string, string> = {'actor.teachers': 'Profesores', 'actor.managers': 'Gestores', 'tech.design': 'Diseño'};
const text = (key: string): string => texts[key] ?? key;
const labels = (entries: Entry[]): string[] => entries.map((entry) => entry.label);

describe('tidy', () => {
    it('names the folders of the actors and keeps the one that holds a single page', () => {
        const out = tidy([group('teachers', link('guides/teachers/use'))], text);
        assert.deepEqual(labels(out), ['Profesores']);
        assert.equal(out[0].type, 'group');
    });

    it('puts the actors after the general guides, in their order', () => {
        const entries = [
            group('developers', link('guides/developers/a')),
            link('guides/first'),
            group('managers', link('guides/managers/a')),
            group('extras', link('guides/extras/a'), link('guides/extras/b')),
            group('teachers', link('guides/teachers/a')),
            link('guides/last'),
        ];
        assert.deepEqual(labels(tidy(entries, text)), ['first', 'extras', 'last', 'Profesores', 'Gestores', 'developers']);
        assert.equal(links(tidy(entries, text))[0].label, 'first');
    });

    it('flattens any other folder that holds a single page, also one named as an actor outside the guides', () => {
        const out = tidy([group('extras', link('guides/extras/a')), group('teachers', link('concepts/teachers/b'))], text);
        assert.deepEqual(labels(out), ['a', 'b']);
    });

    it('names the folders of the technical documentation and orders the use cases by number', () => {
        const out = tidy([group('design', link('technical/design/b', 'UC-010 B'), link('technical/design/a', 'UC-002 A'))], text);
        assert.deepEqual(labels(out), ['Diseño']);
        assert.deepEqual(out[0].type === 'group' && labels(out[0].entries), ['UC-002 A', 'UC-010 B']);
    });
});
