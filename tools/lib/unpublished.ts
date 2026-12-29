/**
 * The pages of a product that the portal never publishes: the `quality/open-questions` page of a technical model, in any language and
 * line, the links to it and its address, which leads to the technical index. It reads no disk, so it is tested with plain data.
 *
 * @license GPL-3.0-or-later
 */

import {outsideFences} from './markdown.ts';
import type {Redirects} from './redirects.ts';
import type {LineInput} from './resolve.ts';

const PAGE_FILE = /(?:^|\/)quality\/open-questions\.mdx?$/;
const PAGE_ID = 'technical/quality/open-questions';
const INDEX_ID = 'technical/index';

const LINK = String.raw`\[[^\]]*\]\([^)\s]*\)`;
const LINK_LIST = new RegExp(String.raw`^([ \t]*[-*+][ \t]+)(${LINK}(?:(?:, | and | y )${LINK})*)(\.?)[ \t]*$`);
const LINK_TO_PAGE = /\[([^\]]*)\]\((?:page:(?:[^)#\s]*\/)?quality\/open-questions|(?![a-z][a-z0-9+.-]*:)(?:[^)#\s]*\/)?open-questions\.mdx?)(?:#[^)\s]*)?\)/;

/** The lines without the files of the pages that are not published. */
export function withoutUnpublished<T extends LineInput>(lines: T[]): T[] {
    return lines.map((line) => ({...line, files: new Map([...line.files].filter(([path]) => !PAGE_FILE.test(path)))}));
}

/** A list item made of links without the ones to an unpublished page, or nothing when none is left. */
function withoutLinks(marker: string, list: string, stop: string): string | undefined {
    const links = list.match(new RegExp(LINK, 'g'))!;
    const kept = links.filter((link) => !LINK_TO_PAGE.test(link));
    if (kept.length === 0) {
        return undefined;
    }
    const last = kept.pop()!;
    const conjunction = / (and|y) \[[^\]]*\]\([^)\s]*\)$/.exec(list)?.[1] ?? 'and';
    return `${marker}${kept.length > 0 ? `${kept.join(', ')} ${conjunction} ` : ''}${last}${stop}`;
}

/**
 * Takes the links to an unpublished page out of a page. A list item loses the link, and the whole item when it only had that one;
 * a link anywhere else leaves its text. Fenced code is left as it is.
 */
export function unlinkUnpublished(markdown: string): string {
    return outsideFences(markdown.replace(/\r\n/g, '\n'), (text) =>
        text
            .split('\n')
            .flatMap((line) => {
                if (!LINK_TO_PAGE.test(line)) {
                    return [line];
                }
                const item = LINK_LIST.exec(line);
                if (!item) {
                    return [line.replace(new RegExp(LINK_TO_PAGE, 'g'), '$1')];
                }
                const rest = withoutLinks(item[1], item[2], item[3]);
                return rest === undefined ? [] : [rest];
            })
            .join('\n'),
    );
}

/** Adds, to every line that has a technical index, the redirect from the address of the unpublished page to it. */
export function redirectUnpublished(redirects: Redirects['lines'], lines: Array<{id: string; pageIds: string[]}>): void {
    for (const {id, pageIds} of lines) {
        if (pageIds.includes(INDEX_ID)) {
            redirects.get(id)?.set(PAGE_ID, 'technical');
        }
    }
}
