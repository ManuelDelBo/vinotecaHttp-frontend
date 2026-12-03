import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FilterGroup, FilterPanel } from './filter-panel';
import { ListingFilters, emptyListingFilters } from './listing-state';

const GROUPS: FilterGroup[] = [
    { key: 'categoryId', label: 'Categorías', options: [{ value: 'c1', label: 'Malbec' }, { value: 'c2', label: 'Blend' }] },
    { key: 'brandId', label: 'Marcas', options: [{ value: 'b1', label: 'Catena' }] },
    { key: 'supplierId', label: 'Proveedores', options: [{ value: 's1', label: 'Bodega' }], collapsed: true }
];

@Component({
    imports: [FilterPanel],
    template: `<app-filter-panel [groups]="groups" [filters]="filters()" (filtersChange)="changes.push($event); filters.set($event)" />`
})
class Host {
    groups = GROUPS;
    filters = signal<ListingFilters>(emptyListingFilters(['categoryId', 'brandId', 'supplierId']));
    changes: ListingFilters[] = [];
}

/** Simula `matchMedia` para elegir escritorio o celular. */
function mockViewport(mobile: boolean): void {
    vi.stubGlobal('matchMedia', (query: string) => ({
        matches: mobile, media: query, addEventListener: () => undefined, removeEventListener: () => undefined
    }));
}

