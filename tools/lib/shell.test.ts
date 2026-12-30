import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, it} from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(resolve(root, path), 'utf8').replace(/\r\n/g, '\n');
const css = read('src/styles/didactika.css');

describe('the shell of every page', () => {
    const rule = (selector: string): string => css.slice(css.indexOf(`\n${selector}`), css.indexOf('}', css.indexOf(`\n${selector}`)));

    it('has one width, declared once and used by the home, the lists and their foot', () => {
        assert.equal(css.match(/--shell:/g)?.length, 1);
        for (const selector of ['.d-wrap {', '.d-footer-in {']) {
            assert.ok(rule(selector).includes('var(--shell)'), selector);
        }
        assert.doesNotMatch(css, /max-width: 76rem|min\(72rem/);
    });

    it('spans the window with the header and with the navigation and the foot of a page of the documentation', () => {
        assert.ok(rule('.d-head {').includes('width: 100%;'));
        assert.doesNotMatch(rule('.d-head {'), /max-width|margin-inline/);
        assert.ok(css.includes(':root[data-has-sidebar] .d-footer-in { max-width: none; }'));
        assert.ok(css.includes('grid-template-columns: var(--sl-sidebar-width) minmax(0, 1fr);'));
    });

    it('puts the foot of a page of the documentation outside its frame, so it spans the window', () => {
        const frame = read('src/components/PageFrame.astro');
        assert.ok(frame.indexOf('<ProjectFoot') > frame.indexOf('</Default>'));
        assert.doesNotMatch(read('src/components/ProjectFoot.astro') + css, /d-foot-overlap/);
    });

    it('has no section to pick a version on the home', () => {
        for (const path of ['src/pages/[lang]/index.astro', 'src/i18n/en.json', 'src/i18n/es.json']) {
            assert.doesNotMatch(read(path), /versionsTitle|versionsText|d-band/, path);
        }
        assert.doesNotMatch(css, /d-band/);
    });
});
