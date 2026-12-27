/**
 * How the navigation of a version is arranged before it is drawn. It takes the groups Starlight makes from the folders of the pages
 * and gives back what the reader sees.
 *
 * @license GPL-3.0-or-later
 */

import type {StarlightRouteData} from '@astrojs/starlight/route-data';

export type Entry = StarlightRouteData['sidebar'][number];
export type Link = Extract<Entry, {type: 'link'}>;

/** The folders of `guides` that hold the guides of one kind of reader, in the order the navigation shows them. */
const ACTORS = ['students', 'teachers', 'managers', 'administrators', 'developers'];

/** The pages of a list of entries, in the order they are read. */
export const links = (entries: Entry[]): Link[] => entries.flatMap((entry) => (entry.type === 'link' ? [entry] : links(entry.entries)));

/** The position of the group of an actor among the actors, or -1 for any other entry. */
function actorRank(entry: Entry): number {
    if (entry.type !== 'group' || !links(entry.entries).every((link) => link.href.includes(`/guides/${entry.label}/`))) {
        return -1;
    }
    return ACTORS.indexOf(entry.label);
}

/**
 * Names and orders the groups of a navigation.
 *
 * - A folder that holds only one page is that page, except the folder of an actor, which stays so the reader knows whose guide it is.
 * - The folders of the actors go after the general guides, in the order of {@link ACTORS}.
 * - The use cases go by their number.
 * - A group is named by the text `actor.<folder>` or `tech.<folder>`, and keeps the name of its folder when there is none.
 *
 * `text` gives the text of a key in the language of the reader, or the key itself when it has none.
 */
export function tidy(entries: Entry[], text: (key: string) => string): Entry[] {
    const tidied = entries.map((entry): Entry => {
        if (entry.type !== 'group') {
            return entry;
        }
        const actor = actorRank(entry) >= 0;
        const inner = tidy(entry.entries, text);
        if (!actor && inner.length === 1 && inner[0].type === 'link') {
            return inner[0];
        }
        const number = (item: Entry): number => Number(/^UC-(\d+)/.exec(item.type === 'link' ? item.label : '')?.[1] ?? Infinity);
        if (inner.length > 1 && inner.every((item) => Number.isFinite(number(item)))) {
            inner.sort((a, b) => number(a) - number(b));
        }
        const key = `${actor ? 'actor' : 'tech'}.${entry.label}`;
        return {...entry, label: text(key) !== key ? text(key) : entry.label, entries: inner};
    });
    const ranks = new Map(tidied.map((entry, index) => [entry, actorRank(entries[index])]));
    return tidied.sort((a, b) => ranks.get(a)! - ranks.get(b)!);
}
