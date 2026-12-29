/**
 * The page the service worker shows, without a connection, for a page the reader has not visited: `/es/offline.html`. It asks for nothing
 * else, so it is whole on its own.
 *
 * @license GPL-3.0-or-later
 */

import type {APIRoute} from 'astro';
import {FRAME} from '../../lib/app';
import {site, t} from '../../lib/site';

export function getStaticPaths() {
    return site().languages.map((language) => ({params: {lang: language.code}, props: {dir: language.dir}}));
}

export const GET: APIRoute = ({params, props}) => {
    const lang = params.lang!;
    const html = `<!doctype html>
<html lang="${lang}" dir="${props.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="${FRAME.light}">
<title>${t(lang, 'offlineTitle')}</title>
<style>
:root { color-scheme: light; --bg: #f8fafc; --ink: #0f172a; --muted: #475569; --accent: #0f766e; --on: #fff; }
:root[data-theme='dark'] { color-scheme: dark; --bg: #0a1113; --ink: #e8f1f2; --muted: #93a8ad; --accent: #2dd4bf; --on: #042f2e; }
body { box-sizing: border-box; min-height: 100vh; min-height: 100dvh; margin: 0; padding: env(safe-area-inset-top) 1.25rem env(safe-area-inset-bottom);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.9rem; background: var(--bg); color: var(--ink);
    font-family: system-ui, sans-serif; text-align: center; }
h1 { margin: 0; font-size: 1.6rem; }
p { max-width: 30rem; margin: 0; color: var(--muted); line-height: 1.6; }
a { color: var(--accent); }
a.main { padding: 0.55rem 1.2rem; border-radius: 10px; background: var(--accent); color: var(--on); font-weight: 600; text-decoration: none; }
</style>
<script>
var theme = null;
try { theme = localStorage.getItem('starlight-theme'); } catch (error) {}
if (theme !== 'light' && theme !== 'dark') { theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
document.documentElement.dataset.theme = theme;
if (theme === 'dark') { document.querySelector('meta[name="theme-color"]').content = '${FRAME.dark}'; }
</script>
</head>
<body>
<h1>${t(lang, 'offlineTitle')}</h1>
<p>${t(lang, 'offlineText')}</p>
<a class="main" href="">${t(lang, 'offlineRetry')}</a>
<a href="/${lang}/">${t(lang, 'offlineHome')}</a>
</body>
</html>`;
    return new Response(html, {headers: {'Content-Type': 'text/html; charset=utf-8'}});
};