describe('FilterPanel', () => {
    let fixture: ComponentFixture<Host>;
    let host: Host;

    const root = () => fixture.nativeElement as HTMLElement;
    const q = <T extends HTMLElement>(selector: string) => root().querySelector<T>(selector)!;
    const qa = (selector: string) => Array.from(root().querySelectorAll<HTMLElement>(selector));
    const flush = () => fixture.detectChanges();

    const create = async (mobile: boolean) => {
        mockViewport(mobile);
        await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
        fixture = TestBed.createComponent(Host);
        host = fixture.componentInstance;
        flush();

        if (mobile) {
            // jsdom no evalúa @media: se muestran a mano los controles que solo existen en celular para poder enfocarlos.
            const style = document.createElement('style');
            style.dataset['test'] = 'mobile';
            style.textContent = '.filter-toggle, .panel-close, .panel-actions { display: inline-flex !important; }';
            document.head.appendChild(style);
        }
    };

    const check = (label: string) => {
        const input = qa('.option').find(option => option.textContent?.trim() === label)!.querySelector('input')!;
        input.click();
        flush();
    };

    const type = (selector: string, value: string, commit = true) => {
        const input = q<HTMLInputElement>(selector);
        input.value = value;
        input.dispatchEvent(new Event('input'));
        if (commit) {
            input.dispatchEvent(new Event('change'));
        }
        flush();
    };

    afterEach(() => {
        vi.unstubAllGlobals();
        document.head.querySelectorAll('style[data-test="mobile"]').forEach(style => style.remove());
        document.body.style.overflow = '';
    });

    describe('desktop', () => {
        beforeEach(() => create(false));

        it('shows the sections with their checkboxes, the price range and a named landmark', () => {
            expect(q('aside').getAttribute('aria-label')).toBe('Filtros');
            expect(q('aside').getAttribute('role')).toBeNull();
            expect(qa('.group-toggle').map(button => button.querySelector('span')?.textContent?.trim())).toEqual(['Categorías', 'Marcas', 'Proveedores', 'Precio']);
            expect(qa('[data-testid="group-categoryId"] input[type="checkbox"]')).toHaveLength(2);
            expect(q('input[aria-label="Precio mínimo"]')).not.toBeNull();
            expect(q('input[aria-label="Precio máximo"]')).not.toBeNull();
        });

        it('applies each checkbox at once and lets several be combined', () => {
            check('Malbec');
            check('Blend');
            check('Catena');

            expect(host.changes).toHaveLength(3);
            expect(host.filters().selections).toEqual({ categoryId: ['c1', 'c2'], brandId: ['b1'], supplierId: [] });
            expect(qa('[data-testid="group-categoryId"] input:checked')).toHaveLength(2);
        });

        it('unchecking removes the value', () => {
            check('Malbec');
            check('Malbec');

            expect(host.filters().selections['categoryId']).toEqual([]);
        });

        it('starts with the Proveedores section collapsed and expands and collapses sections', () => {
            const suppliers = q('[data-testid="group-supplierId"] .group-toggle');

            expect(suppliers.getAttribute('aria-expanded')).toBe('false');
            expect(qa('[data-testid="group-supplierId"] input')).toHaveLength(0);

            suppliers.click();
            flush();
            expect(suppliers.getAttribute('aria-expanded')).toBe('true');
            expect(qa('[data-testid="group-supplierId"] input')).toHaveLength(1);

            const categories = q('[data-testid="group-categoryId"] .group-toggle');
            categories.click();
            flush();
            expect(categories.getAttribute('aria-expanded')).toBe('false');
            expect(qa('[data-testid="group-categoryId"] input')).toHaveLength(0);
        });

        it('opens a collapsed section by itself when it already has something chosen', () => {
            host.filters.set({ ...emptyListingFilters(['categoryId', 'brandId', 'supplierId']), selections: { categoryId: [], brandId: [], supplierId: ['s1'] } });
            flush();

            expect(q('[data-testid="group-supplierId"] .group-toggle').getAttribute('aria-expanded')).toBe('true');
            expect(q('[data-testid="group-supplierId"] .group-count').textContent?.trim()).toBe('1');
        });

        it('applies the price range when the field is left, and ignores things that are not a price', () => {
            type('input[aria-label="Precio mínimo"]', '1000');
            type('input[aria-label="Precio máximo"]', '5000');

            expect(host.filters().minPrice).toBe(1000);
            expect(host.filters().maxPrice).toBe(5000);

            type('input[aria-label="Precio mínimo"]', '');
            expect(host.filters().minPrice).toBeNull();
        });

        it('does not apply a minimum above the maximum and says so', () => {
            type('input[aria-label="Precio máximo"]', '100');
            host.changes.length = 0;
            type('input[aria-label="Precio mínimo"]', '500');

            expect(host.changes).toHaveLength(0);
            expect(q('.price-error').textContent).toContain('mínimo');
            expect(q('input[aria-label="Precio mínimo"]').getAttribute('aria-invalid')).toBe('true');
        });

        it('offers to clear everything only when something is active, and clears the checkboxes and the range', () => {
            expect(root().querySelector('.link-clear')).toBeNull();

            check('Malbec');
            type('input[aria-label="Precio mínimo"]', '200');
            q('.link-clear').click();
            flush();

            expect(host.filters()).toEqual(emptyListingFilters(['categoryId', 'brandId', 'supplierId']));
            expect(q<HTMLInputElement>('input[aria-label="Precio mínimo"]').value).toBe('');
            expect(root().querySelector('.link-clear')).toBeNull();
        });
    });

    describe('mobile', () => {
        beforeEach(() => create(true));

        /** Abre el panel y deja pasar el foco inicial (que se pone después del primer dibujo). */
        const open = async () => {
            q('.filter-toggle').click();
            flush();
            await fixture.whenStable();
            flush();
        };

        it('shows a "Filtrar" button, closed at first', () => {
            expect(q('.filter-toggle').textContent).toContain('Filtrar');
            expect(q('.filter-toggle').getAttribute('aria-expanded')).toBe('false');
            expect(q('aside').classList.contains('open')).toBe(false);
            expect(root().querySelector('[data-testid="backdrop"]')).toBeNull();
        });

        it('opens a dialog and locks the page scroll behind it', async () => {
            await open();

            expect(q('.filter-toggle').getAttribute('aria-expanded')).toBe('true');
            expect(q('aside').getAttribute('role')).toBe('dialog');
            expect(q('aside').getAttribute('aria-modal')).toBe('true');
            expect(q('aside').classList.contains('open')).toBe(true);
            expect(document.body.style.overflow).toBe('hidden');
        });

        it('holds the choices as a draft until "Ver resultados", which applies them and closes', async () => {
            await open();
            check('Malbec');
            check('Catena');

            expect(host.changes).toHaveLength(0);

            q('.btn-apply').click();
            flush();

            expect(host.changes).toHaveLength(1);
            expect(host.filters().selections).toEqual({ categoryId: ['c1'], brandId: ['b1'], supplierId: [] });
            expect(q('aside').classList.contains('open')).toBe(false);
            expect(document.body.style.overflow).toBe('');
        });

        it('applies a typed price range with "Ver resultados" even if the field was never left', async () => {
            await open();
            type('input[aria-label="Precio mínimo"]', '300', false);
            q('.btn-apply').click();
            flush();

            expect(host.filters().minPrice).toBe(300);
        });

        it('does not close with an invalid range', async () => {
            await open();
            type('input[aria-label="Precio mínimo"]', '900', false);
            type('input[aria-label="Precio máximo"]', '100', false);
            q('.btn-apply').click();
            flush();

            expect(host.changes).toHaveLength(0);
            expect(q('aside').classList.contains('open')).toBe(true);
            expect(q('.price-error')).not.toBeNull();
        });

        it('"Limpiar filtros" empties the draft but nothing is applied until "Ver resultados"', async () => {
            host.filters.set({ ...emptyListingFilters(['categoryId', 'brandId', 'supplierId']), selections: { categoryId: ['c1'], brandId: [], supplierId: [] } });
            flush();
            await open();

            q('.btn-clear').click();
            flush();

            expect(qa('[data-testid="group-categoryId"] input:checked')).toHaveLength(0);
            expect(host.changes).toHaveLength(0);

            q('.btn-apply').click();
            flush();

            expect(host.filters().selections['categoryId']).toEqual([]);
        });

        it('closing without applying discards the draft and gives the focus back to the button', async () => {
            await open();
            check('Malbec');

            q('.panel-close').click();
            flush();

            expect(host.changes).toHaveLength(0);
            expect(q('aside').classList.contains('open')).toBe(false);
            expect(document.activeElement).toBe(q('.filter-toggle'));

            await open();
            expect(qa('[data-testid="group-categoryId"] input:checked')).toHaveLength(0);
        });

        it('closes with Escape and with a click on the backdrop', async () => {
            await open();
            q('aside').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            flush();
            expect(q('aside').classList.contains('open')).toBe(false);

            await open();
            q('[data-testid="backdrop"]').click();
            flush();
            expect(q('aside').classList.contains('open')).toBe(false);
        });

        it('keeps the focus inside the panel: Tab on the last control goes to the first and Shift+Tab the other way', async () => {
            await open();
            const items = qa('aside button, aside input').filter(item => !(item as HTMLButtonElement).disabled);
            const first = items[0];
            const last = items[items.length - 1];

            last.focus();
            q('aside').dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
            expect(document.activeElement).toBe(first);

            first.focus();
            q('aside').dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
            expect(document.activeElement).toBe(last);
        });

        it('shows how many criteria are active on the button', () => {
            expect(root().querySelector('[data-testid="active-count"]')).toBeNull();

            host.filters.set({ ...emptyListingFilters(['categoryId', 'brandId', 'supplierId']), selections: { categoryId: ['c1', 'c2'], brandId: [], supplierId: [] }, minPrice: 10 });
            flush();

            expect(q('[data-testid="active-count"]').textContent).toContain('3');
        });
    });
});
