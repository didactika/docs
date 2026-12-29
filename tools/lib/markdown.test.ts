import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {addComponentImports, alertsToAsides, resolveAssetLinks, resolvePageLinks, transformBody, resolveRelativeLinks, takeHeading, firstParagraph, pngSize, sizeImages, switchDiagrams} from './markdown.ts';

describe('addComponentImports around fenced code', () => {
    const fence = '```bash\nls\n```';

    it('imports once a component used before and after it', () => {
        const page = addComponentImports(`<MIcon name="a" />\n\n${fence}\n\n<MIcon name="b" />\n`);
        assert.equal(page.match(/^import MIcon /gm)?.length, 1);
    });

    it('merges the components of Starlight of both parts into one import', () => {
        const page = addComponentImports(`<Steps>\n</Steps>\n\n${fence}\n\n<Tabs>\n</Tabs>\n<Steps>\n</Steps>\n`);
        assert.deepEqual(page.match(/^import .*$/gm), ["import {Steps, Tabs} from '@astrojs/starlight/components';"]);
    });
});

describe('alertsToAsides', () => {
    it('turns an alert of GitHub into an aside of Starlight', () => {
        assert.equal(alertsToAsides('> [!NOTE]\n> It never stores passwords.\n\nAfter.'), ':::note\nIt never stores passwords.\n:::\n\nAfter.');
    });

    it('keeps every quoted line of the alert, and the blank lines inside it', () => {
        assert.equal(alertsToAsides('> [!TIP]\n> First.\n>\n> Second.\n'), ':::tip\nFirst.\n\nSecond.\n:::\n');
    });

    it('maps each kind to the aside that is closest in weight', () => {
        const kinds = ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'].map((kind) => alertsToAsides(`> [!${kind}]\n> x`).split('\n')[0]);
        assert.deepEqual(kinds, [':::note', ':::tip', ':::caution', ':::caution', ':::danger']);
    });

    it('leaves an ordinary quote alone', () => {
        assert.equal(alertsToAsides('> Just a quote.\n> Two lines.'), '> Just a quote.\n> Two lines.');
    });

    it('does not touch fenced code', () => {
        const code = '```md\n> [!NOTE]\n> Inside.\n```';
        assert.equal(alertsToAsides(code), code);
    });
});

describe('resolvePageLinks', () => {
    const base = '/en/plugins/local-demo/m503';

    it('points a page link into the same version and language', () => {
        assert.equal(resolvePageLinks('See [install](page:getting-started/installation).', base), 'See [install](/en/plugins/local-demo/m503/getting-started/installation/).');
    });

    it('keeps the anchor', () => {
        assert.equal(resolvePageLinks('[x](page:guides/a#step-2)', base), '[x](/en/plugins/local-demo/m503/guides/a/#step-2)');
    });

    it('links the index to the root of the product', () => {
        assert.equal(resolvePageLinks('[home](page:index)', base), '[home](/en/plugins/local-demo/m503/)');
    });

    it('points the href of a component at the page too', () => {
        assert.equal(resolvePageLinks('<Feature href="page:getting-started/quick-start" title="x" />', base), '<Feature href="/en/plugins/local-demo/m503/getting-started/quick-start/" title="x" />');
        assert.equal(resolvePageLinks("<Feature href='page:index#top' />", base), "<Feature href='/en/plugins/local-demo/m503/#top' />");
    });

    it('does not touch ordinary links or fenced code', () => {
        const text = '[a](https://example.org) and\n```\n[b](page:guides/a)\n```';
        assert.equal(resolvePageLinks(text, base), text);
    });
});

