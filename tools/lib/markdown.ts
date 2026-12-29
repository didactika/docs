/**
 * What the portal does to the Markdown of a page on its way into the site, so that a page reads well on GitHub and on the portal
 * without being written twice:
 *
 * - The alerts of GitHub (`> [!NOTE]`) become the asides of Starlight (`:::note`).
 * - A link to another page of the same product, `[text](page:guides/install)`, becomes the address of that page in the same version
 *   and language, so a link never leaves the version the reader is in. An anchor may follow: `page:guides/install#step-2`.
 * - A file of the documentation, `asset:shot.png` (in the `_assets` folder), becomes its address in the version the reader is in.
 * - A page written in MDX uses the components of the site without importing them: the imports it needs are added.
 * - A diagram that comes with its PlantUML becomes one block that shows the drawing or its code (`switchDiagrams`).
 *
 * Fenced code is left as it is.
 *
 * @license GPL-3.0-or-later
 */

const ASIDES: Record<string, string> = {NOTE: 'note', TIP: 'tip', IMPORTANT: 'caution', WARNING: 'caution', CAUTION: 'danger'};

/** Applies `change` to the text outside fenced code blocks and keeps the code as it is. */
export function outsideFences(markdown: string, change: (text: string) => string): string {
    const parts = markdown.split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$)/m);
    return parts.map((part, index) => (index % 2 === 1 ? part : change(part))).join('');
}

/** `> [!WARNING]` and the quoted lines that follow become `:::caution` … `:::`. */
export function alertsToAsides(markdown: string): string {
    return outsideFences(markdown, (text) => {
        const lines = text.split('\n');
        const out: string[] = [];
        for (let index = 0; index < lines.length; index++) {
            const alert = /^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/.exec(lines[index]);
            if (!alert) {
                out.push(lines[index]);
                continue;
            }
            const body: string[] = [];
            while (index + 1 < lines.length && /^>/.test(lines[index + 1])) {
                body.push(lines[++index].replace(/^>\s?/, ''));
            }
            out.push(`:::${ASIDES[alert[1]]}`, ...body, ':::');
        }
        return out.join('\n');
    });
}

