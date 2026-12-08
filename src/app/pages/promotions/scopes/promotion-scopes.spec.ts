import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { ProductVariant } from '../../../models/product-variant';
import { Promotion } from '../../../models/promotion';
import { AuthService } from '../../../services/auth.service';
import { BrandService } from '../../../services/brand.service';
import { CategoryService } from '../../../services/category.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { ProductService } from '../../../services/product.service';
import { PromotionService } from '../../../services/promotion.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { httpError, promotionFixture } from '../../../testing/campaign-fixtures';
import { PromotionScopes } from './promotion-scopes';
import { pageOf } from '../../../testing/page-fixtures';

const point = (overrides: Partial<Promotion['variants'][number]> = {}) =>
    ({ variantId: 'v1', productId: 'pr1', productName: 'Malbec', attribute: '750 ml', price: 10000, fixedPrice: null, participating: true, ...overrides });

const found = (overrides: Partial<ProductVariant> = {}): ProductVariant =>
    ({ id: 'v9', attribute: '375 ml', price: 6000, stock: 3, active: true, wholesalePrice: null, wholesaleMinQty: null, productId: 'p9', productName: 'Torrontés', ...overrides });

const percent = (overrides: Partial<Promotion> = {}) =>
    promotionFixture({ id: 'p1', type: 'PERCENT_OFF', discountValue: 20, buyQty: null, payQty: null, active: false, status: 'INACTIVE', variants: [], scopes: [], ...overrides });

const fixed = (overrides: Partial<Promotion> = {}) =>
    promotionFixture({ id: 'p1', type: 'FIXED_PRICE', discountValue: null, buyQty: null, payQty: null, active: false, status: 'INACTIVE', variants: [], scopes: [], ...overrides });

