/**
 * The tokens of color of the pages of an associated product: the accent of its organization in both themes, and what derives from it,
 * set on the root that carries `data-organization`.
 *
 * @license GPL-3.0-or-later
 */

import type {Organization} from '../../types/organization.ts';

/** The style sheet that gives the accent of an organization to a page whose root is `data-organization="<login>"`. */
export function accentCss({login, accent}: Pick<Organization, 'login' | 'accent'>): string {
    const root = `:root[data-organization='${login}']`;
    const {light, dark} = accent;
    return [
        `${root}{--accent:${light};--accent-ink:#ffffff;--accent-soft:color-mix(in srgb,${light} 10%,#ffffff);--accent-strong:color-mix(in srgb,${light} 75%,#0f172a)}`,
        `${root}[data-theme='dark']{--accent:${dark};--accent-ink:color-mix(in srgb,${dark} 15%,#000000);--accent-soft:color-mix(in srgb,${dark} 16%,#0f191c);--accent-strong:color-mix(in srgb,${dark} 70%,#ffffff)}`,
    ].join('');
}
