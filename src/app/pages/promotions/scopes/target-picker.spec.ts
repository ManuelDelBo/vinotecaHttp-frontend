import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { Product } from '../../../models/product';
import { BrandService } from '../../../services/brand.service';
import { CategoryService } from '../../../services/category.service';
import { ProductService } from '../../../services/product.service';
import { httpError } from '../../../testing/campaign-fixtures';
import { TargetPicker } from './target-picker';
import { pageOf } from '../../../testing/page-fixtures';
import { Page } from '../../../models/page';

const product = (id: string, name: string, categoryName = 'Tintos', brandName = 'Trapiche'): Product =>
    ({ id, name, categoryName, brandName } as Product);

describe('TargetPicker', () => {
    let fixture: ComponentFixture<TargetPicker>;
    let component: any;
    let categories: { getCategories: ReturnType<typeof vi.fn> };
    let brands: { getBrands: ReturnType<typeof vi.fn> };
    let products: { getProducts: ReturnType<typeof vi.fn> };
    let picked: ReturnType<typeof vi.fn>;

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');
    const input = (): HTMLInputElement => root().querySelector('input')!;
    const rows = (): HTMLElement[] => Array.from(root().querySelectorAll('.scope-item'));
    const type = (value: string) => {
        input().value = value;
        input().dispatchEvent(new Event('input'));
        fixture.detectChanges();
    };

    const create = async (kind: 'PRODUCT' | 'CATEGORY' | 'BRAND', inputs: Record<string, unknown> = {}) => {
        await TestBed.configureTestingModule({
            imports: [TargetPicker],
            providers: [
                { provide: CategoryService, useValue: categories },
                { provide: BrandService, useValue: brands },
                { provide: ProductService, useValue: products }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(TargetPicker);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('type', kind);
        for (const [name, value] of Object.entries(inputs)) {
            fixture.componentRef.setInput(name, value);
        }
        picked = vi.fn();
        component.picked.subscribe(picked);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    beforeEach(() => {
        categories = { getCategories: vi.fn().mockReturnValue(of([
            { id: 'c1', name: 'Tintos', active: true }, { id: 'c2', name: 'Espumantes', active: true }, { id: 'c3', name: 'Rosados', active: true }
        ])) };
        brands = { getBrands: vi.fn().mockReturnValue(of([
            { id: 'b1', name: 'Trapiche', active: true }, { id: 'b2', name: 'Salentein', active: true }
        ])) };
        products = { getProducts: vi.fn().mockReturnValue(of(pageOf([product('p1', 'Malbec Reserva'), product('p2', 'Malbec Joven', 'Tintos', 'Salentein')]))) };
    });

    describe('categories and brands', () => {
        it('loads every active category when it opens', async () => {
            await create('CATEGORY');

            expect(categories.getCategories).toHaveBeenCalledTimes(1);
            expect(brands.getBrands).not.toHaveBeenCalled();
            expect(rows().map(row => row.querySelector('strong')?.textContent)).toEqual(['Tintos', 'Espumantes', 'Rosados']);
        });

        it('loads every active brand when it opens', async () => {
            await create('BRAND');

            expect(brands.getBrands).toHaveBeenCalledTimes(1);
            expect(categories.getCategories).not.toHaveBeenCalled();
            expect(rows().map(row => row.querySelector('strong')?.textContent)).toEqual(['Trapiche', 'Salentein']);
        });

        it('colors each row by its kind (so the four kinds look different)', async () => {
            await create('BRAND');

            expect(rows()[0].getAttribute('data-kind')).toBe('BRAND');
        });

        it('filters as the person types, ignoring case and accents', async () => {
            await create('CATEGORY');

            type('ESPUMÁN');

            expect(rows().map(row => row.querySelector('strong')?.textContent)).toEqual(['Espumantes']);

            type('zzz');
            expect(rows()).toHaveLength(0);
            expect(text()).toContain('Ninguna categoría coincide con «zzz»');
        });

        it('says when there are none', async () => {
            brands.getBrands.mockReturnValue(of([]));
            await create('BRAND');

            expect(text()).toContain('No hay marcas activas.');
        });

        it('adds one by emitting its id and name', async () => {
            await create('CATEGORY');

            (rows()[1].querySelector('button') as HTMLButtonElement).click();

            expect(picked).toHaveBeenCalledTimes(1);
            expect(picked).toHaveBeenCalledWith({ id: 'c2', name: 'Espumantes', detail: '' });
        });

        it('marks what is already associated and does not let it be added again', async () => {
            await create('CATEGORY', { excludedIds: ['c1'] });

            expect(rows()[0].textContent).toContain('Ya asociada');
            expect(rows()[0].querySelector('button')).toBeNull();

            component.pick({ id: 'c1', name: 'Tintos', detail: '' });

            expect(picked).not.toHaveBeenCalled();
        });

        it('does nothing while disabled', async () => {
            await create('CATEGORY', { disabled: true });

            expect(input().disabled).toBe(true);
            expect(Array.from(root().querySelectorAll('button')).every(button => button.disabled)).toBe(true);

            component.pick({ id: 'c2', name: 'Espumantes', detail: '' });
            expect(picked).not.toHaveBeenCalled();
        });

        it('shows the error with a retry', async () => {
            categories.getCategories.mockReturnValue(throwError(() => httpError(500, 'Falla del servidor')));
            await create('CATEGORY');

            expect(text()).toContain('Falla del servidor');

            categories.getCategories.mockReturnValue(of([{ id: 'c1', name: 'Tintos', active: true }]));
            Array.from(root().querySelectorAll('button')).find(button => button.textContent?.includes('Reintentar'))!.click();
            fixture.detectChanges();

            expect(rows()).toHaveLength(1);
            expect(text()).not.toContain('Falla del servidor');
        });
    });

    describe('products', () => {
        it('does not load anything until the person searches', async () => {
            await create('PRODUCT');

            expect(products.getProducts).not.toHaveBeenCalled();
            expect(rows()).toHaveLength(0);
        });

        it('searches by name in the backend and shows the category and the brand of each product', async () => {
            await create('PRODUCT');
            type(' Malbec ');

            Array.from(root().querySelectorAll('button')).find(button => button.textContent?.includes('Buscar'))!.click();
            fixture.detectChanges();

            expect(products.getProducts).toHaveBeenCalledWith({ name: 'Malbec' }, { page: 0, size: expect.any(Number) });
            expect(rows()).toHaveLength(2);
            expect(rows()[0].textContent).toContain('Malbec Reserva');
            expect(rows()[0].textContent).toContain('Tintos · Trapiche');
            expect(rows()[1].textContent).toContain('Salentein');
        });

        it('searches with Enter without submitting an enclosing form', async () => {
            await create('PRODUCT');
            type('Malbec');
            const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });

            input().dispatchEvent(event);

            expect(event.defaultPrevented).toBe(true);
            expect(products.getProducts).toHaveBeenCalledTimes(1);
        });

        it('asks for at least two letters', async () => {
            await create('PRODUCT');
            type('M');

            component.search();
            fixture.detectChanges();

            expect(products.getProducts).not.toHaveBeenCalled();
            expect(text()).toContain('Escribí al menos 2 letras');
        });

        it('says when no active product matches', async () => {
            products.getProducts.mockReturnValue(of(pageOf([])));
            await create('PRODUCT');
            type('Zzz');

            component.search();
            fixture.detectChanges();

            expect(text()).toContain('No hay productos activos que se llamen «Zzz»');
        });

        it('adds a product by emitting it, and not twice', async () => {
            await create('PRODUCT', { excludedIds: ['p2'] });
            type('Malbec');
            component.search();
            fixture.detectChanges();

            (rows()[0].querySelector('button') as HTMLButtonElement).click();

            expect(picked).toHaveBeenCalledWith({ id: 'p1', name: 'Malbec Reserva', detail: 'Tintos · Trapiche' });
            expect(rows()[1].textContent).toContain('Ya asociada');
            expect(rows()[1].querySelector('button')).toBeNull();
        });

        it('ignores an older answer that arrives after a newer one', async () => {
            const old = new Subject<Page<Product>>();
            const recent = new Subject<Page<Product>>();
            products.getProducts.mockReturnValueOnce(old).mockReturnValueOnce(recent);
            await create('PRODUCT');

            type('Malbec');
            component.search();
            type('Torrontés');
            component.search();

            recent.next(pageOf([product('new', 'Torrontés Nuevo')]));
            old.next(pageOf([product('old', 'Malbec Viejo')]));
            fixture.detectChanges();

            expect(text()).toContain('Torrontés Nuevo');
            expect(text()).not.toContain('Malbec Viejo');
        });

        it('shows the error of the search', async () => {
            products.getProducts.mockReturnValue(throwError(() => httpError(500, 'Falla del servidor')));
            await create('PRODUCT');
            type('Malbec');

            component.search();
            fixture.detectChanges();

            expect(text()).toContain('Falla del servidor');
        });
    });
});
