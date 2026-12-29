/**
 * The web app manifest of a language: `/es/manifest.webmanifest`.
 *
 * @license GPL-3.0-or-later
 */

import type {APIRoute} from 'astro';
import {webAppManifest} from '../../lib/app';
import {kindDir, site, t} from '../../lib/site';

export function getStaticPaths() {
    return site().languages.map((language) => ({params: {lang: language.code}, props: {dir: language.dir}}));
}

const catalogs = [
    ['plugin', 'plugins'],
    ['package', 'packages'],
    ['service', 'services'],
] as const;

export const GET: APIRoute = ({params, props}) => {
    const lang = params.lang!;
    const manifest = webAppManifest({
        lang,
        dir: props.dir,
        description: t(lang, 'footAbout'),
        catalogs: catalogs.filter(([kind]) => site().products.some((product) => product.kind === kind)).map(([kind, key]) => ({dir: kindDir(kind), name: t(lang, key)})),
    });
    return new Response(JSON.stringify(manifest), {headers: {'Content-Type': 'application/manifest+json'}});
};
