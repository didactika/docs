/**
 * Reads the documentation of one product from a git clone of its repository.
 *
 * A plugin has one line for `main` (or the default branch) and one for each `MOODLE_*_STABLE` branch. The id of a line comes from `version.php`: the
 * `$plugin->release` ends in `-m<lowest Moodle version the line supports>` (1.1.1-m405), the rule release.yml already enforces.
 * A service or a package has a line for the default branch of the clone, whose id is the major version of its `package.json` (`v1` for
 * 1.4.2) and whose label is the whole version (`v1.4.2`), and one more for each `release/<major>.x` or `v<major>.x` branch that has
 * a `docs/docs.json`. Those lines are complete by themselves and inherit nothing unless docs.json says otherwise.
 * The files of a line are the ones under `docs/` of its branch, or of a working tree given for it. `docs/docs.json`, read from the
 * default branch, describes the product itself.
 *
 * Nothing here decides what is shown: it only reads. The decisions are in resolve.ts.
 *
 * @license GPL-3.0-or-later
 */

import {execFileSync} from 'node:child_process';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import type {Issue, LineInput} from './resolve.ts';

export interface DocsJson {
    kind: 'plugin' | 'package' | 'service';
    slug: string;
    title: Record<string, string>;
    summary: Record<string, string>;
    /** Corrections to what is deduced about the lines, by line id. */
    lines?: Record<string, {extends?: string | null; label?: string}>;
    directory?: {published?: boolean | 'auto'; url?: string | null};
    /** Pages that moved, old page id to new page id. Read from the `docs.json` of each line (see redirects.ts). */
    redirects?: Record<string, string>;
}

export interface SourceLine extends LineInput {
    /** Name of the branch the files come from. */
    branch: string;
    /** `Moodle 4.5 – 5.2`, or the version of the `package.json` (`v1.4.2`) for a service or a package. */
    label: string;
    release: string;
    /** Lowest and highest Moodle version the line supports, as in `$plugin->supported` (405, 502); the major version for a service or a package. */
    low: number;
    high: number;
    /** SPDX identifier of the `package.json` of the line, or null when it has none. */
    license: string | null;
    /** The `redirects` of the `docs.json` of the line, not validated yet. */
    redirects: unknown;
}

export interface SourceProduct {
    /** The default branch of the clone, which describes the product. */
    defaultBranch: string;
    docs: DocsJson | null;
    /** The component of Moodle (`local_delegateaccount`), from the `version.php` of the default branch. */
    component: string | null;
    /** The icon of the plugin (`pix/icon.svg` of the default branch), when it has one. */
    iconSvg: string | null;
    /** When the code of the product last changed, in seconds, on any of its lines. 0 when it is not known. */
    updated: number;
    lines: SourceLine[];
    issues: Issue[];
}

const LINE_BRANCH = /^(?:main|MOODLE_\d+_STABLE)$/;

const MAJOR_BRANCH = /^(?:release\/\d+\.x|v\d+\.x)$/;

