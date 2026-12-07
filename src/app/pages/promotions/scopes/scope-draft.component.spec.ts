import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ProductVariant } from '../../../models/product-variant';
import { PromotionType } from '../../../models/promotion';
import { BrandService } from '../../../services/brand.service';
import { CategoryService } from '../../../services/category.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { ProductService } from '../../../services/product.service';
import { DraftScope, DraftVariant, draftProblems, draftScopesProblem, draftVariantProblem } from './draft-rules';
import { ScopeDraft } from './scope-draft.component';
import { pageOf } from '../../../testing/page-fixtures';

const found = (overrides: Partial<ProductVariant> = {}): ProductVariant =>
    ({ id: 'v1', attribute: '750 ml', price: 10000, stock: 3, active: true, wholesalePrice: null, wholesaleMinQty: null, productId: 'p1', productName: 'Malbec', ...overrides });

const draftVariant = (overrides: Partial<DraftVariant> = {}): DraftVariant =>
    ({ variantId: 'v1', productName: 'Malbec', attribute: '750 ml', price: 10000, fixedPrice: '', ...overrides });

describe('draft rules', () => {
    it('requires a valid fixed price lower than the list price in fixed price promotions', () => {
        expect(draftVariantProblem('FIXED_PRICE', null, draftVariant({ fixedPrice: '8500' }))).toBeNull();
        expect(draftVariantProblem('FIXED_PRICE', null, draftVariant({ fixedPrice: '' }))).toBe('Indicá el precio promocional.');
        expect(draftVariantProblem('FIXED_PRICE', null, draftVariant({ fixedPrice: '0' }))).toBe('El precio promocional debe ser mayor que 0.');
        expect(draftVariantProblem('FIXED_PRICE', null, draftVariant({ fixedPrice: '8500,555' }))).toBe('El precio promocional admite hasta 2 decimales.');
        expect(draftVariantProblem('FIXED_PRICE', null, draftVariant({ fixedPrice: '10000' }))).toContain('menor que el precio de lista');
    });

    it('requires the amount per unit to be lower than the price of each variant', () => {
        expect(draftVariantProblem('AMOUNT_OFF', 500, draftVariant())).toBeNull();
        expect(draftVariantProblem('AMOUNT_OFF', 10000, draftVariant())).toContain('menor que el precio de lista');
        expect(draftVariantProblem('AMOUNT_OFF', null, draftVariant())).toBeNull();
    });

    it('asks nothing of the variants of the other types', () => {
        for (const type of ['PERCENT_OFF', 'BUY_X_PAY_Y', null] as const) {
            expect(draftVariantProblem(type, 99999, draftVariant({ fixedPrice: 'x' }))).toBeNull();
        }
    });

    it('does not allow whole products, categories or brands in a fixed price promotion', () => {
        const scopes: DraftScope[] = [{ type: 'CATEGORY', targetId: 'c1', name: 'Tintos' }, { type: 'BRAND', targetId: 'b1', name: 'Trapiche' }];

        expect(draftScopesProblem('FIXED_PRICE', scopes)).toContain('solo admite variantes específicas');
        expect(draftScopesProblem('FIXED_PRICE', scopes)).toContain('2 productos, categorías o marcas completos');
        expect(draftScopesProblem('FIXED_PRICE', [])).toBeNull();
        expect(draftScopesProblem('PERCENT_OFF', scopes)).toBeNull();
        expect(draftScopesProblem(null, scopes)).toBeNull();
    });

    it('lists everything that prevents creating', () => {
        const scopes: DraftScope[] = [{ type: 'CATEGORY', targetId: 'c1', name: 'Tintos' }];

        expect(draftProblems('FIXED_PRICE', null, [draftVariant()], scopes)).toEqual([
            expect.stringContaining('solo admite variantes específicas'),
            'Cada variante necesita un precio promocional válido, menor que su precio de lista.'
        ]);
        expect(draftProblems('AMOUNT_OFF', 20000, [draftVariant()], [])).toEqual(['Hay variantes con un descuento por unidad que no es menor que su precio de lista.']);
        expect(draftProblems('PERCENT_OFF', null, [draftVariant()], scopes)).toEqual([]);
        expect(draftProblems('FIXED_PRICE', null, [draftVariant({ fixedPrice: '5000' })], [])).toEqual([]);
    });
});