describe('resolveAssetLinks', () => {
    const base = '/docs-assets/plugins/local-demo/m405';

    it('points an image, a link and an attribute at the file of the version', () => {
        assert.equal(
            resolveAssetLinks('![A](asset:a.png) [b](asset:files/b.pdf) <Screenshot src="asset:c.png" />', base),
            `![A](${base}/a.png) [b](${base}/files/b.pdf) <Screenshot src="${base}/c.png" />`,
        );
    });

    it('does not touch fenced code', () => {
        const code = '```md\n![A](asset:a.png)\n```';
        assert.equal(resolveAssetLinks(code, base), code);
    });
});

describe('addComponentImports', () => {
    it('imports the components of Starlight a page uses, together and only those', () => {
        const out = addComponentImports('---\ntitle: A\n---\n\n<Steps>\n1. One\n</Steps>\n\n<CardGrid><Card title="x" /></CardGrid>\n');
        assert.ok(out.includes("import {Steps, Card, CardGrid} from '@astrojs/starlight/components';"));
        assert.ok(!out.includes('Tabs'));
    });

    it('puts the imports after the front matter, not before it', () => {
        const out = addComponentImports('---\ntitle: A\n---\n\n<Steps>x</Steps>\n');
        assert.ok(out.startsWith('---\ntitle: A\n---\n'));
        assert.ok(out.indexOf('import') > out.indexOf('title: A'));
    });

    it('imports the components of the site by their default export', () => {
        const out = addComponentImports('<MIcon name="home-rounded" /> <Screenshot src="a.png" alt="" /> <Path title="x" pages={[]} />');
        assert.ok(out.includes("import MIcon from '/src/components/MIcon.astro';"));
        assert.ok(out.includes("import Screenshot from '/src/components/Screenshot.astro';"));
        assert.ok(out.includes("import Path from '/src/components/Path.astro';"));
    });

    it('leaves a page that uses none as it is, and ignores a component named inside code', () => {
        const plain = '---\ntitle: A\n---\nText\n```mdx\n<Steps>\n```\n';
        assert.equal(addComponentImports(plain), plain);
    });
});

describe('transformBody', () => {
    it('does the alerts and the page links', () => {
        assert.equal(
            transformBody('> [!WARNING]\n> See [roles](page:getting-started/give-permission).', '/es/plugins/x/m405'),
            ':::caution\nSee [roles](/es/plugins/x/m405/getting-started/give-permission/).\n:::',
        );
    });

    it('resolves the assets when it is given where they are', () => {
        assert.equal(transformBody('![A](asset:a.png)', '/en/p/m1', '/docs-assets/p/m1'), '![A](/docs-assets/p/m1/a.png)');
    });
});

describe('the pages of a technical model', () => {
    const base = '/en/plugins/local-demo/m405';
    const assets = '/docs-assets/plugins/local-demo/m405';

    it('turns a link to another page into its address and a link to a diagram into its asset', () => {
        const out = resolveRelativeLinks('[card](../../design/use-cases/a/README.md#tests) ![d](./domain-model.svg) [t](traceability.csv)', 'technical/domain/index', 'en', base, assets);
        assert.equal(out, `[card](${base}/design/use-cases/a/#tests) ![d](${assets}/en/technical/domain/domain-model.svg) [t](${assets}/en/technical/domain/traceability.csv)`);
    });

    it('writes the address in lower case, as Starlight does with the name of a folder', () => {
        const out = resolveRelativeLinks('[card](./use-cases/createSchema/README.md)', 'technical/analysis/index', 'en', base, assets);
        assert.equal(out, `[card](${base}/technical/analysis/use-cases/createschema/)`);
    });

    it('leaves absolute links, anchors, schemes and code as they are', () => {
        const text = '[a](https://x.org) [b](#top) [c](/en/x/) [d](page:guides/x)\n```\n[e](./f.md)\n```\n';
        assert.equal(resolveRelativeLinks(text, 'technical/index', 'en', base, assets), text);
    });

    it('gives the README of a folder the address of the folder', () => {
        assert.equal(resolveRelativeLinks('[x](./use-cases/a/README.md)', 'technical/requirements/index', 'en', base, assets), `[x](${base}/technical/requirements/use-cases/a/)`);
    });

    it('takes the first heading as the title and out of the body', () => {
        assert.deepEqual(takeHeading('\n# UC-001 Create `delegations`\n\nText'), {title: 'UC-001 Create delegations', body: 'Text'});
        assert.deepEqual(takeHeading('Text first\n# Later'), {body: 'Text first\n# Later'});
    });

    it('describes a page by its first paragraph of prose', () => {
        assert.equal(firstParagraph('| a | b |\n| - | - |\n\nHow it is [built](x.md). Second sentence.'), 'How it is built. Second sentence.');
        assert.equal(firstParagraph('| a |\n'), undefined);
        assert.equal(firstParagraph('- a list\n\n**New dashboard** asks for a name.'), 'New dashboard asks for a name.');
        assert.equal(firstParagraph('The _order_ `file_deleted` ends cancel_captioning and `__init`.'), 'The order file_deleted ends cancel_captioning and __init.');
    });
});

