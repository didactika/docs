/**
 * The value of `DOCS_WORKTREES`, the option to preview documentation that is not committed yet: comma-separated
 * `owner/repo:branch=folder`.
 *
 * @license GPL-3.0-or-later
 */

import {resolve} from 'node:path';

const ENTRY = /^([^:=]+\/[^:=]+):([^:=]+)=(.+)$/;

/** The folder of each branch given, by repository. It is refused in CI, where the site that gets published is built. */
export function parseWorktrees(value: string | undefined, context: {ci: boolean; repos: string[]}): Record<string, Record<string, string>> {
    const found: Record<string, Record<string, string>> = {};
    if (!value) {
        return found;
    }
    if (context.ci) {
        throw new Error('DOCS_WORKTREES is for a preview on your machine; it cannot be used when CI is set.');
    }
    for (const entry of value.split(',')) {
        const match = ENTRY.exec(entry.trim());
        if (!match) {
            throw new Error(`DOCS_WORKTREES: "${entry}" is not owner/repo:branch=folder.`);
        }
        const [, repo, branch, folder] = match;
        if (!context.repos.includes(repo)) {
            throw new Error(`DOCS_WORKTREES: ${repo} is not in the manifest.`);
        }
        (found[repo] ??= {})[branch] = resolve(folder);
    }
    return found;
}
