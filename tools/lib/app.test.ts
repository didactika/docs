import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {runInNewContext} from 'node:vm';
import {ICONS, SCREENSHOTS, webAppManifest} from '../../src/lib/app.ts';

const root = join(import.meta.dirname, '..', '..');
const sizeOf = (address: string): string => {
    const data = readFileSync(join(root, 'public', address));
    return `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`;
};

describe('webAppManifest', () => {
    const manifest = webAppManifest({lang: 'es', dir: 'ltr', description: 'Documentación', catalogs: [{dir: 'plugins', name: 'Plugins'}]});

    it('starts in its language and covers the whole site', () => {
        assert.deepEqual([manifest.id, manifest.start_url, manifest.scope, manifest.lang], ['/es/', '/es/', '/', 'es']);
        assert.deepEqual([manifest.name, manifest.short_name, manifest.display], ['Didactika Docs', 'Didactika', 'standalone']);
        assert.equal(manifest.shortcuts[0].url, '/es/plugins/');
    });

    it('declares the size every icon and screenshot has', () => {
        for (const image of [...manifest.icons, ...manifest.screenshots]) {
            assert.equal(sizeOf(image.src), image.sizes, image.src);
        }
        assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
        assert.equal(sizeOf('brand/apple-touch-icon.png'), '180x180');
        assert.equal(ICONS.length, 3);
    });

    it('has the screenshots of both languages that are pictured', () => {
        for (const language of ['en', 'es']) {
            for (const {form, width, height} of SCREENSHOTS) {
                assert.equal(sizeOf(`brand/app/screenshot-${form}-${language}.png`), `${width}x${height}`);
            }
        }
    });
});

/** The service worker with a cache and a network of its own, so its answers can be asked for without a browser. */
function worker(network: (address: string) => Response | undefined) {
    const stores = new Map<string, Map<string, Response>>();
    const listeners = new Map<string, (event: unknown) => void>();
    const open = async (name: string) => {
        const entries = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
        return {
            match: async (address: string) => entries.get(new URL(address, 'https://docs.test').href)?.clone(),
            put: async (address: string, response: Response) => {
                const key = new URL(address, 'https://docs.test').href;
                entries.delete(key);
                entries.set(key, response);
            },
            addAll: async (paths: string[]) => paths.forEach((path) => entries.set(new URL(path, 'https://docs.test').href, new Response(`offline ${path}`))),
            keys: async () => [...entries.keys()],
            delete: async (key: string) => entries.delete(key),
        };
    };
    const self = {location: new URL('https://docs.test/sw.js'), skipWaiting: async () => undefined, clients: {claim: async () => undefined}, addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener)};
    const fetch = async (request: {url: string}) => {
        const response = network(request.url);
        if (!response) {
            throw new TypeError('offline');
        }
        return response;
    };
    const code = `const VERSION = 'now'; const LANGUAGES = ['en', 'es'];\n${readFileSync(join(root, 'src', 'lib', 'worker.js'), 'utf8')}`;
    runInNewContext(code, {self, fetch, URL, caches: {open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name)}});

    const dispatch = async (type: string, fields: object = {}): Promise<Response | undefined> => {
        const pending: Array<Promise<unknown>> = [];
        let answered: Promise<Response> | undefined;
        listeners.get(type)!({...fields, waitUntil: (promise: Promise<unknown>) => pending.push(promise), respondWith: (promise: Promise<Response>) => (answered = promise)});
        const response = await answered;
        await Promise.all(pending);
        return response;
    };
    const get = (path: string, mode = 'navigate') => dispatch('fetch', {request: {url: `https://docs.test${path}`, mode, method: 'GET', headers: new Headers()}});
    return {stores, dispatch, get};
}

describe('the service worker', () => {
    it('answers from the network, and from the copy or the offline page without one', async () => {
        let online = true;
        let version = 1;
        const {dispatch, get} = worker(() => (online ? new Response(`version ${version}`) : undefined));
        await dispatch('install');
        assert.equal(await (await get('/es/plugins/x/'))!.text(), 'version 1');
        version = 2;
        assert.equal(await (await get('/es/plugins/x/'))!.text(), 'version 2');
        online = false;
        assert.equal(await (await get('/es/plugins/x/?mode=dark'))!.text(), 'version 2');
        assert.equal(await (await get('/es/plugins/y/'))!.text(), 'offline /es/offline.html');
        assert.equal(await (await get('/plugins/y/'))!.text(), 'offline /en/offline.html');
    });

    it('keeps a bounded number of pages and removes the caches of another version', async () => {
        const {stores, dispatch, get} = worker(() => new Response('page'));
        stores.set('didactika-docs-documents-before', new Map());
        stores.set('another', new Map());
        await dispatch('install');
        for (let page = 0; page < 90; page++) {
            await get(`/en/${page}/`);
        }
        await dispatch('activate');
        assert.equal(stores.get('didactika-docs-documents-now')!.size, 80);
        assert.ok(!stores.has('didactika-docs-documents-before'));
        assert.ok(stores.has('another'));
    });

    it('takes a hashed file from its copy and leaves the search to the network', async () => {
        let requests = 0;
        const {get} = worker(() => new Response(String(++requests)));
        await get('/_astro/a.abc.css', 'no-cors');
        assert.equal(await (await get('/_astro/a.abc.css', 'no-cors'))!.text(), '1');
        assert.equal(await get('/pagefind/pagefind.js', 'no-cors'), undefined);
    });
});
