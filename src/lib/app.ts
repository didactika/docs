/**
 * The site as an installable app: what its web app manifest says in each language. It reads nothing by itself, so it can be tested without
 * building the site.
 *
 * @license GPL-3.0-or-later
 */

import type {WebAppManifest, WebIcon} from '../../types/app.ts';

/** The color of the header in each theme, which the browser takes for the frame around the page. */
export const FRAME = {light: '#ffffff', dark: '#0f191c'};

/** The screenshots of the install dialog, in public/brand/app/, with the size of each file. */
export const SCREENSHOTS = [
    {form: 'wide', width: 1280, height: 720},
    {form: 'narrow', width: 780, height: 1688},
] as const;

/** The languages that have their own screenshots; the others show the English ones. */
const PICTURED = ['en', 'es'];

const icon = (file: string, size: number, purpose: 'any' | 'maskable' = 'any'): WebIcon => ({src: `/brand/${file}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose});

export const ICONS: WebIcon[] = [icon('android-chrome-192x192', 192), icon('android-chrome-512x512', 512), icon('maskable-512x512', 512, 'maskable')];

export interface ManifestTexts {
    lang: string;
    dir: 'ltr' | 'rtl';
    description: string;
    /** The catalogs that have products, each with its name in the language. */
    catalogs: Array<{dir: string; name: string}>;
}

export function webAppManifest({lang, dir, description, catalogs}: ManifestTexts): WebAppManifest {
    const home = `/${lang}/`;
    const pictured = PICTURED.includes(lang) ? lang : 'en';
    return {
        id: home,
        start_url: home,
        scope: '/',
        lang,
        dir,
        name: 'Didactika Docs',
        short_name: 'Didactika',
        description,
        display: 'standalone',
        background_color: '#f8fafc',
        theme_color: '#0f766e',
        icons: ICONS,
        screenshots: SCREENSHOTS.map(({form, width, height}) => ({
            src: `/brand/app/screenshot-${form}-${pictured}.png`,
            sizes: `${width}x${height}`,
            type: 'image/png',
            form_factor: form,
            label: description,
        })),
        shortcuts: catalogs.map((catalog) => ({name: catalog.name, url: `${home}${catalog.dir}/`, icons: [ICONS[0]]})),
    };
}