const git = (repo: string, args: string[], encoding: 'utf8' | 'latin1' = 'utf8'): string =>
    execFileSync('git', ['-C', repo, ...args], {encoding, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']});

const tryGit = (repo: string, args: string[], encoding: 'utf8' | 'latin1' = 'utf8'): string | undefined => {
    try {
        return git(repo, args, encoding);
    } catch {
        return undefined;
    }
};

/** `405` becomes `4.5`, `503` becomes `5.3`. */
export const moodleVersion = (code: number): string => `${Math.floor(code / 100)}.${code % 100}`;

/** `Moodle 5.3` for a line that supports one version, `Moodle 4.5 – 5.2` for a range. */
export const lineLabel = (low: number, high: number): string =>
    low === high ? `Moodle ${moodleVersion(low)}` : `Moodle ${moodleVersion(low)} – ${moodleVersion(high)}`;

/** Reads the identity of a line from the `version.php` of its branch. */
/** The component of a plugin, from its `version.php`. */
export const readComponent = (php: string): string | null => /\$plugin->component\s*=\s*['"]([^'"]+)['"]/.exec(php)?.[1] ?? null;

export function readVersionPhp(php: string): {id: string; release: string; low: number; high: number} | undefined {
    const release = /\$plugin->release\s*=\s*['"]([^'"]+)['"]/.exec(php)?.[1];
    const id = release ? /-m(\d+)$/.exec(release)?.[1] : undefined;
    const supported = /\$plugin->supported\s*=\s*\[\s*(\d+)\s*,\s*(\d+)\s*\]/.exec(php);
    if (!release || !id || !supported) {
        return undefined;
    }
    return {id: `m${id}`, release, low: Number(supported[1]), high: Number(supported[2])};
}

/** Reads the identity of the line of a service or a package from its `package.json`: `1.4.2` is the line `v1`. */
export function readPackageJson(json: string): {id: string; release: string; low: number; high: number} | undefined {
    let version: unknown;
    try {
        version = (JSON.parse(json) as {version?: unknown}).version;
    } catch {
        return undefined;
    }
    const major = typeof version === 'string' ? /^(\d+)\.\d+\.\d+/.exec(version)?.[1] : undefined;
    if (!major || typeof version !== 'string') {
        return undefined;
    }
    return {id: `v${major}`, release: version, low: Number(major), high: Number(major)};
}

/** The SPDX identifier a `package.json` declares, or null when it declares none. */
export function readLicense(json: string): string | null {
    let license: unknown;
    try {
        license = (JSON.parse(json) as {license?: unknown}).license;
    } catch {
        return null;
    }
    return typeof license === 'string' && license !== 'UNLICENSED' && !license.startsWith('SEE LICENSE') ? license : null;
}

export interface ReadOptions {
    /** Reads a line from another ref than its own branch, to see what is not merged yet: `{main: 'docs/portal-503'}`. */
    refs?: Record<string, string>;
    /** Reads a line from a folder that has it checked out, uncommitted changes included: `{MOODLE_405_STABLE: '../docs-405'}`. */
    worktrees?: Record<string, string>;
}

/** The default branch of a clone: the one `origin` points to, or `main` or `master` in a repository without a remote. */
function defaultBranchOf(repo: string, names: Set<string>): string {
    const head = tryGit(repo, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'])?.trim().replace('refs/remotes/origin/', '');
    return head || (!names.has('main') && names.has('master') ? 'master' : 'main');
}

/**
 * The branches that may be a line, by name, among the local ones and the ones of `origin`; `origin` wins because it is what is
 * published.
 */
function branches(repo: string, overrides: Record<string, string> = {}): {defaultBranch: string; found: Map<string, string>} {
    const refs = git(repo, ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin']).split('\n').filter(Boolean);
    const found = new Map<string, string>();
    for (const ref of refs) {
        const remote = /^refs\/remotes\/origin\/(.+)$/.exec(ref);
        const local = /^refs\/heads\/(.+)$/.exec(ref);
        const name = (remote ?? local)?.[1];
        if (name && name !== 'HEAD' && (remote || !found.has(name))) {
            found.set(name, ref);
        }
    }
    const defaultBranch = defaultBranchOf(repo, new Set(found.keys()));
    const isLine = (name: string): boolean => name === defaultBranch || LINE_BRANCH.test(name) || MAJOR_BRANCH.test(name);
    for (const name of [...found.keys()].filter((candidate) => !isLine(candidate))) {
        found.delete(name);
    }
    for (const [name, ref] of Object.entries(overrides)) {
        if (!isLine(name)) {
            throw new Error(`${name} is not a branch that is a line (the default branch, MOODLE_<version>_STABLE, release/<major>.x or v<major>.x).`);
        }
        if (tryGit(repo, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) === undefined) {
            throw new Error(`${ref}, given for ${name}, is not a ref of ${repo}.`);
        }
        found.set(name, ref);
    }
    return {defaultBranch, found};
}

/** What a line is read from: a git ref, or a folder that holds its working tree. */
interface Origin {
    /** A file by its path in the repository, or undefined when the line does not have it. */
    read(path: string, encoding?: 'utf8' | 'latin1'): string | undefined;
    /** The paths of the files under `docs/`. */
    docs(): string[];
}

const refOrigin = (repo: string, ref: string): Origin => ({
    read: (path, encoding = 'utf8') => tryGit(repo, ['show', `${ref}:${path}`], encoding),
    docs: () => git(repo, ['ls-tree', '-r', '-z', '--name-only', ref, '--', 'docs']).split('\0').filter(Boolean),
});

const worktreeOrigin = (folder: string): Origin => ({
    read: (path, encoding = 'utf8') => (existsSync(join(folder, path)) ? readFileSync(join(folder, path), encoding) : undefined),
    docs: () =>
        readdirSync(join(folder, 'docs'), {recursive: true, withFileTypes: true})
            .filter((entry) => entry.isFile())
            .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
            .sort(),
});

/**
 * The files under `docs/` of a line, by path relative to `docs/`, without `docs.json`. The contracts of a service (`docs/api/`) are files
 * every language shares, so they are read as `_assets/api/` and published for download next to the images.
 */
function filesOf(origin: Origin): Map<string, string> {
    const files = new Map<string, string>();
    for (const name of origin.docs()) {
        const inDocs = name.slice('docs/'.length);
        const path = inDocs.startsWith('api/') ? `_assets/${inDocs}` : inDocs;
        if (path === 'docs.json') {
            continue;
        }
        // Binary files are kept as Latin-1 text, which is lossless, and written back the same way.
        const binary = !/\.(?:md|mdx|svg|txt|json|csv|puml|ya?ml)$/.test(path);
        files.set(path, origin.read(name, binary ? 'latin1' : 'utf8')!);
    }
    return files;
}

/** Reads the product documented by the repository in `repo`. */
export function readProduct(repo: string, options: ReadOptions = {}): SourceProduct {
    const issues: Issue[] = [];
    const {defaultBranch, found} = branches(repo, options.refs);
    const worktrees = new Map(Object.entries(options.worktrees ?? {}));
    for (const [branch, folder] of worktrees) {
        if (!found.has(branch)) {
            throw new Error(`${branch}, given a working tree, is not a branch of ${repo} that is a line.`);
        }
        if (!existsSync(join(folder, 'docs'))) {
            throw new Error(`${folder}, given as the working tree of ${branch}, has no docs/ folder.`);
        }
    }
    const originOf = (branch: string, ref: string): Origin => (worktrees.has(branch) ? worktreeOrigin(worktrees.get(branch)!) : refOrigin(repo, ref));
    const defaultRef = found.get(defaultBranch);
    const main = defaultRef ? originOf(defaultBranch, defaultRef) : undefined;
    const docsRaw = main?.read('docs/docs.json');
    const docs = docsRaw ? (JSON.parse(docsRaw) as DocsJson) : null;

    const versioned = docs !== null && docs.kind !== 'plugin';
    const relevant = [...found].filter(([branch, ref]) =>
        branch === defaultBranch ||
        (versioned
            ? MAJOR_BRANCH.test(branch) && originOf(branch, ref).read('docs/docs.json') !== undefined
            : LINE_BRANCH.test(branch)),
    );
    // The default branch goes first, so it is the one that keeps its line when another branch is of the same major version.
    relevant.sort(([a], [b]) => Number(b === defaultBranch) - Number(a === defaultBranch));
    const lines: SourceLine[] = [];
    for (const [branch, ref] of relevant) {
        const origin = originOf(branch, ref);
        const manifest = versioned ? origin.read('package.json') : undefined;
        const php = versioned ? undefined : origin.read('version.php');
        const identity = versioned ? (manifest ? readPackageJson(manifest) : undefined) : php ? readVersionPhp(php) : undefined;
        if (!identity) {
            const message = versioned
                ? `${branch} has no package.json with a version X.Y.Z. It is not a line.`
                : `${branch} has no version.php with a $plugin->release ending in -m<version> and a $plugin->supported range. It is not a line.`;
            issues.push({level: 'warning', code: 'no-line', line: branch, path: versioned ? 'package.json' : 'version.php', message});
            continue;
        }
        const twin = lines.find((line) => line.id === identity.id);
        if (twin) {
            const level = versioned && twin.branch === defaultBranch ? 'warning' : 'error';
            issues.push({level, code: 'duplicate-line', line: branch, path: versioned ? 'package.json' : 'version.php', message: `${branch} and ${twin.branch} are both the line ${identity.id}.`});
            continue;
        }
        let redirects: unknown;
        try {
            redirects = (JSON.parse(origin.read('docs/docs.json') ?? '{}') as DocsJson).redirects;
        } catch {
            issues.push({level: 'error', code: 'invalid-docs-json', line: branch, path: 'docs/docs.json', message: `The docs/docs.json of ${branch} is not valid JSON.`});
        }
        lines.push({
            id: identity.id,
            extends: null,
            files: filesOf(origin),
            redirects,
            branch,
            label: docs?.lines?.[identity.id]?.label ?? (versioned ? `v${identity.release}` : lineLabel(identity.low, identity.high)),
            release: identity.release,
            low: identity.low,
            high: identity.high,
            license: readLicense(origin.read('package.json') ?? ''),
        });
    }

    // The oldest line is the base; each line of a plugin inherits from the one before it unless docs.json says otherwise.
    lines.sort((a, b) => a.low - b.low || a.high - b.high);
    lines.forEach((line, index) => {
        const declared = docs?.lines?.[line.id];
        line.extends = declared && 'extends' in declared ? (declared.extends ?? null) : versioned || index === 0 ? null : lines[index - 1].id;
    });

    const defaultPhp = main?.read('version.php');
    const iconSvg = main?.read('pix/icon.svg') ?? null;

    const updated = Math.max(0, ...relevant.map(([, ref]) => ref).map((ref) => Number(tryGit(repo, ['log', '-1', '--format=%ct', ref])?.trim()) || 0));

    return {defaultBranch, docs, component: defaultPhp ? readComponent(defaultPhp) : null, iconSvg, updated, lines, issues};
}