describe('PromotionScopes', () => {
    let fixture: ComponentFixture<PromotionScopes>;
    let component: any;
    let service: Record<string, ReturnType<typeof vi.fn>>;
    let modal: { confirm: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
    let toast: { show: ReturnType<typeof vi.fn> };
    let permissions: string[];
    let changed: ReturnType<typeof vi.fn>;

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');
    const button = (label: string): HTMLButtonElement | undefined =>
        Array.from(root().querySelectorAll('button')).find(candidate => (candidate.textContent ?? '').trim() === label);
    const tabs = (): string[] => Array.from(root().querySelectorAll('.scope-tab')).map(tab => (tab.textContent ?? '').trim());

    const create = async (promotion: Promotion) => {
        await TestBed.configureTestingModule({
            imports: [PromotionScopes],
            providers: [
                { provide: PromotionService, useValue: service },
                { provide: ModalService, useValue: modal },
                { provide: ToastService, useValue: toast },
                { provide: AuthService, useValue: { hasPermission: (permission: string) => permissions.includes(permission) } },
                { provide: ProductVariantService, useValue: { searchVariants: vi.fn().mockReturnValue(of([found()])) } },
                { provide: ProductService, useValue: { getProducts: vi.fn().mockReturnValue(of(pageOf([]))) } },
                { provide: CategoryService, useValue: { getCategories: vi.fn().mockReturnValue(of([{ id: 'c1', name: 'Tintos', active: true }, { id: 'c2', name: 'Blancos', active: true }])) } },
                { provide: BrandService, useValue: { getBrands: vi.fn().mockReturnValue(of([{ id: 'b1', name: 'Trapiche', active: true }])) } }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(PromotionScopes);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('promotion', promotion);
        changed = vi.fn();
        component.changed.subscribe(changed);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    const update = (promotion: Promotion) => {
        fixture.componentRef.setInput('promotion', promotion);
        fixture.detectChanges();
    };

    beforeEach(() => {
        permissions = ['PROMOTION_MANAGE_SCOPE'];
        service = {
            addVariants: vi.fn().mockReturnValue(of(percent())),
            removeVariant: vi.fn().mockReturnValue(of(percent())),
            addScopes: vi.fn().mockReturnValue(of(percent())),
            removeScope: vi.fn().mockReturnValue(of(percent()))
        };
        modal = { confirm: vi.fn().mockResolvedValue(true), error: vi.fn().mockResolvedValue(true) };
        toast = { show: vi.fn() };
    });

    describe('what the promotion has', () => {
        it('shows the four kinds apart, each with its own tag', async () => {
            await create(percent({
                variants: [point()],
                scopes: [
                    { type: 'PRODUCT', targetId: 'pr1', targetName: 'Malbec Reserva' },
                    { type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' },
                    { type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' }
                ]
            }));

            const blocks = Array.from(root().querySelectorAll('.scope-block h3')).map(heading => (heading.textContent ?? '').replace(/\s+/g, ' ').trim());

            expect(blocks).toEqual([
                'Variante Variantes específicas (1)',
                'Producto Productos completos (1)',
                'Categoría Categorías completas (1)',
                'Marca Marcas completas (1)'
            ]);
            expect(Array.from(root().querySelectorAll('.scope-block h3 .scope-tag')).map(tag => tag.getAttribute('data-kind')))
                .toEqual(['VARIANT', 'PRODUCT', 'CATEGORY', 'BRAND']);
            expect(Array.from(root().querySelectorAll('.scope-item')).map(item => item.getAttribute('data-kind')))
                .toEqual(['VARIANT', 'PRODUCT', 'CATEGORY', 'BRAND']);
        });

        it('shows product, variant, list price and warns about a variant that does not take part today', async () => {
            await create(percent({ variants: [point(), point({ variantId: 'v2', attribute: '375 ml', price: 5000, participating: false })] }));

            expect(text()).toContain('Malbec');
            expect(text()).toContain('750 ml · Precio de lista $10.000');
            expect(text()).toContain('No participa hoy');
        });

        it('says when there is nothing and invites to add', async () => {
            await create(percent());

            expect(text()).toContain('Todavía no tiene variantes, productos, categorías ni marcas asociados.');
            expect(text()).toContain('Agregalos abajo');
        });

        it('hides every control without PROMOTION_MANAGE_SCOPE', async () => {
            permissions = [];
            await create(percent({ variants: [point()], scopes: [{ type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' }] }));

            expect(button('Quitar')).toBeUndefined();
            expect(root().querySelector('.add-panel')).toBeNull();
            expect(root().querySelector('.scope-tabs')).toBeNull();
            expect(text()).toContain('No tenés permiso para modificar los alcances');
            expect(text()).toContain('Trapiche');
        });

        it('shows a fixed price promotion without permission as read only, with the missing prices', async () => {
            permissions = [];
            await create(fixed({ variants: [point({ fixedPrice: 8500 }), point({ variantId: 'v2', fixedPrice: null })] }));

            expect(text()).toContain('Precio promocional $8.500');
            expect(text()).toContain('Falta el precio promocional.');
            expect(root().querySelector('.price-edit')).toBeNull();
        });
    });

    describe('restrictions by type', () => {
        it.each(['PERCENT_OFF', 'AMOUNT_OFF', 'BUY_X_PAY_Y'] as const)('%s offers variants, products, categories and brands', async type => {
            await create(percent({ type, discountValue: type === 'BUY_X_PAY_Y' ? null : 20, buyQty: type === 'BUY_X_PAY_Y' ? 2 : null, payQty: type === 'BUY_X_PAY_Y' ? 1 : null }));

            expect(tabs()).toEqual(['Variantes específicas', 'Productos completos', 'Categorías completas', 'Marcas completas']);
            expect(text()).not.toContain('solo admite variantes específicas');
        });

        it('FIXED_PRICE offers only variants and explains why', async () => {
            await create(fixed());

            expect(tabs()).toEqual(['Variantes específicas']);
            expect(text()).toContain('solo admite variantes específicas, cada una con su precio promocional');
            expect(root().querySelector('app-target-picker')).toBeNull();
        });

        it('never sends a whole product, category or brand to a fixed price promotion', async () => {
            await create(fixed());

            await component.pickTarget('CATEGORY', { id: 'c1', name: 'Tintos', detail: '' });

            expect(service['addScopes']).not.toHaveBeenCalled();
        });

        it('falls back to variants when the type changes and the open tab no longer exists', async () => {
            await create(percent());
            component.selectTab('BRAND');
            fixture.detectChanges();
            expect(root().querySelector('app-target-picker')).not.toBeNull();

            update(fixed());

            expect(tabs()).toEqual(['Variantes específicas']);
            expect(root().querySelector('app-variant-picker')).not.toBeNull();
            expect(root().querySelector('app-target-picker')).toBeNull();
        });

        it('keeps showing incompatible scopes a fixed price promotion already has, so they can be removed', async () => {
            await create(fixed({ scopes: [{ type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' }] }));

            expect(text()).toContain('Tintos');
            expect(button('Quitar')).toBeDefined();
        });
    });

    describe('variants (not fixed price)', () => {
        it('adds a variant at once with the id only, tells it and passes the updated promotion on', async () => {
            const updated = percent({ variants: [point({ variantId: 'v9' })] });
            service['addVariants'].mockReturnValue(of(updated));
            await create(percent());

            await component.pickVariant(found());

            expect(service['addVariants']).toHaveBeenCalledWith('p1', [{ variantId: 'v9' }]);
            expect(changed).toHaveBeenCalledWith(updated);
            expect(toast.show).toHaveBeenCalledWith({ variant: 'success', message: 'Se agregó «Torrontés · 375 ml».' });
            expect(component.busy()).toBeNull();
        });

        it('does not add a variant that is already in the promotion', async () => {
            await create(percent({ variants: [point({ variantId: 'v9' })] }));

            await component.pickVariant(found());

            expect(service['addVariants']).not.toHaveBeenCalled();
        });

        it('refuses an amount per unit that is not lower than the price of the variant, as the backend would', async () => {
            await create(percent({ type: 'AMOUNT_OFF', discountValue: 6000 }));

            expect(component.rejection(found({ price: 6000 }))).toContain('no es menor que su precio de lista');
            expect(component.rejection(found({ price: 6001 }))).toBeNull();

            await component.pickVariant(found({ price: 6000 }));

            expect(service['addVariants']).not.toHaveBeenCalled();
        });

        it('shows the backend rejection and keeps the screen as it was', async () => {
            service['addVariants'].mockReturnValue(throwError(() => httpError(400, 'La variante «Torrontés - 375 ml» no está activa.')));
            await create(percent());

            await component.pickVariant(found());

            expect(modal.error).toHaveBeenCalledWith('No se pudo agregar la variante', 'La variante «Torrontés - 375 ml» no está activa.');
            expect(changed).not.toHaveBeenCalled();
            expect(toast.show).not.toHaveBeenCalled();
            expect(component.busy()).toBeNull();
        });

        it('removes a variant after confirming', async () => {
            const updated = percent();
            service['removeVariant'].mockReturnValue(of(updated));
            await create(percent({ variants: [point()] }));

            button('Quitar')!.click();
            await vi.waitFor(() => expect(changed).toHaveBeenCalled());

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                title: 'Quitar variante', variant: 'danger', message: expect.stringContaining('Malbec · 750 ml')
            }));
            expect(service['removeVariant']).toHaveBeenCalledWith('p1', 'v1');
            expect(changed).toHaveBeenCalledWith(updated);
            expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ message: 'Se quitó «Malbec · 750 ml».' }));
        });

        it('does nothing when the removal is not confirmed', async () => {
            modal.confirm.mockResolvedValue(false);
            await create(percent({ variants: [point()] }));

            await component.removeVariant(component.promotion().variants[0]);

            expect(service['removeVariant']).not.toHaveBeenCalled();
            expect(changed).not.toHaveBeenCalled();
        });

        it('shows why the backend does not let the last scope of an active promotion go', async () => {
            service['removeVariant'].mockReturnValue(throwError(() => httpError(409, 'No se puede quitar el último alcance de una promoción activa.')));
            await create(percent({ active: true, status: 'ACTIVE', variants: [point()] }));

            await component.removeVariant(component.promotion().variants[0]);

            expect(modal.error).toHaveBeenCalledWith('No se pudo quitar la variante', 'No se puede quitar el último alcance de una promoción activa.');
            expect(changed).not.toHaveBeenCalled();
        });
    });

    describe('variants of a fixed price promotion', () => {
        it('waits for the promotional price before adding the variant', async () => {
            await create(fixed());

            await component.pickVariant(found());
            fixture.detectChanges();

            expect(service['addVariants']).not.toHaveBeenCalled();
            expect(text()).toContain('Falta el precio promocional');
            expect(root().querySelector('#pending-v9')).not.toBeNull();
        });

        it('does not stage the same variant twice', async () => {
            await create(fixed());

            await component.pickVariant(found());
            await component.pickVariant(found());

            expect(component.pending()).toHaveLength(1);
        });

        it('adds the staged variants with their prices as numbers, all in one request', async () => {
            const updated = fixed({ variants: [point({ variantId: 'v9', fixedPrice: 5500 }), point({ variantId: 'v8', fixedPrice: 7000 })] });
            service['addVariants'].mockReturnValue(of(updated));
            await create(fixed());
            await component.pickVariant(found());
            await component.pickVariant(found({ id: 'v8', price: 9000, attribute: '750 ml' }));
            component.setPendingPrice('v9', '5500');
            component.setPendingPrice('v8', '7000,50');

            await component.confirmPending();

            expect(service['addVariants']).toHaveBeenCalledTimes(1);
            expect(service['addVariants']).toHaveBeenCalledWith('p1', [{ variantId: 'v9', fixedPrice: 5500 }, { variantId: 'v8', fixedPrice: 7000.5 }]);
            expect(changed).toHaveBeenCalledWith(updated);
            expect(component.pending()).toHaveLength(0);
        });

        it.each([
            ['', 'Indicá el precio promocional.'],
            ['0', 'El precio promocional debe ser mayor que 0.'],
            ['-3', 'El precio promocional debe ser mayor que 0.'],
            ['5500,555', 'El precio promocional admite hasta 2 decimales.'],
            ['abc', 'El precio promocional tiene que ser un número.'],
            ['6000', 'Tiene que ser menor que el precio de lista (6000).'],
            ['9000', 'Tiene que ser menor que el precio de lista (6000).']
        ])('rejects the price "%s" before sending anything', async (price, message) => {
            await create(fixed());
            await component.pickVariant(found());
            component.setPendingPrice('v9', price);

            await component.confirmPending();
            fixture.detectChanges();

            expect(service['addVariants']).not.toHaveBeenCalled();
            expect(text()).toContain(message);
            expect(component.pending()).toHaveLength(1);
        });

        it('does not add any variant while one of the prices is wrong', async () => {
            await create(fixed());
            await component.pickVariant(found());
            await component.pickVariant(found({ id: 'v8' }));
            component.setPendingPrice('v9', '5000');

            await component.confirmPending();

            expect(service['addVariants']).not.toHaveBeenCalled();
        });

        it('discards one staged variant or all of them', async () => {
            await create(fixed());
            await component.pickVariant(found());
            await component.pickVariant(found({ id: 'v8' }));

            component.discardPending('v9');
            expect(component.pending().map((item: any) => item.variant.id)).toEqual(['v8']);

            component.discardPending();
            expect(component.pending()).toHaveLength(0);
        });

        it('keeps the staged variants when the backend rejects them', async () => {
            service['addVariants'].mockReturnValue(throwError(() => httpError(400, 'El precio promocional de «Torrontés - 375 ml» debe ser menor que su precio minorista (6000).')));
            await create(fixed());
            await component.pickVariant(found());
            component.setPendingPrice('v9', '5500');

            await component.confirmPending();

            expect(modal.error).toHaveBeenCalledWith('No se pudieron agregar las variantes', expect.stringContaining('debe ser menor'));
            expect(component.pending()).toHaveLength(1);
        });

        it('warns about the variants that still have no price, and lists them as missing', async () => {
            await create(fixed({ variants: [point({ fixedPrice: 8500 }), point({ variantId: 'v2' }), point({ variantId: 'v3' })] }));

            expect(component.missingPrices()).toBe(2);
            expect(text()).toContain('Faltan 2 precios promocionales');
            expect(text()).toContain('no se puede activar');
            expect(root().querySelectorAll('.scope-item.missing')).toHaveLength(2);
        });

        it('shows no warning once every variant has its price', async () => {
            await create(fixed({ variants: [point({ fixedPrice: 8500 })] }));

            expect(component.missingPrices()).toBe(0);
            expect(text()).not.toContain('Faltan');
            expect(root().querySelectorAll('.scope-item.missing')).toHaveLength(0);
        });

        it('shows no price warning for the other types', async () => {
            await create(percent({ variants: [point()] }));

            expect(component.missingPrices()).toBe(0);
        });
    });

    describe('changing the price of a variant that is already there', () => {
        const withPrices = () => fixed({ variants: [point({ fixedPrice: 8500 }), point({ variantId: 'v2', fixedPrice: null })] });
        const priceInput = (id: string): HTMLInputElement => root().querySelector<HTMLInputElement>(`#price-${id}`)!;
        const typePrice = (id: string, value: string) => {
            priceInput(id).value = value;
            priceInput(id).dispatchEvent(new Event('input'));
            fixture.detectChanges();
        };

        it('shows the current price and an empty field for a missing one', async () => {
            await create(withPrices());

            expect(priceInput('v1').value).toBe('8500');
            expect(priceInput('v2').value).toBe('');
        });

        it('saves only what changed, sending the id and the price', async () => {
            const updated = fixed({ variants: [point({ fixedPrice: 9000 })] });
            service['addVariants'].mockReturnValue(of(updated));
            await create(withPrices());

            expect((button('Guardar precio') as HTMLButtonElement).disabled).toBe(true);

            typePrice('v1', '9000');
            const save = Array.from(root().querySelectorAll('button')).filter(candidate => candidate.textContent?.includes('Guardar precio'))[0];
            expect(save.disabled).toBe(false);
            save.click();
            await vi.waitFor(() => expect(changed).toHaveBeenCalled());

            expect(service['addVariants']).toHaveBeenCalledWith('p1', [{ variantId: 'v1', fixedPrice: 9000 }]);
            expect(changed).toHaveBeenCalledWith(updated);
            expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ message: 'Precio de «Malbec · 750 ml» guardado.' }));
        });

        it('completes the price of a variant that was missing', async () => {
            await create(withPrices());
            typePrice('v2', '7500');

            await component.savePrice(component.promotion().variants[1]);

            expect(service['addVariants']).toHaveBeenCalledWith('p1', [{ variantId: 'v2', fixedPrice: 7500 }]);
        });

        it.each([['0'], ['-1'], ['12,345'], ['abc'], ['10000'], ['']])('does not save the price "%s"', async value => {
            await create(withPrices());
            typePrice('v1', value);

            await component.savePrice(component.promotion().variants[0]);

            expect(service['addVariants']).not.toHaveBeenCalled();
        });

        it('shows the problem of the price while it is being edited', async () => {
            await create(withPrices());
            typePrice('v1', '10000');

            expect(text()).toContain('Tiene que ser menor que el precio de lista (10000)');
            expect(priceInput('v1').getAttribute('aria-invalid')).toBe('true');
        });

        it('tells which variants still miss their price', async () => {
            await create(withPrices());

            expect(text()).toContain('Falta el precio promocional.');
        });

        it('shows the backend error and keeps what the person typed', async () => {
            service['addVariants'].mockReturnValue(throwError(() => httpError(400, 'El precio promocional es demasiado grande.')));
            await create(withPrices());
            typePrice('v1', '9000');

            await component.savePrice(component.promotion().variants[0]);

            expect(modal.error).toHaveBeenCalledWith('No se pudo guardar el precio', 'El precio promocional es demasiado grande.');
            expect(component.priceText(component.promotion().variants[0])).toBe('9000');
        });
    });

    describe('whole products, categories and brands', () => {
        it('adds a category and tells it', async () => {
            const updated = percent({ scopes: [{ type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' }] });
            service['addScopes'].mockReturnValue(of(updated));
            await create(percent());
            component.selectTab('CATEGORY');
            fixture.detectChanges();

            await component.pickTarget('CATEGORY', { id: 'c1', name: 'Tintos', detail: '' });

            expect(service['addScopes']).toHaveBeenCalledWith('p1', [{ type: 'CATEGORY', targetId: 'c1' }]);
            expect(changed).toHaveBeenCalledWith(updated);
            expect(toast.show).toHaveBeenCalledWith({ variant: 'success', message: 'Se asoció categoría «Tintos».' });
        });

        it.each([['PRODUCT', 'producto'], ['BRAND', 'marca']] as const)('adds a %s', async (type, label) => {
            await create(percent());

            await component.pickTarget(type, { id: 'x1', name: 'Algo', detail: '' });

            expect(service['addScopes']).toHaveBeenCalledWith('p1', [{ type, targetId: 'x1' }]);
            expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ message: `Se asoció ${label} «Algo».` }));
        });

        it('does not add what is already associated', async () => {
            await create(percent({ scopes: [{ type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' }] }));

            await component.pickTarget('CATEGORY', { id: 'c1', name: 'Tintos', detail: '' });

            expect(service['addScopes']).not.toHaveBeenCalled();
        });

        it('allows the same id in another kind (a product and a brand are different things)', async () => {
            await create(percent({ scopes: [{ type: 'CATEGORY', targetId: 'same', targetName: 'Tintos' }] }));

            await component.pickTarget('BRAND', { id: 'same', name: 'Trapiche', detail: '' });

            expect(service['addScopes']).toHaveBeenCalledTimes(1);
        });

        it('marks as associated in the picker what the promotion already has', async () => {
            await create(percent({ scopes: [{ type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' }] }));
            component.selectTab('CATEGORY');
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();

            const picker = root().querySelector('app-target-picker')!;

            expect(picker.textContent).toContain('Ya asociada');
        });

        it('removes a scope after confirming, saying what stops being covered', async () => {
            const updated = percent();
            service['removeScope'].mockReturnValue(of(updated));
            await create(percent({ scopes: [{ type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' }] }));

            button('Quitar')!.click();
            await vi.waitFor(() => expect(changed).toHaveBeenCalled());

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                title: 'Quitar marca',
                variant: 'danger',
                message: '¿Querés quitar marca «Trapiche» de la promoción?',
                detail: expect.stringContaining('también las que se creen después')
            }));
            expect(service['removeScope']).toHaveBeenCalledWith('p1', 'BRAND', 'b1');
            expect(changed).toHaveBeenCalledWith(updated);
        });

        it('does nothing when the removal is not confirmed', async () => {
            modal.confirm.mockResolvedValue(false);
            await create(percent({ scopes: [{ type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' }] }));

            await component.removeScope(component.promotion().scopes[0]);

            expect(service['removeScope']).not.toHaveBeenCalled();
        });

        it('shows the backend error when adding or removing fails', async () => {
            service['addScopes'].mockReturnValue(throwError(() => httpError(400, 'La categoría «Tintos» no está activa.')));
            service['removeScope'].mockReturnValue(throwError(() => httpError(409, 'No se puede quitar el último alcance de una promoción activa.')));
            await create(percent({ active: true, status: 'ACTIVE', scopes: [{ type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' }] }));

            await component.pickTarget('PRODUCT', { id: 'x', name: 'Algo', detail: '' });
            expect(modal.error).toHaveBeenLastCalledWith('No se pudo agregar', 'La categoría «Tintos» no está activa.');

            await component.removeScope(component.promotion().scopes[0]);
            expect(modal.error).toHaveBeenLastCalledWith('No se pudo quitar', 'No se puede quitar el último alcance de una promoción activa.');
            expect(changed).not.toHaveBeenCalled();
        });
    });

    describe('one operation at a time', () => {
        it('ignores a second operation while one is in progress, and blocks the controls', async () => {
            const pending = new Subject<Promotion>();
            service['addScopes'].mockReturnValue(pending);
            await create(percent({ variants: [point()] }));

            const first = component.pickTarget('BRAND', { id: 'b1', name: 'Trapiche', detail: '' });
            fixture.detectChanges();

            expect(component.busy()).toBe('add-BRAND');
            expect((button('Quitar') as HTMLButtonElement).disabled).toBe(true);

            await component.pickTarget('CATEGORY', { id: 'c1', name: 'Tintos', detail: '' });
            expect(service['addScopes']).toHaveBeenCalledTimes(1);

            pending.next(percent());
            pending.complete();
            await first;

            expect(component.busy()).toBeNull();
        });
    });

    describe('the screen follows the promotion it receives', () => {
        it('shows the new scopes when the parent passes the updated promotion', async () => {
            await create(percent());
            expect(text()).toContain('Todavía no tiene');

            update(percent({ scopes: [{ type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' }] }));

            expect(text()).not.toContain('Todavía no tiene');
            expect(text()).toContain('Tintos');
        });
    });
});
