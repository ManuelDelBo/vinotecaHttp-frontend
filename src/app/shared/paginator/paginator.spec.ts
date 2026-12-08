import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Paginator } from './paginator';

describe('Paginator', () => {
    let fixture: ComponentFixture<Paginator>;
    let component: Paginator;
    const pages: number[] = [];
    const sizes: number[] = [];

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ').trim();

    const configure = async (inputs: Record<string, unknown>) => {
        for (const [key, value] of Object.entries(inputs)) {
            fixture.componentRef.setInput(key, value);
        }
        fixture.detectChanges();
        await fixture.whenStable();
    };

    beforeEach(async () => {
        pages.length = 0;
        sizes.length = 0;

        await TestBed.configureTestingModule({ imports: [Paginator] }).compileComponents();
        fixture = TestBed.createComponent(Paginator);
        component = fixture.componentInstance;
        component.pageChange.subscribe(page => pages.push(page));
        component.sizeChange.subscribe(size => sizes.push(size));
    });

    it('renders nothing when there are no results', async () => {
        await configure({ totalElements: 0, totalPages: 0 });

        expect(root().querySelector('nav')).toBeNull();
    });

    it('summarises the range of the current page', async () => {
        await configure({ page: 1, size: 20, totalElements: 45, totalPages: 3, label: 'campañas' });

        expect(text()).toContain('Mostrando 21–40 de 45 campañas');
        expect(root().querySelector('nav')?.getAttribute('aria-label')).toBe('Paginación de campañas');
    });

    it('names the current page and the total, with the catalogue wording', async () => {
        await configure({ page: 1, size: 20, totalElements: 45, totalPages: 3 });

        expect(text()).toContain('Página 2 de 3');
        expect(text()).toContain('Anterior');
        expect(text()).toContain('Siguiente');
    });

    it('shows the short last page correctly', async () => {
        await configure({ page: 2, size: 20, totalElements: 45, totalPages: 3 });

        expect(text()).toContain('Mostrando 41–45 de 45');
    });

    it('marks the current page and announces it', async () => {
        await configure({ page: 1, size: 20, totalElements: 45, totalPages: 3 });

        const current = root().querySelector('[aria-current="page"]');

        expect(current?.textContent?.trim()).toBe('2');
    });

    it('goes to a page, to the next and to the previous', async () => {
        await configure({ page: 1, size: 20, totalElements: 100, totalPages: 5 });

        (root().querySelector('[aria-label="Página 5"]') as HTMLButtonElement).click();
        (root().querySelector('[aria-label="Página siguiente"]') as HTMLButtonElement).click();
        (root().querySelector('[aria-label="Página anterior"]') as HTMLButtonElement).click();

        expect(pages).toEqual([4, 2, 0]);
    });

    it('disables the steps at the ends and ignores the current page', async () => {
        await configure({ page: 0, size: 20, totalElements: 45, totalPages: 3 });

        expect((root().querySelector('[aria-label="Página anterior"]') as HTMLButtonElement).disabled).toBe(true);

        component.goTo(0);
        component.goTo(-1);
        component.goTo(3);

        expect(pages).toEqual([]);
    });

    it('lets the person choose the page size only when it matters', async () => {
        await configure({ page: 0, size: 20, totalElements: 8, totalPages: 1 });
        expect(root().querySelector('select')).toBeNull();
        expect(root().querySelector('ul')).toBeNull();

        await configure({ totalElements: 45, totalPages: 3 });
        const select = root().querySelector('select') as HTMLSelectElement;

        expect(select.value).toBe('20');
        select.value = '50';
        select.dispatchEvent(new Event('change'));

        expect(sizes).toEqual([50]);
    });

    it('does nothing while a page is loading', async () => {
        await configure({ page: 0, size: 20, totalElements: 100, totalPages: 5, busy: true });

        component.goTo(2);
        component.changeSize('50');

        expect(pages).toEqual([]);
        expect(sizes).toEqual([]);
    });

    it('collapses distant pages', async () => {
        await configure({ page: 5, size: 10, totalElements: 120, totalPages: 12 });

        expect(root().querySelectorAll('.pg-gap')).toHaveLength(2);
    });
});