describe('sizeImages', () => {
    const sizeOf = (path: string) => (path === 'en/a.png' ? {width: 448, height: 252} : undefined);
    const img = '<img src="asset:en/a.png" alt="A &quot;b&quot;" width="448" height="252" loading="lazy" decoding="async" />';

    it('gives a capture the size it is shown at, inside its paragraph in Markdown', () => {
        assert.equal(sizeImages('![A "b"](asset:en/a.png)\nText', '.md', sizeOf), `${img}<!---->\nText`);
        assert.equal(sizeImages('![A "b"](asset:en/a.png)', '.mdx', sizeOf), img);
    });

    it('gives the size to an img or a Screenshot that does not set one', () => {
        assert.equal(sizeImages('<Screenshot src="asset:en/a.png" alt="x" />', '.mdx', sizeOf), '<Screenshot width="448" height="252" src="asset:en/a.png" alt="x" />');
        const set = '<img src="asset:en/a.png" width="100" />';
        assert.equal(sizeImages(set, '.md', sizeOf), set);
    });

    it('leaves other files, links and code as they are', () => {
        const text = '![d](asset:d.svg) [f](asset:en/a.png) `![x](asset:en/a.png)`\n```\n![x](asset:en/a.png)\n```';
        assert.equal(sizeImages(text, '.md', sizeOf), text);
    });
});

describe('pngSize', () => {
    it('reads the size of a PNG and of nothing else', () => {
        const png = Buffer.alloc(24);
        png.write('\x89PNG\r\n\x1a\n', 'latin1');
        png.writeUInt32BE(896, 16);
        png.writeUInt32BE(504, 20);
        assert.deepEqual(pngSize(png), {width: 896, height: 504});
        assert.equal(pngSize(Buffer.from('<svg/>')), undefined);
    });
});

describe('sizeImages by the address of the assets', () => {
    const sizeOf = (path: string) => (path === 'en/technical/model.svg' ? {width: 800, height: 600} : undefined);
    const base = '/docs-assets/plugins/demo/m405';

    it('gives a diagram linked by a relative path its own size', () => {
        const sized = sizeImages(`![Model](${base}/en/technical/model.svg)`, '.mdx', sizeOf, `${base}/`);
        assert.equal(sized, `<img src="${base}/en/technical/model.svg" alt="Model" width="800" height="600" loading="lazy" decoding="async" />`);
    });

    it('leaves alone an image of unknown size or of another address', () => {
        const text = `![a](${base}/en/other.svg)\n![b](https://example.org/technical/model.svg)`;
        assert.equal(sizeImages(text, '.md', sizeOf, `${base}/`), text);
    });
});

