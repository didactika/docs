/**
 * The font files the first view of a page uses, to preload them so the text is not drawn twice. The addresses are the ones the style
 * sheets of the fonts ask for.
 *
 * @license GPL-3.0-or-later
 */

import mono500 from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2?url';
import sans400 from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2?url';
import sans500 from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2?url';
import sans600 from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2?url';
import sans700 from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff2?url';
import display700 from '@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2?url';

/** The attributes of the `<link>` that preloads each of those files. */
export const fontPreloads = [sans400, sans500, sans600, sans700, display700, mono500].map((href) => ({rel: 'preload', as: 'font', type: 'font/woff2', href, crossorigin: ''}));
