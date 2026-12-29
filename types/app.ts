/**
 * What makes the site an app a reader can install.
 *
 * @license GPL-3.0-or-later
 */

export interface WebIcon {
    src: string;
    sizes: string;
    type: 'image/png';
    purpose?: 'any' | 'maskable';
}

/** The web app manifest of one language. */
export interface WebAppManifest {
    id: string;
    start_url: string;
    scope: string;
    lang: string;
    dir: 'ltr' | 'rtl';
    name: string;
    short_name: string;
    description: string;
    display: 'standalone';
    background_color: string;
    theme_color: string;
    icons: WebIcon[];
    screenshots: Array<{src: string; sizes: string; type: 'image/png'; form_factor: 'wide' | 'narrow'; label: string}>;
    shortcuts: Array<{name: string; url: string; icons: WebIcon[]}>;
}

/** The event a browser built on Chromium fires when it can install the site. */
export interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<unknown>;
    readonly userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}
