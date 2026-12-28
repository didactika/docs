import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {after, before, describe, it} from 'node:test';
import {lineLabel, moodleVersion, readComponent, readLicense, readPackageJson, readProduct, readVersionPhp} from './source.ts';

const versionPhp = (release: string, low: number, high: number): string =>
    `<?php\n$plugin->version = 2026110700;\n$plugin->release   = '${release}';\n$plugin->supported = [${low}, ${high}];\n`;

describe('version.php', () => {
    it('reads the line, the release and the supported range', () => {
        assert.deepEqual(readVersionPhp(versionPhp('1.1.1-m405', 405, 502)), {id: 'm405', release: '1.1.1-m405', low: 405, high: 502});
    });

    it('is not a line without the -m suffix or the range', () => {
        assert.equal(readVersionPhp(versionPhp('1.1.1', 405, 502)), undefined);
        assert.equal(readVersionPhp("<?php\n$plugin->release = '1.0.0-m405';\n"), undefined);
    });

    it('reads the component of the plugin', () => {
        assert.equal(readComponent("<?php\n$plugin->component = 'local_demo';\n"), 'local_demo');
        assert.equal(readComponent('<?php\n'), null);
    });

    it('writes the label of a line', () => {
        assert.equal(moodleVersion(405), '4.5');
        assert.equal(lineLabel(405, 502), 'Moodle 4.5 – 5.2');
        assert.equal(lineLabel(503, 503), 'Moodle 5.3');
    });
});