describe('ScopeDraft', () => {
    let fixture: ComponentFixture<ScopeDraft>;
    let component: any;
    let variantsApi: { searchVariants: ReturnType<typeof vi.fn> };

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');

    const create = async (type: PromotionType | null, inputs: Record<string, unknown> = {}) => {
        await TestBed.configureTestingModule({
            imports: [ScopeDraft],
            providers: [
                { provide: ProductVariantService, useValue: variantsApi },
                { provide: ProductService, useValue: { getProducts: vi.fn().mockReturnValue(of(pageOf([]))) } },
                { provide: CategoryService, useValue: { getCategories: vi.fn().mockReturnValue(of([{ id: 'c1', name: 'Tintos', active: true }])) } },
                { provide: BrandService, useValue: { getBrands: vi.fn().mockReturnValue(of([{ id: 'b1', name: 'Trapiche', active: true }])) } }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(ScopeDraft);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('type', type);
        for (const [name, value] of Object.entries(inputs)) {
            fixture.componentRef.setInput(name, value);
        }
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    beforeEach(() => {
        variantsApi = { searchVariants: vi.fn().mockReturnValue(of([found()])) };
    });

    it('invites to choose the type first when there is none', async () => {
        await create(null);

        expect(text()).toContain('Elegí primero el tipo de promoción');
        expect(text()).toContain('Todavía no elegiste nada');
    });

    it('offers the four kinds for the types that allow them', async () => {
        await create('PERCENT_OFF');

        expect(Array.from(root().querySelectorAll('.scope-tab')).map(tab => tab.textContent?.trim()))
            .toEqual(['Variantes específicas', 'Productos completos', 'Categorías completas', 'Marcas completas']);
    });

    it('offers only variants for fixed price', async () => {
        await create('FIXED_PRICE');

        expect(Array.from(root().querySelectorAll('.scope-tab')).map(tab => tab.textContent?.trim())).toEqual(['Variantes específicas']);
        expect(text()).toContain('solo admite variantes específicas');
    });

    it('adds a variant to the list the parent owns, once', () => {
        return create('PERCENT_OFF').then(() => {
            component.pickVariant(found());
            component.pickVariant(found());

            expect(component.variants()).toEqual([{ variantId: 'v1', productName: 'Malbec', attribute: '750 ml', price: 10000, fixedPrice: '' }]);
            fixture.detectChanges();
            expect(text()).toContain('Malbec');
            expect(text()).toContain('Variantes específicas (1)');
        });
    });

    it('removes a variant', async () => {
        await create('PERCENT_OFF');
        component.pickVariant(found());
        component.pickVariant(found({ id: 'v2', attribute: '375 ml' }));

        component.removeVariant('v1');

        expect(component.variants().map((variant: DraftVariant) => variant.variantId)).toEqual(['v2']);
    });

    it('asks for the price of each variant in fixed price and shows the problem after trying to save', async () => {
        await create('FIXED_PRICE');
        component.pickVariant(found());
        fixture.detectChanges();

        expect(root().querySelector('#draft-price-v1')).not.toBeNull();
        expect(text()).not.toContain('Indicá el precio promocional.');

        fixture.componentRef.setInput('showErrors', true);
        fixture.detectChanges();

        expect(text()).toContain('Indicá el precio promocional.');
        expect(root().querySelector('.scope-item.missing')).not.toBeNull();
    });

    it('stores the price as typed, and validates it while typing', async () => {
        await create('FIXED_PRICE');
        component.pickVariant(found());
        fixture.detectChanges();
        const price = root().querySelector<HTMLInputElement>('#draft-price-v1')!;

        price.value = '12000';
        price.dispatchEvent(new Event('input'));
        fixture.detectChanges();

        expect(component.variants()[0].fixedPrice).toBe('12000');
        expect(text()).toContain('Tiene que ser menor que el precio de lista');

        price.value = '8500';
        price.dispatchEvent(new Event('input'));
        fixture.detectChanges();

        expect(text()).not.toContain('Tiene que ser menor');
    });

    it('does not offer the price field in the other types', async () => {
        await create('PERCENT_OFF');
        component.pickVariant(found());
        fixture.detectChanges();

        expect(root().querySelector('#draft-price-v1')).toBeNull();
    });

    it('refuses variants cheaper than the amount per unit, as the backend would', async () => {
        await create('AMOUNT_OFF', { discountValue: 6000 });

        expect(component.rejection(found({ price: 6000 }))).toContain('no es menor que su precio de lista');

        component.pickVariant(found({ price: 6000 }));

        expect(component.variants()).toEqual([]);

        component.pickVariant(found({ price: 6500 }));

        expect(component.variants()).toHaveLength(1);
    });

    it('adds and removes products, categories and brands, without duplicates', async () => {
        await create('PERCENT_OFF');

        component.pickTarget('CATEGORY', { id: 'c1', name: 'Tintos', detail: '' });
        component.pickTarget('CATEGORY', { id: 'c1', name: 'Tintos', detail: '' });
        component.pickTarget('BRAND', { id: 'b1', name: 'Trapiche', detail: '' });
        component.pickTarget('PRODUCT', { id: 'p1', name: 'Malbec', detail: '' });
        fixture.detectChanges();

        expect(component.scopes()).toEqual([
            { type: 'CATEGORY', targetId: 'c1', name: 'Tintos' },
            { type: 'BRAND', targetId: 'b1', name: 'Trapiche' },
            { type: 'PRODUCT', targetId: 'p1', name: 'Malbec' }
        ]);
        expect(Array.from(root().querySelectorAll('.scope-block h3')).map(heading => (heading.textContent ?? '').replace(/\s+/g, ' ').trim()))
            .toEqual(['Producto Productos completos (1)', 'Categoría Categorías completas (1)', 'Marca Marcas completas (1)']);

        component.removeScope({ type: 'CATEGORY', targetId: 'c1', name: 'Tintos' });

        expect(component.scopes().map((scope: DraftScope) => scope.type)).toEqual(['BRAND', 'PRODUCT']);
    });

    it('does not take whole products, categories or brands for a fixed price promotion', async () => {
        await create('FIXED_PRICE');

        component.pickTarget('CATEGORY', { id: 'c1', name: 'Tintos', detail: '' });

        expect(component.scopes()).toEqual([]);
    });

    it('explains the incompatibility when the type becomes fixed price with scopes already chosen, and can clear them', async () => {
        await create('PERCENT_OFF');
        component.pickTarget('CATEGORY', { id: 'c1', name: 'Tintos', detail: '' });
        fixture.componentRef.setInput('type', 'FIXED_PRICE');
        fixture.detectChanges();

        expect(text()).toContain('solo admite variantes específicas');
        expect(text()).toContain('1 producto, categoría o marca completo');

        (Array.from(root().querySelectorAll('button')).find(button => button.textContent?.includes('Quitar productos, categorías y marcas')) as HTMLButtonElement).click();
        fixture.detectChanges();

        expect(component.scopes()).toEqual([]);
        expect(text()).not.toContain('solo admite variantes específicas, cada una con su precio promocional. Quitá');
    });

    it('marks what is already chosen in the pickers', async () => {
        await create('PERCENT_OFF');
        component.pickVariant(found());
        fixture.detectChanges();

        component.selectTab('CATEGORY');
        component.pickTarget('CATEGORY', { id: 'c1', name: 'Tintos', detail: '' });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(root().querySelector('app-target-picker')?.textContent).toContain('Ya asociada');
    });

    it('disables everything while the form is saving', async () => {
        await create('PERCENT_OFF', { disabled: true });
        component.variants.set([draftVariant()]);
        fixture.detectChanges();

        expect(Array.from(root().querySelectorAll('.scope-item button')).every(button => (button as HTMLButtonElement).disabled)).toBe(true);
    });
});