/** `page:` links, written as the address of the page inside `base` (`/en/plugins/local-demo/m503`). */
export function resolvePageLinks(markdown: string, base: string): string {
    const address = (id: string, anchor: string | undefined): string => {
        const clean = id === 'index' ? '' : id.replace(/\/index$/, '');
        return `${base}${clean ? `/${clean}/` : '/'}${anchor ?? ''}`;
    };
    return outsideFences(markdown, (text) =>
        text
            // A link of Markdown: [text](page:guides/install#step-2)
            .replace(/\]\(page:([^)#\s]+)(#[^)\s]*)?\)/g, (_, id: string, anchor: string | undefined) => `](${address(id, anchor)})`)
            // An attribute of a component: href="page:guides/install"
            .replace(/(=\s*)(["'])page:([^"'#\s]+)(#[^"'\s]*)?\2/g, (_, equals: string, quote: string, id: string, anchor: string | undefined) => `${equals}${quote}${address(id, anchor)}${quote}`),
    );
}

/** `asset:name.png` becomes `<assetBase>/name.png`, in an image, a link or an attribute of a component. */
export function resolveAssetLinks(markdown: string, assetBase: string): string {
    return outsideFences(markdown, (text) => text.replace(/asset:([A-Za-z0-9_./-]+)/g, (_, path: string) => `${assetBase}/${path}`));
}

export interface ImageSize {
    width: number;
    height: number;
}

/** The size of a PNG, read from its header; nothing for any other file. */
export function pngSize(bytes: Buffer): ImageSize | undefined {
    if (bytes.length < 24 || bytes.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n') {
        return undefined;
    }
    return {width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)};
}

const attribute = (text: string): string => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * Gives each image the size it takes, so the page keeps its room before the image arrives: the size a capture is shown at, so it is
 * never drawn larger than the screen it shows, or else the size of the file. `sizeOf` says that size for a path after `prefix`
 * (`asset:`, or the address of the assets), or nothing for a file whose size is unknown. It covers an image of Markdown and the
 * `img` and `Screenshot` tags that do not set a width. Code is left as it is. In a `.md` page the image is followed by an empty comment,
 * because a tag alone on its line would open a block of HTML that takes the next lines with it.
 */
export function sizeImages(markdown: string, ext: string, sizeOf: (path: string) => ImageSize | undefined, prefix = 'asset:'): string {
    const start = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const images = new RegExp(`(\`+)[\\s\\S]*?\\1|!\\[([^\\]]*)\\]\\(${start}([A-Za-z0-9_./-]+)(?:\\s+"([^"]*)")?\\)|<(?:img|Screenshot)\\s(?:[^>"']|"[^"]*"|'[^']*')*>`, 'g');
    const source = new RegExp(`\\ssrc=["']${start}([A-Za-z0-9_./-]+)["']`);
    return outsideFences(markdown, (text) =>
        text.replace(images, (whole: string, ticks: string | undefined, alt: string | undefined, path: string | undefined, title: string | undefined) => {
            const file = ticks ? undefined : (path ?? source.exec(whole)?.[1]);
            const size = file && !/\swidth=/.test(whole) ? sizeOf(file) : undefined;
            if (!size) {
                return whole;
            }
            const sizes = `width="${size.width}" height="${size.height}"`;
            if (path === undefined) {
                return whole.replace(/^<\w+/, (tag) => `${tag} ${sizes}`);
            }
            const named = title === undefined ? '' : ` title="${attribute(title)}"`;
            const img = `<img src="${prefix}${path}" alt="${attribute(alt ?? '')}"${named} ${sizes} loading="lazy" decoding="async" />`;
            return ext === '.mdx' ? img : `${img}<!---->`;
        }),
    );
}

/** The texts of the control of a diagram, in the language of the address of the page. */
export interface DiagramLabels {
    group: string;
    drawing: string;
    source: string;
}

interface Fence {
    info: string;
    /** Index of the closing line, or of the last line when the fence is not closed. */
    end: number;
}

/** The fenced block that opens at `lines[start]`, when one does. */
function fenceAt(lines: string[], start: number): Fence | undefined {
    const open = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})(.*)$/.exec(lines[start] ?? '');
    if (!open) {
        return undefined;
    }
    const close = new RegExp(`^ {0,3}${open[1][0]}{${open[1].length},}[ \\t]*$`);
    let end = start + 1;
    while (end < lines.length - 1 && !close.test(lines[end])) {
        end++;
    }
    return {info: open[2].trim(), end: Math.min(end, lines.length - 1)};
}