describe('switchDiagrams', () => {
    const labels = {group: 'Diagram view', drawing: 'Diagram', source: 'UML code'};
    const none = (): undefined => undefined;
    const puml = (path: string) => (path === './specification.svg' ? '@startuml\r\nA --> B\r\n@enduml\r\n' : undefined);
    const image = '![Specification](./specification.svg)';
    const code = '@startuml\nA --> B\n@enduml';
    const block = (drawing: string, source: string) =>
        [
            '<div class="d-diagram">',
            '<div class="d-diagram-bar" role="group" aria-label="Diagram view">',
            '<button type="button" data-diagram-view="drawing" aria-pressed="true">Diagram</button>',
            '<button type="button" data-diagram-view="source" aria-pressed="false">UML code</button>',
            '</div>',
            '<div class="d-diagram-views">',
            `<div data-view="drawing">\n\n${drawing}\n\n</div>`,
            `<div data-view="source" data-pagefind-ignore hidden>\n\n\`\`\`text\n${source}\n\`\`\`\n\n</div>`,
            '</div>',
            '</div>',
        ].join('\n');

    it('puts a drawing and the plantuml fence that follows it in one block', () => {
        const page = `Before.\n\n${image}\n\n\`\`\`plantuml sequence\n${code}\n\`\`\`\n\nAfter.`;
        assert.equal(switchDiagrams(page, none, labels), `Before.\n\n${block(image, code)}\n\nAfter.`);
        assert.equal(switchDiagrams(page.replace(/\n/g, '\r\n'), none, labels), `Before.\n\n${block(image, code)}\n\nAfter.`);
    });

    it('takes the code from the .puml next to a drawing', () => {
        assert.equal(switchDiagrams(`${image}\nAfter.`, puml, labels), `${block(image, code)}\n\nAfter.`);
    });

    it('leaves alone a drawing without code and a fence without a drawing', () => {
        const page = `![d](./other.svg)\n\nText.\n\n\`\`\`plantuml\n${code}\n\`\`\`\n\n| [t](./specification.svg) |\n`;
        assert.equal(switchDiagrams(page, puml, labels), page);
    });

    it('takes out the paragraph that only sends to the .puml of the drawing', () => {
        for (const line of ['Behaviour source of truth: [specification.puml](./specification.puml)', 'Fuente de verdad del comportamiento: [specification.puml](./specification.puml)']) {
            assert.equal(switchDiagrams(`## Specification\n\n${line}\n\n${image}\n`, puml, labels), `## Specification\n\n${block(image, code)}\n`);
        }
    });

    it('keeps a paragraph with more to say, or that sends to another file', () => {
        for (const text of [
            'See [specification.puml](./specification.puml) before changing it.',
            'See [the other](./other.puml)',
            'Two lines,\nsee [specification.puml](./specification.puml)',
        ]) {
            assert.equal(switchDiagrams(`${text}\n\n${image}`, puml, labels), `${text}\n\n${block(image, code)}`);
        }
    });

    it('makes a block of each drawing of a page, and prefers the fence to the .puml', () => {
        const other = '![Other](./other.svg)';
        const page = `${image}\n\n\`\`\`plantuml\nfenced\n\`\`\`\n\n${other}\n\n\`\`\`plantuml\nsecond\n\`\`\``;
        assert.equal(switchDiagrams(page, puml, labels), `${block(image, 'fenced')}\n\n${block(other, 'second')}`);
    });

    it('leaves alone an image inside a fence', () => {
        const page = `\`\`\`\`md\n\`\`\`plantuml\n\`\`\`\n${image}\n\`\`\`\`\n\n~~~md\n${image}\n~~~`;
        assert.equal(switchDiagrams(page, puml, labels), page);
    });

    it('uses a fence longer than any in the code', () => {
        assert.match(switchDiagrams(image, () => '```\nx\n```', labels), /\n````text\n```\nx\n```\n````\n/);
    });

    it('is not taken for the description of a page', () => {
        const page = switchDiagrams(`${image}\n\nThe prose.`, () => 'a\n\nb', labels);
        assert.equal(firstParagraph(page), 'The prose.');
    });
});
