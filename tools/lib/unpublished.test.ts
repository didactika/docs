import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {redirectUnpublished, unlinkUnpublished, withoutUnpublished} from './unpublished.ts';

describe('withoutUnpublished', () => {
    it('drops the page in every language and line, and nothing else', () => {
        const paths = ['en/technical/quality/open-questions.md', 'es/technical/quality/open-questions.md', 'en/technical/quality/risks.md', 'en/guides/open-questions.md'];
        const lines = ['m405', 'm503'].map((id) => ({id, extends: null, files: new Map(paths.map((path) => [path, 'x']))}));
        for (const line of withoutUnpublished(lines)) {
            assert.deepEqual([...line.files.keys()], ['en/technical/quality/risks.md', 'en/guides/open-questions.md']);
        }
    });
});

describe('unlinkUnpublished', () => {
    const oq = './quality/open-questions.md';
    const cases: Array<[string, string, string]> = [
        ['removes an item that only links to the page', '- [Risks](./risks.md)\n- [Open questions](./open-questions.md)\n- [Code map](./map.md)', '- [Risks](./risks.md)\n- [Code map](./map.md)'],
        ['keeps the other link', `- [Traceability](./t.csv) and [open questions](${oq})`, '- [Traceability](./t.csv)'],
        ['keeps the other links of an English list', `- [Traceability](./t.csv), [entry points](./e.csv) and [open questions](${oq})`, '- [Traceability](./t.csv) and [entry points](./e.csv)'],
        ['keeps the other link in Spanish', `- [Trazabilidad](./t.csv) y [preguntas abiertas](${oq})`, '- [Trazabilidad](./t.csv)'],
        ['keeps the other links of a Spanish list', `- [Trazabilidad](./t.csv), [puntos de entrada](./e.csv) y [preguntas abiertas](${oq})`, '- [Trazabilidad](./t.csv) y [puntos de entrada](./e.csv)'],
        ['leaves the text of a link in prose', 'See the [list](page:technical/quality/open-questions#q) first.', 'See the list first.'],
        ['leaves code as it is', `\`\`\`md\n- [Open questions](${oq})\n\`\`\``, `\`\`\`md\n- [Open questions](${oq})\n\`\`\``],
        ['leaves another site alone', '- [Theirs](https://example.org/open-questions.md)', '- [Theirs](https://example.org/open-questions.md)'],
    ];
    for (const [name, from, to] of cases) {
        it(name, () => assert.equal(unlinkUnpublished(from), to));
    }
});

describe('redirectUnpublished', () => {
    it('leads the old address to the technical index, only where there is one', () => {
        const redirects = new Map([['m405', new Map<string, string>()], ['v1', new Map<string, string>()]]);
        redirectUnpublished(redirects, [{id: 'm405', pageIds: ['index', 'technical/index']}, {id: 'v1', pageIds: ['index']}]);
        assert.deepEqual([...redirects.get('m405')!], [['technical/quality/open-questions', 'technical']]);
        assert.equal(redirects.get('v1')!.size, 0);
    });
});
