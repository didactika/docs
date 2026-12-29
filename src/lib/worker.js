/**
 * The service worker of the site. src/pages/sw.js.ts serves it at /sw.js with the VERSION of its caches and the LANGUAGES of the site in
 * front of it.
 *
 * A page always comes from the network when there is one, so nobody is left on an old version of the documentation; the copy of a visited
 * page is for when there is none. Files whose name carries a hash never change, so their copy is used first. Every cache has a limit.
 *
 * @license GPL-3.0-or-later
 */

/* global VERSION, LANGUAGES */

const FAMILY = 'didactika-docs-';
const STORES = {
    offline: {name: `${FAMILY}offline-${VERSION}`},
    documents: {name: `${FAMILY}documents-${VERSION}`, limit: 80},
    hashed: {name: `${FAMILY}hashed-${VERSION}`, limit: 120},
    files: {name: `${FAMILY}files-${VERSION}`, limit: 100},
};
const LARGEST = 3 * 1024 * 1024;

const offlinePage = (lang) => `/${lang}/offline.html`;
const languageOf = (pathname) => LANGUAGES.find((code) => pathname === `/${code}` || pathname.startsWith(`/${code}/`)) ?? 'en';
const ours = (url) => url.origin === self.location.origin && url.pathname !== '/sw.js' && !url.pathname.startsWith('/pagefind/');
const addressOf = (url) => `${url.origin}${url.pathname}`;
const storeOf = (url, document) => (document ? STORES.documents : url.pathname.startsWith('/_astro/') ? STORES.hashed : STORES.files);

async function read(store, address) {
    return (await caches.open(store.name)).match(address, {ignoreVary: true});
}

async function write(store, address, response) {
    if (!response.ok || response.redirected || Number(response.headers.get('content-length') ?? 0) > LARGEST) {
        return;
    }
    const cache = await caches.open(store.name);
    await cache.put(address, response);
    const stored = await cache.keys();
    for (const oldest of stored.slice(0, Math.max(0, stored.length - store.limit))) {
        await cache.delete(oldest);
    }
}

async function networkFirst(event, store, fallback) {
    const url = new URL(event.request.url);
    try {
        const response = await fetch(event.request, {cache: 'no-cache'});
        event.waitUntil(write(store, addressOf(url), response.clone()));
        return response;
    } catch (error) {
        const copy = (await read(store, addressOf(url))) ?? (await fallback?.(url));
        if (copy) {
            return copy;
        }
        throw error;
    }
}

async function cacheFirst(event, store) {
    const address = addressOf(new URL(event.request.url));
    const copy = await read(store, address);
    if (copy) {
        return copy;
    }
    const response = await fetch(event.request);
    event.waitUntil(write(store, address, response.clone()));
    return response;
}

const answer = (event) => {
    const url = new URL(event.request.url);
    if (event.request.mode === 'navigate') {
        return networkFirst(event, STORES.documents, ({pathname}) => read(STORES.offline, offlinePage(languageOf(pathname))));
    }
    const store = storeOf(url, false);
    return store === STORES.hashed ? cacheFirst(event, store) : networkFirst(event, store);
};

/** What a page loaded before the worker was there to see it: the page itself first, then its files. */
async function store(addresses) {
    for (const [index, raw] of addresses.entries()) {
        const url = new URL(raw, self.location.origin);
        const target = storeOf(url, index === 0);
        if (ours(url) && !(await read(target, addressOf(url)))) {
            await fetch(url)
                .then((response) => write(target, addressOf(url), response))
                .catch(() => undefined);
        }
    }
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(STORES.offline.name)
            .then((cache) => cache.addAll(LANGUAGES.map(offlinePage)))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener('activate', (event) => {
    const current = Object.values(STORES).map((entry) => entry.name);
    event.waitUntil(
        caches
            .keys()
            .then((names) => Promise.all(names.filter((name) => name.startsWith(FAMILY) && !current.includes(name)).map((name) => caches.delete(name))))
            .then(() => self.clients.claim()),
    );
});

self.addEventListener('fetch', (event) => {
    const {request} = event;
    if (request.method === 'GET' && !request.headers.has('range') && ours(new URL(request.url))) {
        event.respondWith(answer(event));
    }
});

self.addEventListener('message', (event) => {
    if (Array.isArray(event.data?.store)) {
        event.waitUntil(store(event.data.store));
    }
});
