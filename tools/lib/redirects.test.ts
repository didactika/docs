import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {redirectAddresses, resolveRedirects, type RedirectLine} from './redirects.ts';

const base = (declared: unknown, pageIds = ['index', 'guides/managers/design', 'reference/settings']): RedirectLine => ({id: 'm405', chain: ['m405'], declared, pageIds});
const next = (declared: unknown, pageIds = ['index', 'guides/managers/design', 'reference/settings']): RedirectLine => ({id: 'm503', chain: ['m405', 'm503'], declared, pageIds});
const resolve = (...lines: RedirectLine[]) => resolveRedirects(lines, ['en', 'es', 'm405', 'm503']);
const moved = {'guides/design': 'guides/managers/design'};

describe('resolveRedirects', () => {
    it('gives a line the redirects of the lines it inherits from, its own ones winning', () => {
        const {lines, issues} = resolve(base({...moved, old: 'index'}), next({'guides/design': 'reference/settings'}));
        assert.deepEqual(issues, []);
        assert.deepEqual([...lines.get('m405')!], [['guides/design', 'guides/managers/design'], ['old', '']]);
        assert.deepEqual([...lines.get('m503')!], [['guides/design', 'reference/settings'], ['old', '']]);
    });

    it('does not give a line the redirects of a later one', () => {
        assert.equal(resolve(base(undefined), next(moved)).lines.get('m405')!.size, 0);
    });

    const errors: Array<[string, unknown, RegExp]> = [
        ['an unknown target', {'guides/design': 'guides/nowhere'}, /"guides\/design": "guides\/nowhere" leads to a page that does not exist/],
        ['an old id that is still a page', {'reference/settings': 'index'}, /"reference\/settings": "index" moves a page that still exists/],
        ['a chain', {'a': 'b', 'b': 'index'}, /"a": "b" leads to another redirect/],
        ['a value that is not a string', {'a': 3}, /"a": 3 is not valid/],
        ['an id with a language', {'en/guides/design': 'index'}, /"en\/guides\/design": "index" is not valid/],
        ['an id that leaves the version', {'../a': 'index'}, /is not valid/],
        ['redirects that are not an object', ['a'], /must be an object/],
    ];
    for (const [name, declared, message] of errors) {
        it(`reports ${name}`, () => {
            const {lines, issues} = resolve(base(declared));
            assert.deepEqual(issues.map((issue) => [issue.level, issue.code, issue.line]), [['error', 'invalid-redirect', 'm405']]);
            assert.match(issues[0].message, message);
            assert.ok(lines.get('m405')!.size <= 1);
        });
    }

    it('reports an inherited redirect whose old id a later line brings back', () => {
        const {issues} = resolve(base(moved), next(undefined, ['guides/design', 'guides/managers/design']));
        assert.deepEqual(issues.map((issue) => issue.line), ['m503']);
    });

    it('keeps the paths in lower case and without the index of a folder', () => {
        const {lines} = resolve(base({'Old/index': 'guides/Deep/index'}, ['guides/Deep/index']));
        assert.deepEqual([...lines.get('m405')!], [['old', 'guides/deep']]);
    });

    it('gives every language and address form, the one without a version only for the newest line', () => {
        const {lines} = resolve(base(moved), next(undefined));
        const addresses = redirectAddresses({path: '/plugins/local-demo', newest: 'm503', languages: ['en', 'es']}, lines);
        const expected = ['', '/en', '/es'].flatMap((language) => ['/m405', '/m503', ''].map((version) => `${language}/plugins/local-demo${version}/guides/design/`));
        assert.deepEqual(Object.keys(addresses).sort(), expected.sort());
        assert.equal(addresses['/es/plugins/local-demo/guides/design/'], '/es/plugins/local-demo/guides/managers/design/');
    });
});
