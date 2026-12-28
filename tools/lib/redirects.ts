/**
 * The pages a product moved: `"redirects": {"<old page id>": "<new page id>"}` in the `docs/docs.json` of a line. A line also has the
 * redirects of the lines it inherits from, and its own ones win. It reads no disk, so it is tested with plain data.
 *
 * @license GPL-3.0-or-later
 */

import type {Issue} from './resolve.ts';

export interface RedirectLine {
    id: string;
    /** Lines it inherits from, base first, ending in itself. */
    chain: string[];
    /** The `redirects` of the `docs.json` of the line, not validated yet. */
    declared: unknown;
    /** Ids of the pages the line shows. */
    pageIds: string[];
}

export interface Redirects {
    /** The valid redirects of each line, by line id: the path of the old page to the path of the new one, inside the version. */
    lines: Map<string, Map<string, string>>;
    issues: Issue[];
}

const PAGE_ID = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;

/** The path of a page in its address: in lower case, as Starlight writes it, and without the `index` of a folder. */
const pathOf = (id: string): string => id.toLowerCase().replace(/(^|\/)(?:readme|index)$/, '');

/**
 * Validates and merges the redirects of the lines of a product. `reserved` holds what a page id never starts with: the codes of the
 * languages and the ids of the lines.
 */
export function resolveRedirects(lines: RedirectLine[], reserved: string[]): Redirects {
    const issues: Issue[] = [];
    const report = (line: string, message: string): void => {
        issues.push({level: 'error', code: 'invalid-redirect', line, path: 'docs/docs.json', message});
    };
    const isId = (value: unknown): value is string => typeof value === 'string' && PAGE_ID.test(value) && !reserved.includes(value.split('/')[0]);

    const own = new Map<string, Array<[string, string]>>();
    for (const {id, declared} of lines) {
        const entries: Array<[string, string]> = [];
        own.set(id, entries);
        if (declared === undefined) {
            continue;
        }
        if (declared === null || typeof declared !== 'object' || Array.isArray(declared)) {
            report(id, `redirects must be an object of "<old page id>": "<new page id>", not ${JSON.stringify(declared)}.`);
            continue;
        }
        for (const [from, to] of Object.entries(declared)) {
            if (isId(from) && isId(to)) {
                entries.push([from, to]);
            } else {
                report(id, `The redirect "${from}": ${JSON.stringify(to)} is not valid: both are page ids without language, version or extension, such as "guides/install".`);
            }
        }
    }

    const resolved = new Map<string, Map<string, string>>();
    for (const line of lines) {
        const merged = new Map<string, {from: string; to: string}>();
        for (const id of line.chain) {
            for (const [from, to] of own.get(id) ?? []) {
                merged.set(pathOf(from), {from, to});
            }
        }
        const pages = new Set(line.pageIds.map(pathOf));
        const valid = new Map<string, string>();
        for (const [path, {from, to}] of merged) {
            const entry = `The redirect "${from}": "${to}"`;
            if (pages.has(path)) {
                report(line.id, `${entry} moves a page that still exists in ${line.id}.`);
            } else if (merged.has(pathOf(to))) {
                report(line.id, `${entry} leads to another redirect in ${line.id}. Point it at the page itself.`);
            } else if (!pages.has(pathOf(to))) {
                report(line.id, `${entry} leads to a page that does not exist in ${line.id}.`);
            } else {
                valid.set(path, pathOf(to));
            }
        }
        resolved.set(line.id, valid);
    }

    return {lines: resolved, issues};
}

export interface ProductAddresses {
    /** The address of the product without language, such as `/plugins/local-demo`. */
    path: string;
    /** The line that also answers at the address without a version. */
    newest: string;
    languages: string[];
}

/** The redirects of a product as addresses, old to new: with and without language, and with and without version. */
export function redirectAddresses(product: ProductAddresses, lines: Redirects['lines']): Record<string, string> {
    const found: Record<string, string> = {};
    for (const [line, redirects] of lines) {
        const versions = line === product.newest ? [`/${line}`, ''] : [`/${line}`];
        for (const prefix of ['', ...product.languages.map((code) => `/${code}`)]) {
            for (const version of versions) {
                const address = (path: string): string => `${prefix}${product.path}${version}/${path ? `${path}/` : ''}`;
                for (const [from, to] of redirects) {
                    found[address(from)] = address(to);
                }
            }
        }
    }
    return found;
}
