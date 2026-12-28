/**
 * The organizations associated with Didactika (organizations.json) and the ownership of a product: it belongs to the organization that
 * owns its repository. Didactika is the host of the portal and is not listed.
 *
 * Pure functions: the caller reads the file and says which files of `public/` exist, so they are tested with plain data.
 *
 * @license GPL-3.0-or-later
 */

import type {OrganisationData} from '../../types/organization.ts';

export const HOST = 'didactika';

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/;
const COLOUR = /^#[0-9A-Fa-f]{6}$/;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

const isWebAddress = (value: unknown): boolean => typeof value === 'string' && URL.canParse(value) && new URL(value).protocol === 'https:';

export interface ParseOptions {
    /** The languages every summary must have. */
    languages: string[];
    /** Whether a file exists under `public/`, by its address (`/brand/x.png`). */
    exists: (address: string) => boolean;
}

/** Reads and validates organizations.json, and fails with everything that is wrong in it. */
export function parseOrganizations(json: string, options: ParseOptions): OrganisationData[] {
    let entries: unknown;
    try {
        entries = JSON.parse(json);
    } catch (error) {
        throw new Error(`organizations.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!Array.isArray(entries)) {
        throw new Error('organizations.json must be a list of organizations.');
    }

    const problems: string[] = [];
    const seen = new Set<string>();
    const organizations = entries.map((entry, index): OrganisationData => {
        const data = record(entry);
        const login = typeof data.login === 'string' ? data.login : '';
        const where = login || `entry ${index + 1}`;
        const problem = (text: string): void => void problems.push(`${where}: ${text}`);

        if (!LOGIN.test(login)) {
            problem('"login" must be the login of an organization on GitHub.');
        } else if (login.toLowerCase() === HOST) {
            problem(`${HOST} is the host of the portal and is not listed.`);
        } else if (seen.has(login.toLowerCase())) {
            problem('is listed twice.');
        }
        seen.add(login.toLowerCase());
        if (typeof data.name !== 'string' || !data.name.trim()) {
            problem('"name" is required.');
        }
        if (!isWebAddress(data.url)) {
            problem('"url" must be an https address.');
        }

        const logo = typeof data.logo === 'string' ? data.logo : '';
        const mark = logo.replace(/\.png$/, '-mark.png');
        if (!/^\/brand\/[\w.-]+\.png$/.test(logo)) {
            problem('"logo" must be a PNG of public/brand/, as "/brand/name.png".');
        } else {
            for (const file of [logo, mark]) {
                if (!options.exists(file)) {
                    problem(`public${file} does not exist.`);
                }
            }
        }

        const summary = record(data.summary);
        for (const language of options.languages) {
            const text = summary[language];
            if (typeof text !== 'string' || !text.trim()) {
                problem(`"summary.${language}" is required.`);
            }
        }
        const accent = record(data.accent);
        for (const theme of ['light', 'dark']) {
            const color = accent[theme];
            if (typeof color !== 'string' || !COLOUR.test(color)) {
                problem(`"accent.${theme}" must be a color as #RRGGBB.`);
            }
        }

        return {...(data as unknown as OrganisationData), mark};
    });

    if (problems.length > 0) {
        throw new Error(`organizations.json is not valid:\n${problems.map((text) => `  - ${text}`).join('\n')}`);
    }
    return organizations;
}

/** The organization a repository belongs to: null for the host, and an error for an owner that is neither the host nor listed. */
export function organisationOfRepo(repo: string, organizations: OrganisationData[]): OrganisationData | null {
    const owner = repo.split('/')[0].toLowerCase();
    if (owner === HOST) {
        return null;
    }
    const found = organizations.find((organization) => organization.login.toLowerCase() === owner);
    if (!found) {
        throw new Error(`${repo} belongs to ${repo.split('/')[0]}, which is neither ${HOST} nor an organization of organizations.json.`);
    }
    return found;
}
