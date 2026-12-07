/**
 * What a page of a product shows around its content, prepared before the page is drawn, so every component reads the same thing: the
 * navigation is only that product, in the version the reader is in, and the previous and next pages follow that navigation, so a reader
 * never ends up in another version or another product by turning the page.
 *
 * @license GPL-3.0-or-later
 */

import {defineRouteMiddleware, type StarlightRouteData} from '@astrojs/starlight/route-data';
import {productUrl, site, t} from './lib/site';

type Entry = StarlightRouteData['sidebar'][number];
type Link = Extract<Entry, {type: 'link'}>;

/** The entries of the group that holds the overview of the version: that group is the navigation of the version. */
function groupOf(entries: Entry[], overview: string): Entry[] | undefined {
    for (const entry of entries) {
        if (entry.type !== 'group') {
            continue;
        }
        if (entry.entries.some((child) => child.type === 'link' && child.href === overview)) {
            return entry.entries;
        }
        const inner = groupOf(entry.entries, overview);
        if (inner) {
            return inner;
        }
    }
    return undefined;
}

/**
 * A folder of the technical documentation that holds only one page (the card of a use case) is that page, and the folder of the cards is
 * named in the language of the reader, not by the name of the folder.
 */
function tidy(entries: Entry[], lang: string): Entry[] {
    return entries.map((entry) => {
        if (entry.type !== 'group') {
            return entry;
        }
        const inner = tidy(entry.entries, lang);
        if (inner.length === 1 && inner[0].type === 'link') {
            return inner[0];
        }
        // The use cases go by their number (UC-002 before UC-010), not by the name of their folder.
        const number = (item: Entry): number => Number(/^UC-(\d+)/.exec(item.type === 'link' ? item.label : '')?.[1] ?? Infinity);
        if (inner.length > 1 && inner.every((item) => Number.isFinite(number(item)))) {
            inner.sort((a, b) => number(a) - number(b));
        }
        const key = `tech.${entry.label}`;
        return {...entry, label: t(lang, key) !== key ? t(lang, key) : entry.label, entries: inner};
    });
}

const links = (entries: Entry[]): Link[] => entries.flatMap((entry) => (entry.type === 'link' ? [entry] : links(entry.entries)));

export const onRequest = defineRouteMiddleware((context) => {
    const route = context.locals.starlightRoute;
    const data = route.entry.data as {product?: string; line?: string};
    const product = site().products.find((candidate) => candidate.slug === data.product);
    if (!product || !data.line) {
        return;
    }
    const versioned = productUrl(route.lang, product, data.line);
    const own = groupOf(route.sidebar, versioned);
    if (!own) {
        return;
    }
    route.sidebar = tidy(own, route.lang);
    const all = links(route.sidebar);
    let here = all.findIndex((link) => link.isCurrent);
    // The address without a version shows the latest one: its place is the same page in that version, and the reader stays without a
    // version when turning the page.
    const unversioned = productUrl(route.lang, product);
    const path = context.url.pathname.endsWith('/') ? context.url.pathname : `${context.url.pathname}/`;
    const latest = here < 0 && path.startsWith(unversioned) && !path.startsWith(versioned);
    if (latest) {
        here = all.findIndex((link) => link.href === versioned + path.slice(unversioned.length));
    }
    const at = (index: number): Link | undefined =>
        here < 0 || !all[index] ? undefined : latest ? {...all[index], href: unversioned + all[index].href.slice(versioned.length)} : all[index];
    route.pagination = {prev: here > 0 ? at(here - 1) : undefined, next: at(here + 1)};
});
