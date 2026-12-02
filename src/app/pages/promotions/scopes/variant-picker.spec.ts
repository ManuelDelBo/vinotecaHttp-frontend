import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { ProductVariant } from '../../../models/product-variant';
import { ProductVariantService } from '../../../services/product-variant.service';
import { httpError } from '../../../testing/campaign-fixtures';
import { VariantPicker } from './variant-picker';

const variant = (overrides: Partial<ProductVariant> = {}): ProductVariant => ({
    id: 'v1', attribute: '750 ml', price: 10000, stock: 5, active: true, wholesalePrice: null, wholesaleMinQty: null,
    productId: 'p1', productName: 'Malbec Reserva', ...overrides
});

describe('VariantPicker', () => {
    let fixture: ComponentFixture<VariantPicker>;
    let component: any;
    let service: { searchVariants: ReturnType<typeof vi.fn> };
    let picked: ReturnType<typeof vi.fn>;

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');
    const input = (): HTMLInputElement => root().querySelector('input')!;
    const searchButton = (): HTMLButtonElement => Array.from(root().querySelectorAll('button')).find(button => button.textContent?.includes('Buscar'))!;
    const rows = (): HTMLElement[] => Array.from(root().querySelectorAll('.scope-item'));

    const type = (value: string) => {
        input().value = value;
        input().dispatchEvent(new Event('input'));
        fixture.detectChanges();
    };

    const create = async (inputs: Record<string, unknown> = {}) => {
        await TestBed.configureTestingModule({
            imports: [VariantPicker],
            providers: [{ provide: ProductVariantService, useValue: service }]
        }).compileComponents();

        fixture = TestBed.createComponent(VariantPicker);
        component = fixture.componentInstance;
        for (const [name, value] of Object.entries(inputs)) {
            fixture.componentRef.setInput(name, value);
        }
        picked = vi.fn();
        component.picked.subscribe(picked);
        fixture.detectChanges();
        await fixture.whenStable();
    };

    beforeEach(() => {
        service = {
            searchVariants: vi.fn().mockReturnValue(of([
                variant(),
                variant({ id: 'v2', attribute: '375 ml', price: 5500, productName: 'Malbec Reserva' })
            ]))
        };
    });

    it('shows nothing until the person searches', async () => {
        await create();

        expect(service.searchVariants).not.toHaveBeenCalled();
        expect(rows()).toHaveLength(0);
    });

    it('searches by product name and shows product, variant and list price of each result', async () => {
        await create();
        type('  Malbec ');

        searchButton().click();
        fixture.detectChanges();

        expect(service.searchVariants).toHaveBeenCalledWith({ productName: 'Malbec' });
        expect(rows()).toHaveLength(2);
        expect(rows()[0].textContent).toContain('Malbec Reserva');
        expect(rows()[0].textContent).toContain('750 ml');
        expect(rows()[0].textContent).toContain('Precio de lista $ 10.000,00');
        expect(rows()[1].textContent).toContain('375 ml');
        expect(rows()[1].textContent).toContain('$ 5.500,00');
    });

    it('searches with the Enter key without submitting an enclosing form', async () => {
        await create();
        type('Malbec');
        const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });

        input().dispatchEvent(event);
        fixture.detectChanges();

        expect(event.defaultPrevented).toBe(true);
        expect(service.searchVariants).toHaveBeenCalledTimes(1);
        expect(root().querySelector('form')).toBeNull();
    });

    it('asks for at least two letters and does not search', async () => {
        await create();
        type('M');

        searchButton().click();
        fixture.detectChanges();

        expect(service.searchVariants).not.toHaveBeenCalled();
        expect(text()).toContain('Escribí al menos 2 letras');
    });

    it('says when nothing was found', async () => {
        service.searchVariants.mockReturnValue(of([]));
        await create();
        type('Zzz');

        searchButton().click();
        fixture.detectChanges();

        expect(text()).toContain('No hay variantes activas de productos que se llamen «Zzz»');
    });

    it('shows the error of the search', async () => {
        service.searchVariants.mockReturnValue(throwError(() => httpError(500, 'Falla del servidor')));
        await create();
        type('Malbec');

        searchButton().click();
        fixture.detectChanges();

        expect(text()).toContain('Falla del servidor');
        expect(rows()).toHaveLength(0);
    });

    it('adds a variant by emitting it', async () => {
        await create();
        type('Malbec');
        searchButton().click();
        fixture.detectChanges();

        (rows()[1].querySelector('button') as HTMLButtonElement).click();

        expect(picked).toHaveBeenCalledTimes(1);
        expect(picked).toHaveBeenCalledWith(expect.objectContaining({ id: 'v2', attribute: '375 ml' }));
    });

    it('marks what is already chosen and does not let it be added again', async () => {
        await create({ excludedIds: ['v1'] });
        type('Malbec');
        searchButton().click();
        fixture.detectChanges();

        expect(rows()[0].textContent).toContain('Ya agregada');
        expect(rows()[0].querySelector('button')).toBeNull();
        expect(rows()[1].querySelector('button')).not.toBeNull();

        component.pick(variant());

        expect(picked).not.toHaveBeenCalled();
    });

    it('does not offer a variant the promotion would reject, and says why', async () => {
        await create({ rejection: (candidate: ProductVariant) => (candidate.price < 6000 ? 'El descuento por unidad no es menor que su precio de lista.' : null) });
        type('Malbec');
        searchButton().click();
        fixture.detectChanges();

        const second = rows()[1];

        expect(second.textContent).toContain('El descuento por unidad no es menor que su precio de lista.');
        expect((second.querySelector('button') as HTMLButtonElement).disabled).toBe(true);

        component.pick(variant({ id: 'v2', price: 5500 }));
        expect(picked).not.toHaveBeenCalled();

        component.pick(variant());
        expect(picked).toHaveBeenCalledTimes(1);
    });

    it('is disabled as a whole while something is being saved', async () => {
        await create({ disabled: true });
        type('Malbec');

        expect(searchButton().disabled).toBe(true);
        expect(input().disabled).toBe(true);

        component.pick(variant());
        expect(picked).not.toHaveBeenCalled();
    });

    it('shows only the first results and says how many are left', async () => {
        service.searchVariants.mockReturnValue(of(Array.from({ length: 45 }, (_, index) => variant({ id: `v${index}`, attribute: `Variante ${index}` }))));
        await create();
        type('Malbec');

        searchButton().click();
        fixture.detectChanges();

        expect(rows()).toHaveLength(40);
        expect(text()).toContain('Hay 5 resultados más');
    });

    it('ignores an older answer that arrives after a newer one', async () => {
        const old = new Subject<ProductVariant[]>();
        const recent = new Subject<ProductVariant[]>();
        service.searchVariants.mockReturnValueOnce(old).mockReturnValueOnce(recent);
        await create();

        type('Malbec');
        component.search();
        type('Torrontés');
        component.search();

        recent.next([variant({ id: 'new', productName: 'Torrontés Nuevo' })]);
        old.next([variant({ id: 'old', productName: 'Malbec Viejo' })]);
        fixture.detectChanges();

        expect(text()).toContain('Torrontés Nuevo');
        expect(text()).not.toContain('Malbec Viejo');
    });
});