describe('a repository with two lines', () => {
    let repo: string;
    const git = (...args: string[]): string => execFileSync('git', ['-C', repo, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
    const write = (path: string, content: string | Buffer): void => {
        mkdirSync(dirname(join(repo, path)), {recursive: true});
        writeFileSync(join(repo, path), content);
    };

    before(() => {
        repo = mkdtempSync(join(tmpdir(), 'docs-source-'));
        git('init', '-q', '-b', 'MOODLE_405_STABLE');
        git('config', 'user.name', 'Test');
        git('config', 'user.email', 'test@example.com');
        write('version.php', versionPhp('1.1.1-m405', 405, 502));
        write('docs/en/index.md', '---\ntitle: Home\n---\n');
        write('docs/es/index.md', '---\ntitle: Inicio\n---\n');
        write('docs/_assets/shot.png', Buffer.from('89504e470d0a1a0a00ff', 'hex'));
        git('add', '-A');
        git('commit', '-q', '-m', 'base');
        git('checkout', '-q', '-b', 'main');
        write('version.php', versionPhp('1.1.1-m503', 503, 503));
        write('docs/docs.json', JSON.stringify({kind: 'plugin', slug: 'local-demo', title: {en: 'Demo', es: 'Demo'}, summary: {en: 'A demo.', es: 'Una demo.'}}));
        write('docs/en/guides/new.md', '---\ntitle: New\n---\n');
        git('add', '-A');
        git('commit', '-q', '-m', 'next');
        git('checkout', '-q', '-b', 'feature/something');
        write('version.php', '<?php\n');
        git('add', '-A');
        git('commit', '-q', '-m', 'not a line');
        git('checkout', '-q', 'main');
    });

    after(() => rmSync(repo, {recursive: true, force: true}));

    it('finds the lines of main and of the stable branches only, oldest first', () => {
        const product = readProduct(repo);
        assert.deepEqual(product.lines.map((line) => [line.id, line.branch, line.extends]), [['m405', 'MOODLE_405_STABLE', null], ['m503', 'main', 'm405']]);
        assert.deepEqual(product.lines.map((line) => line.label), ['Moodle 4.5 – 5.2', 'Moodle 5.3']);
        assert.deepEqual(product.issues, []);
    });

    it('reads docs.json from the default branch and does not treat it as a page', () => {
        const product = readProduct(repo);
        assert.equal(product.docs?.slug, 'local-demo');
        assert.ok(![...product.lines[1].files.keys()].includes('docs.json'));
    });

    it('reads the files of each line from its own branch', () => {
        const [base, next] = readProduct(repo).lines;
        assert.deepEqual([...base.files.keys()].sort(), ['_assets/shot.png', 'en/index.md', 'es/index.md']);
        assert.ok(next.files.has('en/guides/new.md'));
        assert.ok(!base.files.has('en/guides/new.md'));
    });

    it('reads a line from another ref, to preview what is not merged yet', () => {
        git('checkout', '-q', '-b', 'preview', 'main');
        write('docs/en/index.md', '---\ntitle: Preview\n---\n');
        git('add', '-A');
        git('commit', '-q', '-m', 'preview');
        git('checkout', '-q', 'main');
        const preview = readProduct(repo, {refs: {main: 'preview'}});
        assert.equal(preview.lines[1].branch, 'main');
        assert.ok(preview.lines[1].files.get('en/index.md')!.includes('Preview'));
        assert.ok(!readProduct(repo).lines[1].files.get('en/index.md')!.includes('Preview'));
        assert.throws(() => readProduct(repo, {refs: {main: 'does-not-exist'}}), /is not a ref/);
        assert.throws(() => readProduct(repo, {refs: {feature: 'preview'}}), /is not a branch that is a line/);
    });

    it('keeps a binary asset byte for byte', () => {
        const asset = readProduct(repo).lines[0].files.get('_assets/shot.png')!;
        assert.equal(Buffer.from(asset, 'latin1').toString('hex'), '89504e470d0a1a0a00ff');
    });
});

describe('package.json', () => {
    it('reads the line of a service or a package from its major version', () => {
        assert.deepEqual(readPackageJson('{"name": "demo-service", "version": "1.4.2"}'), {id: 'v1', release: '1.4.2', low: 1, high: 1});
    });

    it('is not a line without a version X.Y.Z', () => {
        assert.equal(readPackageJson('{"name": "demo-service"}'), undefined);
        assert.equal(readPackageJson('{"version": "next"}'), undefined);
        assert.equal(readPackageJson('not json'), undefined);
    });
});

describe('the license of a package', () => {
    it('is the SPDX identifier of its package.json', () => {
        assert.equal(readLicense('{"license": "MIT"}'), 'MIT');
        assert.equal(readLicense('{"license": "(MIT OR Apache-2.0)"}'), '(MIT OR Apache-2.0)');
    });

    it('is unknown when the package declares none', () => {
        for (const json of ['{}', '{"license": "UNLICENSED"}', '{"license": "SEE LICENSE IN LICENSE"}', 'not json']) {
            assert.equal(readLicense(json), null, json);
        }
    });
});

describe('a package whose default branch is master', () => {
    let origin: string;
    let repo: string;
    const git = (folder: string, ...args: string[]): string => execFileSync('git', ['-C', folder, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
    const write = (path: string, content: string): void => {
        mkdirSync(dirname(join(origin, path)), {recursive: true});
        writeFileSync(join(origin, path), content);
    };
    const commit = (version: string, docs: boolean): void => {
        write('package.json', JSON.stringify({name: '@demo/core', version, license: 'MIT'}));
        if (docs) {
            write('docs/docs.json', JSON.stringify({kind: 'package', slug: 'demo-core', title: {en: 'Core'}, summary: {en: 'A core.'}}));
            write('docs/en/index.md', `---\ntitle: ${version}\n---\n`);
        }
        git(origin, 'add', '-A');
        git(origin, 'commit', '-q', '--allow-empty', '-m', version);
    };

    before(() => {
        origin = mkdtempSync(join(tmpdir(), 'docs-master-'));
        git(origin, 'init', '-q', '-b', 'master');
        git(origin, 'config', 'user.name', 'Test');
        git(origin, 'config', 'user.email', 'test@example.com');
        commit('1.0.0', false);
        git(origin, 'branch', 'release/1.x');
        commit('2.0.0', true);
        git(origin, 'branch', 'v2.x');
        git(origin, 'branch', 'release/2.x');
        git(origin, 'checkout', '-q', '-b', 'release/3.x');
        rmSync(join(origin, 'docs'), {recursive: true});
        commit('3.0.0', false);
        git(origin, 'checkout', '-q', '-b', 'v4.x', 'master');
        commit('4.0.0', true);
        git(origin, 'checkout', '-q', '-b', 'feature/other', 'master');
        commit('5.0.0', true);
        git(origin, 'checkout', '-q', 'master');
        repo = `${origin}-clone`;
        execFileSync('git', ['clone', '-q', origin, repo]);
        git(repo, 'checkout', '-q', '-b', 'local-work');
    });

    after(() => {
        rmSync(origin, {recursive: true, force: true});
        rmSync(repo, {recursive: true, force: true});
    });

    it('describes the product from the default branch of the clone, whatever is checked out', () => {
        const product = readProduct(repo);
        assert.equal(product.defaultBranch, 'master');
        assert.equal(product.docs?.slug, 'demo-core');
    });

    it('reads a repository without a remote from master when it has no main', () => {
        assert.equal(readProduct(origin).defaultBranch, 'master');
    });

    it('adds the major branches that have docs, each complete by itself, and warns about a second line of the default major', () => {
        const product = readProduct(repo);
        assert.deepEqual(product.lines.map((line) => [line.id, line.branch, line.license, line.extends]), [['v2', 'master', 'MIT', null], ['v4', 'v4.x', 'MIT', null]]);
        assert.deepEqual(product.issues.map((issue) => [issue.level, issue.code, issue.line]).sort(), [['warning', 'duplicate-line', 'release/2.x'], ['warning', 'duplicate-line', 'v2.x']]);
    });
});

describe('the repository of a service', () => {
    let repo: string;
    const git = (...args: string[]): string => execFileSync('git', ['-C', repo, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
    const write = (path: string, content: string | Buffer): void => {
        mkdirSync(dirname(join(repo, path)), {recursive: true});
        writeFileSync(join(repo, path), content);
    };

    before(() => {
        repo = mkdtempSync(join(tmpdir(), 'docs-service-'));
        git('init', '-q', '-b', 'main');
        git('config', 'user.name', 'Test');
        git('config', 'user.email', 'test@example.com');
        write('package.json', JSON.stringify({name: 'demo-service', version: '1.0.0'}));
        write('docs/docs.json', JSON.stringify({kind: 'service', slug: 'demo-service', title: {en: 'Demo', es: 'Demo'}, summary: {en: 'A demo.', es: 'Una demo.'}}));
        write('docs/en/index.md', '---\ntitle: Home\n---\n');
        write('docs/es/index.md', '---\ntitle: Inicio\n---\n');
        write('docs/api/openapi.yaml', 'openapi: 3.1.0\n');
        git('add', '-A');
        git('commit', '-q', '-m', 'service');
        git('checkout', '-q', '-b', 'MOODLE_405_STABLE');
        git('checkout', '-q', 'main');
    });

    after(() => rmSync(repo, {recursive: true, force: true}));

    it('has one line, main, numbered by the major version and labelled with the whole version', () => {
        const product = readProduct(repo);
        assert.deepEqual(product.lines.map((line) => [line.id, line.branch, line.label, line.release, line.extends]), [['v1', 'main', 'v1.0.0', '1.0.0', null]]);
        assert.deepEqual(product.issues, []);
    });

    it('publishes the contracts of docs/api as files every language shares', () => {
        const files = readProduct(repo).lines[0].files;
        assert.equal(files.get('_assets/api/openapi.yaml'), 'openapi: 3.1.0\n');
        assert.ok(!files.has('api/openapi.yaml'));
    });
});

describe('a line read from its working tree', () => {
    let repo: string;
    let tree: string;
    const write = (root: string, path: string, content: string): void => {
        mkdirSync(dirname(join(root, path)), {recursive: true});
        writeFileSync(join(root, path), content);
    };

    before(() => {
        repo = mkdtempSync(join(tmpdir(), 'docs-source-'));
        tree = mkdtempSync(join(tmpdir(), 'docs-tree-'));
        const git = (...args: string[]): string => execFileSync('git', ['-C', repo, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
        git('init', '-q', '-b', 'main');
        git('config', 'user.name', 'Test');
        git('config', 'user.email', 'test@example.com');
        write(repo, 'version.php', versionPhp('1.0.0-m503', 503, 503));
        write(repo, 'docs/docs.json', JSON.stringify({kind: 'plugin', slug: 'local-demo'}));
        write(repo, 'docs/en/index.md', 'committed');
        git('add', '-A');
        git('commit', '-q', '-m', 'base');
        write(tree, 'version.php', versionPhp('1.0.1-m503', 503, 503));
        write(tree, 'docs/docs.json', JSON.stringify({kind: 'plugin', slug: 'local-demo', redirects: {old: 'index'}}));
        write(tree, 'docs/en/index.md', 'not committed');
        write(tree, 'docs/en/guides/new.md', 'new');
    });

    after(() => {
        rmSync(repo, {recursive: true, force: true});
        rmSync(tree, {recursive: true, force: true});
    });

    it('takes the files, the release and the redirects from the folder', () => {
        const [line] = readProduct(repo, {worktrees: {main: tree}}).lines;
        assert.deepEqual([...line.files], [['en/guides/new.md', 'new'], ['en/index.md', 'not committed']]);
        assert.equal(line.release, '1.0.1-m503');
        assert.deepEqual(line.redirects, {old: 'index'});
    });

    it('reads the branch when no folder is given', () => {
        assert.equal(readProduct(repo).lines[0].files.get('en/index.md'), 'committed');
    });

    it('refuses a branch that is not a line and a folder without docs/', () => {
        assert.throws(() => readProduct(repo, {worktrees: {other: tree}}), /not a branch/);
        assert.throws(() => readProduct(repo, {worktrees: {main: join(tree, 'docs')}}), /no docs/);
    });
});
