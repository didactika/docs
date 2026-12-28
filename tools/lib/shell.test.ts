import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, it} from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const read = (path: string): string => readFileSync(resolve(root, path), 'utf8').replace(/\r\n/g, '\n');
const css = read('src/styles/didactika.css');

describe('the shell of every page', () => {
    it('has one width, declared once and used by the header, the home, the documentation and the foot', () => {
        assert.equal(css.match(/--shell:/g)?.length, 1);
        for (const selector of ['.d-head {', '.d-wrap {', '.d-footer-in {']) {
            const rule = css.slice(css.indexOf(`\n${selector}`), css.indexOf('}', css.indexOf(`\n${selector}`)));
            assert.ok(rule.includes('var(--shell)'), selector);
        }
        assert.ok(css.includes('--edge: max(0px, (100% - var(--shell)) / 2);'));
        assert.doesNotMatch(css, /max-width: 76rem|min\(72rem/);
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