/** Takes out of `out` its last paragraph when it is a single line of prose that ends in a link to `file`. */
function dropSourceLink(out: string[], file: string): void {
    let last = out.length - 1;
    while (last >= 0 && out[last].trim() === '') {
        last--;
    }
    if (last < 0 || (last > 0 && out[last - 1].trim() !== '') || /^(?:\s|[#>|]|[-*+]\s|\d+[.)]\s)/.test(out[last])) {
        return;
    }
    const target = /\[[^\]]*\]\(([^)\s]+)\)[ \t]*$/.exec(out[last])?.[1];
    if (target?.replace(/^\.\//, '') === file.replace(/^\.\//, '')) {
        out.length = last;
    }
}

/** The markup of a diagram: the control, the drawing and the code, with the blank lines that keep Markdown working inside. */
function diagramBlock(image: string, source: string, labels: DiagramLabels): string[] {
    const ticks = '`'.repeat(Math.max(3, ...Array.from(source.matchAll(/^ {0,3}(`{3,})/gm), (match) => match[1].length + 1)));
    const button = (view: 'drawing' | 'source', pressed: boolean): string => `<button type="button" data-diagram-view="${view}" aria-pressed="${pressed}">${attribute(labels[view])}</button>`;
    return [
        '<div class="d-diagram">',
        `<div class="d-diagram-bar" role="group" aria-label="${attribute(labels.group)}">`,
        button('drawing', true),
        button('source', false),
        '</div>',
        '<div class="d-diagram-views">',
        '<div data-view="drawing">',
        '',
        image,
        '',
        '</div>',
        '<div data-view="source" data-pagefind-ignore hidden>',
        '',
        `${ticks}text`,
        ...source.split('\n'),
        ticks,
        '',
        '</div>',
        '</div>',
        '</div>',
    ];
}

/**
 * Puts each drawing that comes with its PlantUML in one block that shows one or the other. The code is the `plantuml` fence that follows
 * an svg image or, without one, what `sourceOf` gives for the path of the image as it is written: the `.puml` next to it. A paragraph of
 * one line before the image that ends in a link to that `.puml` is taken out, as the block replaces it. Any other image is left as it is.
 * It works on the page as it is written, before its links are resolved.
 */
export function switchDiagrams(markdown: string, sourceOf: (path: string) => string | undefined, labels: DiagramLabels): string {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const out: string[] = [];
    for (let index = 0; index < lines.length; index++) {
        const fence = fenceAt(lines, index);
        if (fence) {
            out.push(...lines.slice(index, fence.end + 1));
            index = fence.end;
            continue;
        }
        const image = /^!\[[^\]]*\]\(([^)\s]+\.svg)(?:\s+"[^"]*")?\)[ \t]*$/.exec(lines[index]);
        if (!image) {
            out.push(lines[index]);
            continue;
        }
        let next = index + 1;
        while (next < lines.length && lines[next].trim() === '') {
            next++;
        }
        const written = fenceAt(lines, next);
        const fenced = written && /^plantuml(?:\s|$)/.test(written.info) ? written : undefined;
        const source = fenced ? lines.slice(next + 1, fenced.end).join('\n') : sourceOf(image[1])?.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trimEnd();
        if (source === undefined) {
            out.push(lines[index]);
            continue;
        }
        dropSourceLink(out, image[1].replace(/\.svg$/, '.puml'));
        if (out.length > 0 && out[out.length - 1].trim() !== '') {
            out.push('');
        }
        out.push(...diagramBlock(lines[index], source, labels));
        index = fenced ? fenced.end : index;
        if (index + 1 < lines.length && lines[index + 1].trim() !== '') {
            out.push('');
        }
    }
    return out.join('\n');
}

/** The components an MDX page may use without importing them, where each comes from, and whether it is a default export. */
const COMPONENTS: Array<{names: string[]; from: string; named: boolean}> = [
    {names: ['Steps', 'Card', 'CardGrid', 'LinkCard', 'Tabs', 'TabItem', 'Badge', 'FileTree'], from: '@astrojs/starlight/components', named: true},
    {names: ['MIcon'], from: '/src/components/MIcon.astro', named: false},
    {names: ['Screenshot'], from: '/src/components/Screenshot.astro', named: false},
    {names: ['FeatureGrid'], from: '/src/components/FeatureGrid.astro', named: false},
    {names: ['Feature'], from: '/src/components/Feature.astro', named: false},
    {names: ['Path'], from: '/src/components/Path.astro', named: false},
];

/** Adds, before the content of an MDX page, the imports of the components it uses. */
export function addComponentImports(mdx: string): string {
    const found = new Set<string>();
    outsideFences(mdx, (text) => {
        for (const name of COMPONENTS.flatMap(({names}) => names)) {
            if (new RegExp(`<${name}[\\s/>]`).test(text)) {
                found.add(name);
            }
        }
        return text;
    });
    const imports = COMPONENTS.flatMap(({names, from, named}) => {
        const used = names.filter((name) => found.has(name));
        // A component of the site is imported by itself; the ones of Starlight, together.
        return named && used.length > 0 ? [`import {${used.join(', ')}} from '${from}';`] : used.map((name) => `import ${name} from '${from}';`);
    });
    if (imports.length === 0) {
        return mdx;
    }
    // The imports go after the front matter, where MDX reads them.
    const front = /^---\n[\s\S]*?\n---\n/.exec(mdx)?.[0] ?? '';
    return `${front}\n${imports.join('\n')}\n${mdx.slice(front.length)}`;
}

/**
 * The links of a page that point at a file next to it (`../design/README.md`, `./domain-model.svg`), as the tools that write the
 * documentation of a technical model produce them. A page becomes the address of that page in the same version and language, and a
 * diagram or a table becomes its address among the assets of the version.
 *
 * `pageId` is the page inside its version (`technical/domain/index`), which says where its folder is.
 */
export function resolveRelativeLinks(markdown: string, pageId: string, lang: string, base: string, assetBase: string): string {
    const folder = pageId.includes('/') ? pageId.slice(0, pageId.lastIndexOf('/')).split('/') : [];
    return outsideFences(markdown, (text) =>
        text.replace(/\]\(([^)\s]+)\)/g, (whole: string, target: string) => {
            if (/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(target)) {
                return whole;
            }
            const [file, anchor] = [target.split('#')[0], target.includes('#') ? `#${target.split('#').slice(1).join('#')}` : ''];
            const parts = [...folder];
            for (const part of file.split('/')) {
                if (part === '..') {
                    if (parts.length === 0) {
                        return whole;
                    }
                    parts.pop();
                } else if (part !== '.' && part !== '') {
                    parts.push(part);
                }
            }
            const path = parts.join('/');
            if (/\.mdx?$/.test(path)) {
                const id = path.replace(/\.mdx?$/, '').replace(/(^|\/)README$/, '$1index').replace(/(^|\/)index$/, '').toLowerCase(); // Starlight writes every address in lower case (createSchema is createschema)
                return `](${base}${id ? `/${id}` : ''}/${anchor})`;
            }
            return `](${assetBase}/${lang}/${path}${anchor})`;
        }),
    );
}

/**
 * The first heading of a page, when the page starts with one. It is the title of the page and is taken out of the body, because the
 * portal draws the title itself; the pages of a technical model (a use-case card, a README) have it and no front matter title, or
 * one that does not tell the three cards of a use case apart.
 */
export function takeHeading(body: string): {title?: string; body: string} {
    const match = /^\s*#\s+(.+?)\s*\n/.exec(body.replace(/\r\n/g, '\n'));
    if (!match) {
        return {body};
    }
    return {title: match[1].replace(/`/g, ''), body: body.replace(/\r\n/g, '\n').slice(match[0].length).replace(/^\n+/, '')};
}

/**
 * A short description for a page that has none: its first paragraph of prose, without Markdown, cut at a sentence. The blocks of
 * `switchDiagrams` are not prose.
 */
export function firstParagraph(body: string, limit = 180): string | undefined {
    const prose = body.replace(/\r\n/g, '\n').replace(/^<div class="d-diagram">[\s\S]*?^<\/div>\n<\/div>\n<\/div>$/gm, '');
    for (const block of prose.split(/\n{2,}/)) {
        const text = block.trim();
        if (text === '' || /^(?:[|#>!<`:]|[-*+]\s|\d+\.|---)/.test(text)) {
            continue;
        }
        const plain = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(`+)(.+?)\1|\*+|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, (_match, _ticks, code?: string) => code ?? '').replace(/\s+/g, ' ');
        if (plain.length <= limit) {
            return plain;
        }
        const cut = plain.slice(0, limit);
        const stop = cut.lastIndexOf('. ');
        return stop > 60 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
    }
    return undefined;
}

export function transformBody(markdown: string, base: string, assetBase?: string): string {
    const linked = resolvePageLinks(alertsToAsides(markdown), base);
    return assetBase ? resolveAssetLinks(linked, assetBase) : linked;
}
