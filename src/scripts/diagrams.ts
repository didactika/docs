/** Shows `view` (`drawing` or `source`) in a block; a covered drawing keeps its room and is out of the accessibility tree. */
const show = (block: Element, view: string): void => {
    block.querySelectorAll<HTMLButtonElement>('button[data-diagram-view]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.diagramView === view)));
    const drawing = block.querySelector<HTMLElement>('[data-view="drawing"]');
    const source = block.querySelector<HTMLElement>('[data-view="source"]');
    const covered = view === 'source';
    drawing?.toggleAttribute('data-covered', covered);
    if (covered) {
        drawing?.setAttribute('aria-hidden', 'true');
    } else {
        drawing?.removeAttribute('aria-hidden');
    }
    if (source) {
        source.hidden = !covered;
    }
};

document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('.d-diagram button[data-diagram-view]') : null;
    const block = button?.closest('.d-diagram');
    if (button?.dataset.diagramView && block) {
        show(block, button.dataset.diagramView);
    }
});
