/**
 * The site as an app: it registers the service worker, offers to install the site when the browser can, and drives the way back that an
 * installed window of a computer or an iPhone does not have.
 *
 * @license GPL-3.0-or-later
 */

import type {BeforeInstallPromptEvent} from '../../types/app.ts';

const installed = matchMedia('(display-mode: standalone)').matches || (navigator as {standalone?: boolean}).standalone === true;
const agent = navigator.userAgent;
const appleTouch = /iPad|iPhone|iPod/.test(agent) || (agent.includes('Macintosh') && navigator.maxTouchPoints > 1);
const safari = agent.includes('Safari/') && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(agent);

let deferred: BeforeInstallPromptEvent | null = null;

const offer = (visible: boolean): void => {
    document.querySelectorAll<HTMLElement>('[data-install]').forEach((entry) => {
        entry.hidden = !visible;
    });
};

if (!installed) {
    offer(appleTouch && safari);
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferred = event as BeforeInstallPromptEvent;
        offer(true);
    });
    window.addEventListener('appinstalled', () => {
        deferred = null;
        offer(false);
    });
}

document.querySelectorAll<HTMLElement>('[data-install]').forEach((entry) => {
    entry.querySelector('[data-install-button]')?.addEventListener('click', async () => {
        if (!deferred) {
            const hint = entry.querySelector<HTMLElement>('[data-install-hint]')!;
            hint.hidden = !hint.hidden;
            return;
        }
        const event = deferred;
        deferred = null;
        await event.prompt();
        await event.userChoice;
        offer(false);
    });
});

document.querySelector('[data-back]')?.addEventListener('click', () => history.back());

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const register = async (): Promise<void> => {
        await navigator.serviceWorker.register('/sw.js', {updateViaCache: 'none'});
        const {active} = await navigator.serviceWorker.ready;
        active?.postMessage({store: [location.pathname, ...performance.getEntriesByType('resource').map((entry) => entry.name)]});
    };
    if (document.readyState === 'complete') {
        void register();
    } else {
        window.addEventListener('load', () => void register());
    }
}
