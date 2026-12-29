/**
 * What a page of a product shows around its content, prepared before the page is drawn, so every component reads the same thing: the
 * navigation is only that product, in the version the reader is in, and the previous and next pages follow that navigation, so a reader
 * never ends up in another version or another product by turning the page. A page of a product of an associated organization also marks
 * the root with it and takes its accent.
 *
 * @license GPL-3.0-or-later
 */

import {defineRouteMiddleware} from '@astrojs/starlight/route-data';
import {accentCss} from './lib/accent';
import {fontPreloads} from './lib/fonts';
import {links, tidy, type Entry, type Link} from './lib/sidebar';
import {organisationOf, productUrl, site, t} from './lib/site';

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

export const onRequest = defineRouteMiddleware((context) => {
    const route = context.locals.starlightRoute;
    route.head.push(...fontPreloads.map((attrs) => ({tag: 'link' as const, attrs})));
    for (const {tag, attrs} of route.head) {
        if (tag === 'meta' && attrs?.name === 'viewport') {
            attrs.content = `${attrs.content}, viewport-fit=cover`;
        }
    }
    const data = route.entry.data as {product?: string; line?: string};
    const product = site().products.find((candidate) => candidate.slug === data.product);
    if (!product || !data.line) {
        return;
    }
    const organization = organisationOf(product);
    if (organization) {
        route.head.push(
            {tag: 'script', content: `document.documentElement.dataset.organization=${JSON.stringify(organization.login)};`},
            {tag: 'style', content: accentCss(organization)},
        );
    }
    const versioned = productUrl(route.lang, product, data.line);
    const own = groupOf(route.sidebar, versioned);
    if (!own) {
        return;
    }
    route.sidebar = tidy(own, (key) => t(route.lang, key));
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
    if (latest && here >= 0) {
        all[here].isCurrent = true;
    }
    const at = (index: number): Link | undefined =>
        here < 0 || !all[index] ? undefined : latest ? {...all[index], href: unversioned + all[index].href.slice(versioned.length)} : all[index];
    route.pagination = {prev: here > 0 ? at(here - 1) : undefined, next: at(here + 1)};
});
