import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {describe, it} from 'node:test';
import {accentCss} from '../../src/lib/accent.ts';
import {organisationOfRepo, parseOrganizations} from './organizations.ts';

const entry = {login: 'demoorg', name: 'Demo', url: 'https://github.com/demoorg', logo: '/brand/demo.png', summary: {en: 'A demo.', es: 'Una demo.'}, accent: {light: '#B34300', dark: '#FF7021'}};
const parse = (entries: unknown, files: string[] = ['/brand/demo.png', '/brand/demo-mark.png']) =>
    parseOrganizations(JSON.stringify(entries), {languages: ['en', 'es'], exists: (address) => files.includes(address)});

describe('organizations.json', () => {
    it('reads an organization and finds the mark next to its logo', () => {
        assert.deepEqual(parse([entry]), [{...entry, mark: '/brand/demo-mark.png'}]);
    });

    it('says everything that is wrong, naming the organization', () => {
        const wrong = {...entry, url: 'github.com/demoorg', summary: {en: 'A demo.'}, accent: {light: 'orange', dark: '#FF7021'}};
        assert.throws(() => parse([wrong], ['/brand/demo.png']), (error: Error) => {
            for (const text of ['demoorg: "url"', 'public/brand/demo-mark.png does not exist', '"summary.es" is required', '"accent.light"']) {
                assert.ok(error.message.includes(text), text);
            }
            return true;
        });
    });

    it('does not list the host, nor an organization twice', () => {
        assert.throws(() => parse([{...entry, login: 'Didactika'}]), /is the host of the portal/);
        assert.throws(() => parse([entry, entry]), /is listed twice/);
    });

    it('fails on what is not a list of JSON', () => {
        assert.throws(() => parse({}), /must be a list/);
        assert.throws(() => parseOrganizations('[', {languages: [], exists: () => true}), /is not valid JSON/);
    });
});

describe('the owner of a product', () => {
    const organizations = parse([entry]);

    it('is Didactika or a listed organization', () => {
        assert.equal(organisationOfRepo('didactika/moodle-local_x', organizations), null);
        assert.equal(organisationOfRepo('DemoOrg/core', organizations)?.name, 'Demo');
    });

    it('fails for any other owner', () => {
        assert.throws(() => organisationOfRepo('someone/else', organizations), /neither didactika nor an organization/);
    });
});

/** Contrast ratio of WCAG between two colors given as channels from 0 to 255. */
function contrast(a: number[], b: number[]): number {
    const luminance = (color: number[]): number => {
        const [r, g, blue] = color.map((channel) => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
    };
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
}
const rgb = (hex: string): number[] => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const mix = (color: string, share: number, other: string): number[] => rgb(color).map((channel, i) => channel * share + rgb(other)[i] * (1 - share));

describe('the organizations of the portal', () => {
    const root = resolve(import.meta.dirname, '..', '..');
    const organizations = parseOrganizations(readFileSync(join(root, 'organizations.json'), 'utf8'), {languages: ['en', 'es'], exists: (address) => existsSync(join(root, 'public', address))});

    it('have accents that reach AA on every background of both themes', () => {
        for (const {login, accent} of organizations) {
            const light = [rgb('#ffffff'), rgb('#f8fafc'), rgb('#f1f5f9'), mix(accent.light, 0.1, '#ffffff')];
            const dark = [rgb('#0a1113'), rgb('#0f191c'), rgb('#15222a'), mix(accent.dark, 0.16, '#0f191c')];
            for (const background of light) {
                assert.ok(contrast(rgb(accent.light), background) >= 4.5, `${login} light on ${background}`);
            }
            for (const background of dark) {
                assert.ok(contrast(rgb(accent.dark), background) >= 4.5, `${login} dark on ${background}`);
            }
            assert.ok(contrast(rgb('#ffffff'), rgb(accent.light)) >= 4.5, `${login} text on the light accent`);
            assert.ok(contrast(mix(accent.dark, 0.15, '#000000'), rgb(accent.dark)) >= 4.5, `${login} text on the dark accent`);
        }
    });

    it('take their accent on the root that names them', () => {
        const css = accentCss(organizations[0]);
        assert.ok(css.startsWith(`:root[data-organization='${organizations[0].login}']{--accent:${organizations[0].accent.light};`));
        assert.ok(css.includes(`[data-theme='dark']{--accent:${organizations[0].accent.dark};`));
    });
});
