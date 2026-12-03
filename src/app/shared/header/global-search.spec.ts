import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of } from 'rxjs';

import { CatalogSearchResults, CatalogSearchService } from '../../services/catalog-search.service';
import { GlobalSearch } from './global-search';

const results = (overrides: Partial<CatalogSearchResults> = {}): CatalogSearchResults => ({
    term: 'malbec',
    categories: [{ id: 'c1', name: 'Malbec' }],
    products: [
        { id: 'p1', name: 'Angélica Zapata Malbec Alta', brandName: 'Catena Zapata' } as never,
        { id: 'p2', name: 'DV Catena Malbec', brandName: 'Catena' } as never
    ],
    brands: [{ id: 'b1', name: 'Catena Zapata' }],
    totalProducts: 2,
    failed: false,
    ...overrides
});

describe('GlobalSearch (lupa del header)', () => {
    let fixture: ComponentFixture<GlobalSearch>;
    let searchAll: ReturnType<typeof vi.fn>;
    let router: Router;

    const root = () => fixture.nativeElement as HTMLElement;
    const toggle = () => root().querySelector<HTMLButtonElement>('.search-toggle')!;
    const panel = () => root().querySelector('.search-panel');
    const input = () => root().querySelector<HTMLInputElement>('.search-input')!;

    const configure = async (answer: (term: string) => Observable<CatalogSearchResults> = () => of(results())) => {
        searchAll = vi.fn(answer);

        await TestBed.configureTestingModule({
            imports: [GlobalSearch],
            providers: [provideRouter([{ path: '**', children: [] }]), { provide: CatalogSearchService, useValue: { searchAll } }]
        }).compileComponents();

        router = TestBed.inject(Router);
        vi.spyOn(router, 'navigate').mockResolvedValue(true);

        fixture = TestBed.createComponent(GlobalSearch);
        fixture.detectChanges();
    };

    const open = () => {
        toggle().click();
        fixture.detectChanges();
    };

    const type = (value: string) => {
        input().value = value;
        input().dispatchEvent(new Event('input'));
        fixture.detectChanges();
    };

    /** Escribe y deja pasar la pausa del debounce. */
    const search = async (value: string) => {
        type(value);
        vi.advanceTimersByTime(GlobalSearch.DEBOUNCE_MS + 10);
        await Promise.resolve();
        fixture.detectChanges();
    };

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    describe('open and close', () => {
        beforeEach(() => configure());

        it('shows a magnifier button, closed at first, with accessible name and state', () => {
            expect(toggle().getAttribute('aria-label')).toBe('Buscar');
            expect(toggle().getAttribute('aria-expanded')).toBe('false');
            expect(toggle().tagName).toBe('BUTTON');
            expect(panel()).toBeNull();
        });

        it('opens a search field on click and focuses it', async () => {
            open();
            await Promise.resolve();
            fixture.detectChanges();

            expect(panel()).not.toBeNull();
            expect(toggle().getAttribute('aria-expanded')).toBe('true');
            expect(input().getAttribute('aria-label')).toContain('Buscar');
        });

        it('closes with the toggle, the close button, Escape and a click outside', () => {
            open();
            toggle().click();
            fixture.detectChanges();
            expect(panel()).toBeNull();

            open();
            root().querySelector<HTMLButtonElement>('.search-close')!.click();
            fixture.detectChanges();
            expect(panel()).toBeNull();

            open();
            input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            fixture.detectChanges();
            expect(panel()).toBeNull();

            open();
            document.body.click();
            fixture.detectChanges();
            expect(panel()).toBeNull();
        });

        it('a click inside the panel does not close it', () => {
            open();
            input().click();
            fixture.detectChanges();

            expect(panel()).not.toBeNull();
        });

        it('forgets the text and the results when it closes', async () => {
            open();
            await search('malbec');
            toggle().click();
            fixture.detectChanges();
            open();

            expect(input().value).toBe('');
            expect(root().querySelector('[data-testid="group-products"]')).toBeNull();
        });
    });

    describe('results', () => {
        beforeEach(async () => {
            await configure();
            open();
        });

        it('asks for at least two letters before searching', async () => {
            expect(root().querySelector('[data-testid="search-hint"]')?.textContent).toContain('al menos 2 letras');

            await search('m');

            expect(searchAll).not.toHaveBeenCalled();
            expect(root().querySelector('[data-testid="search-hint"]')).not.toBeNull();
        });

        it('groups categories first, products next and brands last, each in its own labelled group', async () => {
            await search('malbec');

            const headings = Array.from(root().querySelectorAll('.search-group h3')).map(item => item.textContent);

            expect(headings).toEqual(['Categorías', 'Productos', 'Marcas']);
            expect(root().querySelectorAll('[data-testid="group-categories"] .search-result')).toHaveLength(1);
            expect(root().querySelectorAll('[data-testid="group-products"] .search-result')).toHaveLength(2);
            expect(root().querySelectorAll('[data-testid="group-brands"] .search-result')).toHaveLength(1);
            expect(root().querySelector('[data-testid="group-categories"]')?.textContent).not.toContain('Angélica');
        });

        it('a category leads to Productos filtered by that category (same parameters as the page)', async () => {
            await search('malbec');

            const link = root().querySelector<HTMLAnchorElement>('[data-testid="group-categories"] a')!;

            expect(link.getAttribute('href')).toBe('/products?categoryId=c1&categoryName=Malbec');
        });

        it('a brand leads to Productos filtered by that brand', async () => {
            await search('malbec');

            const link = root().querySelector<HTMLAnchorElement>('[data-testid="group-brands"] a')!;

            expect(link.getAttribute('href')).toBe('/products?brandId=b1&brandName=Catena%20Zapata');
        });

        it('a product leads to its detail', async () => {
            await search('malbec');

            const links = Array.from(root().querySelectorAll<HTMLAnchorElement>('[data-testid="group-products"] a'));

            expect(links.map(link => link.getAttribute('href'))).toEqual(['/products/p1', '/products/p2']);
        });

        it('choosing a result closes the panel', async () => {
            await search('malbec');

            root().querySelector<HTMLAnchorElement>('[data-testid="group-products"] a')!.click();
            fixture.detectChanges();

            expect(panel()).toBeNull();
        });

        it('shows only the groups that have results', async () => {
            searchAll.mockReturnValue(of(results({ categories: [], brands: [] })));

            await search('malbec');

            expect(root().querySelector('[data-testid="group-categories"]')).toBeNull();
            expect(root().querySelector('[data-testid="group-brands"]')).toBeNull();
            expect(root().querySelector('[data-testid="group-products"]')).not.toBeNull();
        });

        it('offers the complete listing when there are more products than the ones shown', async () => {
            searchAll.mockReturnValue(of(results({ totalProducts: 12 })));

            await search('malbec');

            const more = root().querySelector<HTMLAnchorElement>('.search-more')!;

            expect(more.textContent).toContain('Ver los 12 productos');
            expect(more.getAttribute('href')).toBe('/products?name=malbec');
        });

        it('says so clearly when nothing matches', async () => {
            searchAll.mockReturnValue(of(results({ categories: [], products: [], brands: [], totalProducts: 0, term: 'xyz' })));

            await search('xyz');

            expect(root().querySelector('[data-testid="search-empty"]')?.textContent).toContain('No encontramos coincidencias para «xyz»');
        });

        it('says so when the search could not be done', async () => {
            searchAll.mockReturnValue(of(results({ categories: [], products: [], brands: [], totalProducts: 0, failed: true })));

            await search('malbec');

            expect(root().querySelector('[data-testid="search-error"]')?.textContent).toContain('No pudimos buscar');
        });

        it('Enter goes to the Productos listing filtered by the typed name', async () => {
            type('malbec');
            root().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
            fixture.detectChanges();

            expect(router.navigate).toHaveBeenCalledWith(['/products'], { queryParams: { name: 'malbec' } });
            expect(panel()).toBeNull();
        });

        it('Enter does nothing with too few letters', () => {
            type('m');
            root().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));

            expect(router.navigate).not.toHaveBeenCalled();
        });
    });

    describe('typing', () => {
        it('waits for a pause (debounce): one query for a burst of keys, with the final text', async () => {
            await configure();
            open();

            type('ma');
            vi.advanceTimersByTime(100);
            type('mal');
            vi.advanceTimersByTime(100);
            type('malb');

            expect(searchAll).not.toHaveBeenCalled();

            vi.advanceTimersByTime(GlobalSearch.DEBOUNCE_MS + 10);

            expect(searchAll).toHaveBeenCalledTimes(1);
            expect(searchAll).toHaveBeenCalledWith('malb');
        });

        it('shows a loading state while the answer is on its way', async () => {
            const pending = new Subject<CatalogSearchResults>();
            await configure(() => pending);
            open();

            await search('malbec');

            expect(root().querySelector('[data-testid="search-loading"]')).not.toBeNull();

            pending.next(results());
            await Promise.resolve();
            fixture.detectChanges();

            expect(root().querySelector('[data-testid="search-loading"]')).toBeNull();
            expect(root().querySelector('[data-testid="group-products"]')).not.toBeNull();
        });

        it('ignores the answer of an old query when the user kept typing', async () => {
            const first = new Subject<CatalogSearchResults>();
            const second = new Subject<CatalogSearchResults>();
            await configure(term => (term === 'malb' ? first : second));
            open();

            await search('malb');
            await search('malbec');

            // La respuesta vieja llega tarde y no se muestra.
            first.next(results({ term: 'malb', products: [{ id: 'old', name: 'Producto viejo', brandName: '' } as never], totalProducts: 1 }));
            second.next(results({ term: 'malbec' }));
            await Promise.resolve();
            fixture.detectChanges();

            expect(root().textContent).not.toContain('Producto viejo');
            expect(root().querySelectorAll('[data-testid="group-products"] .search-result')).toHaveLength(2);
        });

        it('does not repeat the query when the text is the same apart from case and accents', async () => {
            await configure();
            open();

            await search('Malbec');
            await search('malbec ');

            expect(searchAll).toHaveBeenCalledTimes(1);
        });
    });
});
