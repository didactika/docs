/**
 * The service worker (src/lib/worker.js) at `/sw.js`. The version of its caches changes with its code and with the texts of the page it
 * shows without a connection, so an old cache does not outlive them.
 *
 * @license GPL-3.0-or-later
 */

import {createHash} from 'node:crypto';
import type {APIRoute} from 'astro';
import {site, t} from '../lib/site';
import worker from '../lib/worker.js?raw';

export const GET: APIRoute = () => {
    const languages = site().languages.map((language) => language.code);
    const texts = languages.map((lang) => ['offlineTitle', 'offlineText', 'offlineRetry', 'offlineHome'].map((key) => t(lang, key)).join());
    const version = createHash('sha256').update(worker).update(texts.join()).digest('hex').slice(0, 8);
    const head = `const VERSION = '${version}';\nconst LANGUAGES = ${JSON.stringify(languages)};\n`;
    return new Response(head + worker, {headers: {'Content-Type': 'text/javascript; charset=utf-8'}});
};
