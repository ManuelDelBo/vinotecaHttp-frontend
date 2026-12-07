import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { Promotion } from '../../../models/promotion';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { PromotionService } from '../../../services/promotion.service';
import { nowInArgentina } from '../../../shared/datetime/local-datetime';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { campaignFixture, httpError, pageOf, promotionFixture } from '../../../testing/campaign-fixtures';
import { PromotionForm } from './promotion-form';

/** Mañana a las 10:00 y pasado a las 18:30 (hora de Argentina): siempre válidas para crear. */
const LOCKED = '11111111-2222-4333-8444-555555555555';

const future = () => {
    const day = (offset: number) => {
        const date = new Date(nowInArgentina().slice(0, 10) + 'T12:00:00Z');
        date.setUTCDate(date.getUTCDate() + offset);
        return date.toISOString().slice(0, 10);
    };

    return { start: `${day(1)}T10:00`, end: `${day(2)}T18:30`, day };
};

const point = (overrides: Partial<Promotion['variants'][number]> = {}) =>
    ({ variantId: 'v1', productId: 'pr1', productName: 'Malbec', attribute: '750 ml', price: 10000, fixedPrice: null, participating: true, ...overrides });

describe('PromotionForm', () => {
    let fixture: ComponentFixture<PromotionForm>;
    let component: any;
    let service: Record<string, ReturnType<typeof vi.fn>>;
    let campaigns: Record<string, ReturnType<typeof vi.fn>>;
    let modal: { confirm: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
    let toast: { show: ReturnType<typeof vi.fn> };
    let permissions: string[];
    let navigateByUrl: ReturnType<typeof vi.fn>;

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');
    const el = <T extends HTMLElement>(selector: string): T | null => root().querySelector<T>(selector);

    const create = async (params: Record<string, string> = {}, query: Record<string, string> = {}) => {
        await TestBed.configureTestingModule({
            imports: [PromotionForm],
            providers: [
                provideRouter([]),
                provideHttpClient(),
                provideHttpClientTesting(),
                { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(params), queryParamMap: convertToParamMap(query) } } },
                { provide: PromotionService, useValue: service },
                { provide: CampaignService, useValue: campaigns },
                { provide: ModalService, useValue: modal },
                { provide: ToastService, useValue: toast },
                { provide: AuthService, useValue: { hasPermission: (permission: string) => permissions.includes(permission) } }
            ]
        }).compileComponents();

        navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true) as unknown as ReturnType<typeof vi.fn>;

        fixture = TestBed.createComponent(PromotionForm);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    const fill = (values: Record<string, string> = {}) => {
        const { start, end } = future();

        component.form.patchValue({ name: 'Promo', type: 'PERCENT_OFF', discountValue: '20', startAt: start, endAt: end, ...values });
        fixture.detectChanges();
    };

    const save = async () => {
        await component.save();
        fixture.detectChanges();
    };

    beforeEach(() => {
        permissions = ['PROMOTION_CREATE', 'PROMOTION_UPDATE', 'PROMOTION_READ', 'CAMPAIGN_LIST', 'CAMPAIGN_READ'];
        service = {
            getById: vi.fn().mockReturnValue(of(promotionFixture({ id: 'p1' }))),
            create: vi.fn().mockReturnValue(of(promotionFixture({ id: 'new', name: 'Promo' }))),
            update: vi.fn().mockReturnValue(of(promotionFixture({ id: 'p1', name: 'Promo' })))
        };
        campaigns = {
            list: vi.fn().mockReturnValue(of(pageOf([
                campaignFixture({ id: 'c1', name: 'Hot Sale', startAt: '2030-01-01T00:00:00', endAt: '2030-01-31T23:59:00' }),
                campaignFixture({ id: 'c2', name: 'Navidad' })
            ]))),
            getById: vi.fn().mockImplementation((id: string) =>
                of(campaignFixture({ id, name: 'Hot Sale', startAt: '2030-01-01T00:00:00', endAt: '2030-01-31T23:59:00' })))
        };
        modal = { confirm: vi.fn().mockResolvedValue(true), error: vi.fn().mockResolvedValue(true) };
        toast = { show: vi.fn() };
    });

    describe('creating: dynamic fields', () => {
        it('starts empty, without a type, and says the promotion is created inactive and without scopes', async () => {
            await create();

            expect(text()).toContain('Nueva promoción');
            expect(text()).toContain('La promoción se crea desactivada');
            expect(component.form.getRawValue()).toMatchObject({ name: '', type: '', discountValue: '', campaignId: '' });
            expect(el('#promotion-discount')).toBeNull();
            expect(el('#promotion-buy')).toBeNull();
            expect(text()).toContain('Crear promoción');
        });

        it('offers the four types', async () => {
            await create();

            const options = Array.from(root().querySelectorAll('#promotion-type option')).map(option => option.textContent?.trim());

            expect(options).toEqual([
                'Elegí un tipo', 'Porcentaje de descuento', 'Descuento fijo por unidad', 'Precio fijo', 'Llevá X y pagá Y (2x1, 3x2)'
            ]);
        });

        it('PERCENT_OFF shows only the percentage', async () => {
            await create();
            fill({ type: 'PERCENT_OFF' });

            expect(text()).toContain('Porcentaje de descuento (%)');
            expect(el('#promotion-discount')).not.toBeNull();
            expect(el('#promotion-buy')).toBeNull();
            expect(el('#promotion-pay')).toBeNull();
        });

        it('AMOUNT_OFF shows only the amount per unit', async () => {
            await create();
            fill({ type: 'AMOUNT_OFF' });

            expect(text()).toContain('Descuento por unidad ($)');
            expect(el('#promotion-discount')).not.toBeNull();
            expect(el('#promotion-buy')).toBeNull();
        });

        it('FIXED_PRICE shows no value or quantities and explains that the price goes by variant', async () => {
            await create();
            fill({ type: 'FIXED_PRICE' });

            expect(el('#promotion-discount')).toBeNull();
            expect(el('#promotion-buy')).toBeNull();
            expect(text()).toContain('el precio promocional se define en cada variante');
        });

        it('BUY_X_PAY_Y shows only the quantities', async () => {
            await create();
            fill({ type: 'BUY_X_PAY_Y' });

            expect(el('#promotion-discount')).toBeNull();
            expect(el('#promotion-buy')).not.toBeNull();
            expect(el('#promotion-pay')).not.toBeNull();
        });

        it('shows the hint of the chosen type', async () => {
            await create();
            fill({ type: 'BUY_X_PAY_Y' });

            expect(text()).toContain('Se cuentan las unidades de la misma variante');
        });
    });

    describe('creating: each type', () => {
        it('creates PERCENT_OFF with the percentage as a number and no other type fields', async () => {
            await create();
            const { start, end } = future();
            fill({ name: 'Diez por ciento', type: 'PERCENT_OFF', discountValue: '12,5', buyQty: '9', payQty: '9' });

            await save();

            expect(service['create']).toHaveBeenCalledTimes(1);
            expect(service['create']).toHaveBeenCalledWith({
                name: 'Diez por ciento', type: 'PERCENT_OFF', discountValue: 12.5, startAt: start, endAt: end, campaignId: null
            });
        });

        it('creates AMOUNT_OFF', async () => {
            await create();
            const { start, end } = future();
            fill({ type: 'AMOUNT_OFF', discountValue: '1500' });

            await save();

            expect(service['create']).toHaveBeenCalledWith({
                name: 'Promo', type: 'AMOUNT_OFF', discountValue: 1500, startAt: start, endAt: end, campaignId: null
            });
        });

        it('creates FIXED_PRICE without value, quantities, variants or scopes', async () => {
            await create();
            const { start, end } = future();
            fill({ type: 'FIXED_PRICE', discountValue: '50' });

            await save();

            const request = service['create'].mock.calls[0][0];

            expect(request).toEqual({ name: 'Promo', type: 'FIXED_PRICE', startAt: start, endAt: end, campaignId: null });
            expect(request).not.toHaveProperty('variants');
            expect(request).not.toHaveProperty('scopes');
        });

        it('creates BUY_X_PAY_Y with whole quantities', async () => {
            await create();
            const { start, end } = future();
            fill({ name: '3x2', type: 'BUY_X_PAY_Y', discountValue: '', buyQty: '3', payQty: '2' });

            await save();

            expect(service['create']).toHaveBeenCalledWith({
                name: '3x2', type: 'BUY_X_PAY_Y', buyQty: 3, payQty: 2, startAt: start, endAt: end, campaignId: null
            });
        });

        it('tells the result and goes to the detail of the new promotion', async () => {
            await create();
            fill();

            await save();

            expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success', message: 'Promoción "Promo" creada.' }));
            expect(navigateByUrl).toHaveBeenCalledWith('/management/promotions/new');
            expect(component.saving()).toBe(false);
        });

        it('goes to the list when the person cannot read the detail', async () => {
            permissions = ['PROMOTION_CREATE'];
            await create();
            fill();

            await save();

            expect(navigateByUrl).toHaveBeenCalledWith('/management/promotions');
        });
    });

    describe('initial scopes (creating)', () => {
        const variant = (overrides: Record<string, unknown> = {}) =>
            ({ variantId: 'v1', productName: 'Malbec', attribute: '750 ml', price: 10000, fixedPrice: '', ...overrides });
        const category = { type: 'CATEGORY', targetId: 'c1', name: 'Tintos' };
        const brand = { type: 'BRAND', targetId: 'b1', name: 'Trapiche' };

        it('shows the section only when creating', async () => {
            await create();
            expect(el('app-scope-draft')).not.toBeNull();
            expect(text()).toContain('A qué se aplica la promoción');

            TestBed.resetTestingModule();
            await create({ id: 'p1' });
            expect(el('app-scope-draft')).toBeNull();
        });

        it('sends the chosen variants and scopes in the SAME request as the data', async () => {
            await create();
            const { start, end } = future();
            fill({ type: 'PERCENT_OFF', discountValue: '15' });
            component.draftVariants.set([variant(), variant({ variantId: 'v2' })]);
            component.draftScopes.set([category, brand]);

            await save();

            expect(service['create']).toHaveBeenCalledTimes(1);
            expect(service['create']).toHaveBeenCalledWith({
                name: 'Promo', type: 'PERCENT_OFF', discountValue: 15, startAt: start, endAt: end, campaignId: null,
                variants: [{ variantId: 'v1' }, { variantId: 'v2' }],
                scopes: [{ type: 'CATEGORY', targetId: 'c1' }, { type: 'BRAND', targetId: 'b1' }]
            });
        });

        it('sends the price of each variant in a fixed price promotion, as numbers', async () => {
            await create();
            const { start, end } = future();
            fill({ type: 'FIXED_PRICE' });
            component.draftVariants.set([variant({ fixedPrice: '8500' }), variant({ variantId: 'v2', fixedPrice: '7000,5' })]);

            await save();

            expect(service['create']).toHaveBeenCalledWith({
                name: 'Promo', type: 'FIXED_PRICE', startAt: start, endAt: end, campaignId: null,
                variants: [{ variantId: 'v1', fixedPrice: 8500 }, { variantId: 'v2', fixedPrice: 7000.5 }]
            });
        });

        it('does not send prices for the other types', async () => {
            await create();
            fill({ type: 'BUY_X_PAY_Y', discountValue: '', buyQty: '2', payQty: '1' });
            component.draftVariants.set([variant({ fixedPrice: '8500' })]);

            await save();

            expect(service['create'].mock.calls[0][0].variants).toEqual([{ variantId: 'v1' }]);
        });

        it('does not save a fixed price promotion while a variant has no valid price, and says so', async () => {
            await create();
            fill({ type: 'FIXED_PRICE' });
            component.draftVariants.set([variant({ fixedPrice: '8500' }), variant({ variantId: 'v2', fixedPrice: '' })]);

            await save();

            expect(service['create']).not.toHaveBeenCalled();
            expect(text()).toContain('Cada variante necesita un precio promocional válido');
            expect(text()).toContain('Indicá el precio promocional.');
        });

        it('rejects prices that are not lower than the list price', async () => {
            await create();
            fill({ type: 'FIXED_PRICE' });
            component.draftVariants.set([variant({ fixedPrice: '10000' })]);

            await save();

            expect(service['create']).not.toHaveBeenCalled();
        });

        it('does not save a fixed price promotion with whole products, categories or brands, and disables the button', async () => {
            await create();
            fill({ type: 'FIXED_PRICE' });
            component.draftScopes.set([category]);
            fixture.detectChanges();

            expect(text()).toContain('solo admite variantes específicas');
            expect(el<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);

            await save();

            expect(service['create']).not.toHaveBeenCalled();
        });

        it('becomes savable again after clearing the incompatible scopes', async () => {
            await create();
            fill({ type: 'FIXED_PRICE' });
            component.draftScopes.set([category]);
            fixture.detectChanges();

            component.draftScopes.set([]);
            fixture.detectChanges();

            expect(el<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
        });

        it('does not save an amount per unit that is not lower than the price of a chosen variant', async () => {
            await create();
            fill({ type: 'AMOUNT_OFF', discountValue: '10000' });
            component.draftVariants.set([variant()]);

            await save();

            expect(service['create']).not.toHaveBeenCalled();
            expect(text()).toContain('descuento por unidad que no es menor que su precio de lista');
        });

        it('drops the chosen whole scopes if the type ends up being fixed price? no: it blocks instead of dropping silently', async () => {
            await create();
            fill({ type: 'PERCENT_OFF' });
            component.draftScopes.set([brand]);
            component.form.patchValue({ type: 'FIXED_PRICE' });

            await save();

            expect(service['create']).not.toHaveBeenCalled();
        });

        it('creates without scopes when none were chosen (the request has no variants or scopes)', async () => {
            await create();
            fill();

            await save();

            const request = service['create'].mock.calls[0][0];

            expect(request).not.toHaveProperty('variants');
            expect(request).not.toHaveProperty('scopes');
        });

        it('does not send variants or scopes when editing', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({ id: 'p1', campaignId: null, campaignName: null })));
            await create({ id: 'p1' });
            component.draftVariants.set([variant()]);
            component.draftScopes.set([brand]);

            await save();

            expect(service['update'].mock.calls[0][1]).not.toHaveProperty('variants');
            expect(service['update'].mock.calls[0][1]).not.toHaveProperty('scopes');
        });

        it('does not submit the form when the picker searches with Enter', async () => {
            await create();
            const searchInput = el<HTMLInputElement>('app-variant-picker input')!;
            const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });

            searchInput.dispatchEvent(event);

            expect(event.defaultPrevented).toBe(true);
            expect(service['create']).not.toHaveBeenCalled();
        });
    });

    describe('validations', () => {
        it('does not save an empty form and shows what is missing', async () => {
            await create();

            await save();

            expect(service['create']).not.toHaveBeenCalled();
            expect(text()).toContain('El nombre es obligatorio.');
            expect(text()).toContain('Elegí el tipo de promoción.');
            expect(text()).toContain('Elegí la fecha y hora de inicio.');
        });

        it('rejects a name made only of spaces', async () => {
            await create();
            fill({ name: '   ' });

            await save();

            expect(service['create']).not.toHaveBeenCalled();
            expect(text()).toContain('El nombre es obligatorio.');
        });

        it.each([
            ['PERCENT_OFF', '150', 'El porcentaje no puede superar 100.'],
            ['PERCENT_OFF', '0', 'El porcentaje debe ser mayor que 0.'],
            ['PERCENT_OFF', '', 'Indicá el porcentaje.'],
            ['PERCENT_OFF', '12.345', 'El porcentaje admite hasta 2 decimales.'],
            ['AMOUNT_OFF', '-5', 'El importe a descontar por unidad debe ser mayor que 0.'],
            ['AMOUNT_OFF', 'abc', 'El importe a descontar por unidad tiene que ser un número.']
        ])('rejects %s with value "%s"', async (type, value, message) => {
            await create();
            fill({ type, discountValue: value });

            await save();

            expect(service['create']).not.toHaveBeenCalled();
            expect(text()).toContain(message);
        });

        it.each([
            ['', '', 'Indicá cuántas unidades se llevan.', 'Indicá cuántas unidades se pagan.'],
            ['1', '1', 'Las unidades que se llevan van de 2 a 100.', 'Se pagan menos unidades de las que se llevan'],
            ['3', '3', null, 'Se pagan menos unidades de las que se llevan (2x1, 3x2).'],
            ['2.5', '1', 'Tiene que ser un número entero.', null],
            ['101', '1', 'Las unidades que se llevan van de 2 a 100.', null]
        ])('rejects the quantities %s x %s', async (buy, pay, buyMessage, payMessage) => {
            await create();
            fill({ type: 'BUY_X_PAY_Y', buyQty: buy, payQty: pay });

            await save();

            expect(service['create']).not.toHaveBeenCalled();
            if (buyMessage) {
                expect(text()).toContain(buyMessage);
            }
            if (payMessage) {
                expect(text()).toContain(payMessage);
            }
        });

        it('only validates the fields of the chosen type', async () => {
            await create();
            fill({ type: 'FIXED_PRICE', discountValue: '999', buyQty: '1', payQty: '9' });

            await save();

            expect(service['create']).toHaveBeenCalledTimes(1);
        });

        it('shows the error of a field in real time, once it was touched, not before', async () => {
            await create();
            fill({ type: 'PERCENT_OFF', discountValue: '500' });

            expect(text()).not.toContain('El porcentaje no puede superar 100.');

            component.form.controls.discountValue.markAsTouched();
            fixture.detectChanges();

            expect(text()).toContain('El porcentaje no puede superar 100.');
            expect(el('#promotion-discount')?.getAttribute('aria-invalid')).toBe('true');

            // Como lo hace la persona: escribiendo en el campo.
            const input = el<HTMLInputElement>('#promotion-discount')!;
            input.value = '50';
            input.dispatchEvent(new Event('input'));
            fixture.detectChanges();

            expect(text()).not.toContain('El porcentaje no puede superar 100.');
        });

        it('rejects an end that is not after the start and an end in the past', async () => {
            await create();
            const { start } = future();

            fill({ startAt: start, endAt: start });
            await save();
            expect(text()).toContain('El fin tiene que ser posterior al inicio.');

            fill({ startAt: '2020-01-01T10:00', endAt: '2020-01-02T10:00' });
            await save();
            expect(text()).toContain('El fin tiene que ser una fecha y hora futura.');
            expect(service['create']).not.toHaveBeenCalled();
        });

        it('limits the name to 255 characters', async () => {
            await create();

            expect(el('#promotion-name')?.getAttribute('maxlength')).toBe('255');
        });
    });

    describe('campaign', () => {
        it('offers the campaigns, with "independent" as the default', async () => {
            await create();

            const options = Array.from(root().querySelectorAll('#promotion-campaign option')).map(option => option.textContent?.trim());

            expect(options).toEqual(['Ninguna (promoción independiente)', 'Hot Sale', 'Navidad']);
            expect(component.form.controls.campaignId.value).toBe('');
        });

        it('sends the chosen campaign', async () => {
            await create();
            fill({ campaignId: 'c2' });

            await save();

            expect(service['create']).toHaveBeenCalledWith(expect.objectContaining({ campaignId: 'c2' }));
        });

        it('starts from the validity of the campaign when no dates were chosen yet', async () => {
            await create();
            const select = el<HTMLSelectElement>('#promotion-campaign')!;

            select.value = 'c1';
            select.dispatchEvent(new Event('change'));
            fixture.detectChanges();

            expect(component.form.controls.startAt.value).toBe('2030-01-01T00:00');
            expect(component.form.controls.endAt.value).toBe('2030-01-31T23:59');
        });

        it('keeps the dates already chosen when a campaign is picked', async () => {
            await create();
            fill();
            const { start, end } = future();
            const select = el<HTMLSelectElement>('#promotion-campaign')!;

            select.value = 'c1';
            select.dispatchEvent(new Event('change'));

            expect(component.form.controls.startAt.value).toBe(start);
            expect(component.form.controls.endAt.value).toBe(end);
        });

        it('rejects dates outside the campaign validity and says which ones are allowed', async () => {
            await create();
            fill({ campaignId: 'c1', startAt: '2029-12-30T10:00', endAt: '2030-01-10T10:00' });

            await save();

            expect(service['create']).not.toHaveBeenCalled();
            expect(text()).toContain('La vigencia tiene que estar dentro de la de la campaña (01/01/2030 00:00 a 31/01/2030 23:59).');
        });

        it('rejects an end after the end of the campaign', async () => {
            await create();
            fill({ campaignId: 'c1', startAt: '2030-01-10T10:00', endAt: '2030-02-10T10:00' });

            await save();

            expect(text()).toContain('dentro de la de la campaña');
        });

        it('accepts dates inside the campaign, borders included', async () => {
            await create();
            fill({ campaignId: 'c1', startAt: '2030-01-01T00:00', endAt: '2030-01-31T23:59' });

            await save();

            expect(service['create']).toHaveBeenCalledWith(expect.objectContaining({ campaignId: 'c1' }));
        });

        it('shows the allowed window in the hint', async () => {
            await create();
            fill({ campaignId: 'c1' });

            expect(text()).toContain('tiene que quedar entre 01/01/2030 00:00 y 31/01/2030 23:59');
        });

        it('has no selector without permission to list campaigns', async () => {
            permissions = ['PROMOTION_CREATE'];
            await create();

            expect(campaigns['list']).not.toHaveBeenCalled();
            expect(el('#promotion-campaign')).toBeNull();
            expect(text()).toContain('No tenés permiso para ver las campañas');
        });

        it('warns when there are more campaigns than the selector offers', async () => {
            campaigns['list'].mockReturnValue(of(pageOf([campaignFixture({ id: 'c1' })], { totalElements: 150, totalPages: 2 })));
            await create();

            expect(text()).toContain('El selector muestra las primeras campañas');
        });
    });

    describe('creating from a campaign (?campaignId=)', () => {
        const query = { campaignId: LOCKED };

        it('loads the campaign, shows it locked and does not offer the selector', async () => {
            await create({}, query);

            expect(campaigns['getById']).toHaveBeenCalledWith(LOCKED);
            expect(el('[data-testid="locked-campaign"]')?.textContent).toContain('Hot Sale');
            expect(el('#promotion-campaign')).toBeNull();
            expect(text()).toContain('no se puede cambiar desde acá');
        });

        it('preloads the validity of the campaign and limits the dates to it', async () => {
            await create({}, query);

            expect(component.form.controls.startAt.value).toBe('2030-01-01T00:00');
            expect(component.form.controls.endAt.value).toBe('2030-01-31T23:59');
            expect(component.campaignWindow()).toEqual({ startAt: '2030-01-01T00:00', endAt: '2030-01-31T23:59' });

            fill({ name: 'Dentro', startAt: '2029-12-01T00:00', endAt: '2030-01-10T00:00' });
            await save();
            expect(text()).toContain('dentro de la de la campaña');
            expect(service['create']).not.toHaveBeenCalled();
        });

        it('creates it inside the campaign with one request', async () => {
            await create({}, query);
            fill({ startAt: '2030-01-05T00:00', endAt: '2030-01-10T00:00' });

            await save();

            expect(service['create']).toHaveBeenCalledTimes(1);
            expect(service['create']).toHaveBeenCalledWith(expect.objectContaining({ campaignId: LOCKED }));
        });

        it('goes back to the page it came from (only inside the management area)', async () => {
            await create({}, { ...query, returnUrl: '/management/campaigns/c1' });
            fill({ startAt: '2030-01-05T00:00', endAt: '2030-01-10T00:00' });

            await save();

            expect(navigateByUrl).toHaveBeenCalledWith('/management/campaigns/c1');
        });

        it('ignores a return url that leaves the management area', async () => {
            await create({}, { ...query, returnUrl: 'https://evil.example.com/management/x' });
            fill({ startAt: '2030-01-05T00:00', endAt: '2030-01-10T00:00' });

            await save();

            expect(navigateByUrl).toHaveBeenCalledWith('/management/promotions/new');
        });

        it('cancels back to the return url', async () => {
            await create({}, { ...query, returnUrl: '/management/campaigns/c1' });

            component.cancel();

            expect(navigateByUrl).toHaveBeenCalledWith('/management/campaigns/c1');
        });

        it('shows an error with a retry when the campaign cannot be loaded', async () => {
            campaigns['getById'].mockReturnValue(throwError(() => httpError(404, 'Campaign not found. ID: c1')));
            await create({}, query);

            expect(text()).toContain('Campaign not found');
            expect(el('form')).toBeNull();

            campaigns['getById'].mockReturnValue(of(campaignFixture({ id: 'c1', name: 'Hot Sale' })));
            Array.from(root().querySelectorAll('button')).find(button => button.textContent?.includes('Reintentar'))!.click();
            fixture.detectChanges();

            expect(el('form')).not.toBeNull();
        });

        it('does not lock anything when editing', async () => {
            await create({ id: 'p1' }, query);

            expect(campaigns['getById']).not.toHaveBeenCalledWith(LOCKED);
            expect(el('[data-testid="locked-campaign"]')).toBeNull();
        });

        it('ignores an id that is not a campaign id and tells it, creating as usual', async () => {
            await create({}, { campaignId: 'no-es-un-uuid', returnUrl: '/management/campaigns/x' });

            expect(campaigns['getById']).not.toHaveBeenCalled();
            expect(el('[data-testid="locked-campaign"]')).toBeNull();
            expect(el('#promotion-campaign')).not.toBeNull();
            expect(text()).toContain('La campaña indicada en el enlace no es válida');
            expect(component.form.controls.campaignId.value).toBe('');
        });

        it('shows the backend error when the campaign does not exist', async () => {
            campaigns['getById'].mockReturnValue(throwError(() => httpError(404, 'Campaign not found. ID: x')));
            await create({}, query);

            expect(text()).toContain('Campaign not found');
            expect(service['create']).not.toHaveBeenCalled();
        });

        it('cancelling goes back to the campaign and creates nothing', async () => {
            await create({}, { ...query, returnUrl: '/management/campaigns/' + LOCKED });
            fill({ startAt: '2030-01-05T00:00', endAt: '2030-01-10T00:00' });

            Array.from(root().querySelectorAll('button')).find(button => button.textContent?.trim() === 'Cancelar')!.click();

            expect(service['create']).not.toHaveBeenCalled();
            expect(navigateByUrl).toHaveBeenCalledWith('/management/campaigns/' + LOCKED);
        });

        it('falls back to the detail of the new promotion when the return url is invalid', async () => {
            await create({}, { ...query, returnUrl: '//evil.example.com/management' });
            fill({ startAt: '2030-01-05T00:00', endAt: '2030-01-10T00:00' });

            await save();

            expect(navigateByUrl).toHaveBeenCalledWith('/management/promotions/new');
        });

        it.each(['/cart', '/management/../cart', 'javascript:alert(1)', '/managementx', ''])('rejects the return url "%s"', async url => {
            await create({}, { ...query, returnUrl: url });
            fill({ startAt: '2030-01-05T00:00', endAt: '2030-01-10T00:00' });

            await save();

            expect(navigateByUrl).toHaveBeenCalledWith('/management/promotions/new');
        });

        it('keeps the campaign when the backend rejects the promotion, and shows why', async () => {
            service['create'].mockReturnValue(throwError(() => httpError(409, 'La vigencia de la promoción debe estar dentro de la de la campaña.')));
            await create({}, query);
            fill({ startAt: '2030-01-05T00:00', endAt: '2030-01-10T00:00' });

            await save();

            expect(text()).toContain('debe estar dentro de la de la campaña');
            expect(el('[data-testid="locked-campaign"]')).not.toBeNull();
            expect(component.form.controls.campaignId.value).toBe(LOCKED);
            expect(navigateByUrl).not.toHaveBeenCalled();
        });

        describe('creating each type inside the campaign, with one single request', () => {
            const variant = (overrides: Record<string, unknown> = {}) =>
                ({ variantId: 'v1', productName: 'Malbec', attribute: '750 ml', price: 10000, fixedPrice: '', ...overrides });
            const window = { startAt: '2030-01-05T00:00', endAt: '2030-01-10T00:00' };

            it('PERCENT_OFF with variants, a category and a brand', async () => {
                await create({}, { ...query, returnUrl: '/management/campaigns/' + LOCKED });
                fill({ type: 'PERCENT_OFF', discountValue: '15', ...window });
                component.draftVariants.set([variant()]);
                component.draftScopes.set([{ type: 'CATEGORY', targetId: 'c1', name: 'Tintos' }, { type: 'BRAND', targetId: 'b1', name: 'Trapiche' }]);

                await save();

                expect(service['create']).toHaveBeenCalledTimes(1);
                expect(service['create']).toHaveBeenCalledWith({
                    name: 'Promo', type: 'PERCENT_OFF', discountValue: 15, ...window, campaignId: LOCKED,
                    variants: [{ variantId: 'v1' }],
                    scopes: [{ type: 'CATEGORY', targetId: 'c1' }, { type: 'BRAND', targetId: 'b1' }]
                });
                expect(navigateByUrl).toHaveBeenCalledWith('/management/campaigns/' + LOCKED);
                expect(toast.show).toHaveBeenCalledWith({ variant: 'success', message: 'Promoción "Promo" creada.' });
            });

            it('AMOUNT_OFF with a product', async () => {
                await create({}, query);
                fill({ type: 'AMOUNT_OFF', discountValue: '1500', ...window });
                component.draftScopes.set([{ type: 'PRODUCT', targetId: 'p1', name: 'Malbec' }]);

                await save();

                expect(service['create']).toHaveBeenCalledWith({
                    name: 'Promo', type: 'AMOUNT_OFF', discountValue: 1500, ...window, campaignId: LOCKED,
                    scopes: [{ type: 'PRODUCT', targetId: 'p1' }]
                });
            });

            it('FIXED_PRICE with the price of each variant', async () => {
                await create({}, query);
                fill({ type: 'FIXED_PRICE', discountValue: '', ...window });
                component.draftVariants.set([variant({ fixedPrice: '8500' }), variant({ variantId: 'v2', fixedPrice: '9000,50' })]);

                await save();

                expect(service['create']).toHaveBeenCalledWith({
                    name: 'Promo', type: 'FIXED_PRICE', ...window, campaignId: LOCKED,
                    variants: [{ variantId: 'v1', fixedPrice: 8500 }, { variantId: 'v2', fixedPrice: 9000.5 }]
                });
            });

            it('FIXED_PRICE is not created while a variant misses its price', async () => {
                await create({}, query);
                fill({ type: 'FIXED_PRICE', discountValue: '', ...window });
                component.draftVariants.set([variant({ fixedPrice: '8500' }), variant({ variantId: 'v2' })]);

                await save();

                expect(service['create']).not.toHaveBeenCalled();
                expect(text()).toContain('Indicá el precio promocional.');
            });

            it('BUY_X_PAY_Y with a brand', async () => {
                await create({}, query);
                fill({ type: 'BUY_X_PAY_Y', discountValue: '', buyQty: '3', payQty: '2', ...window });
                component.draftScopes.set([{ type: 'BRAND', targetId: 'b1', name: 'Trapiche' }]);

                await save();

                expect(service['create']).toHaveBeenCalledWith({
                    name: 'Promo', type: 'BUY_X_PAY_Y', buyQty: 3, payQty: 2, ...window, campaignId: LOCKED,
                    scopes: [{ type: 'BRAND', targetId: 'b1' }]
                });
            });

            it('does not create anything with dates outside the campaign', async () => {
                await create({}, query);
                fill({ type: 'PERCENT_OFF', discountValue: '10', startAt: '2030-01-05T00:00', endAt: '2030-03-01T00:00' });

                await save();

                expect(service['create']).not.toHaveBeenCalled();
                expect(text()).toContain('dentro de la de la campaña');
            });
        });    });

    describe('editing', () => {
        it('loads the current data into the form', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', name: 'Liquidación', type: 'PERCENT_OFF', discountValue: 20, buyQty: null, payQty: null,
                startAt: '2030-01-05T00:00:00', endAt: '2030-01-10T23:59:00', campaignId: 'c1', campaignName: 'Hot Sale'
            })));
            await create({ id: 'p1' });

            expect(service['getById']).toHaveBeenCalledWith('p1');
            expect(text()).toContain('Editar promoción');
            expect(text()).toContain('Sus variantes y alcances no se cambian desde acá');
            expect(component.form.getRawValue()).toEqual({
                name: 'Liquidación', type: 'PERCENT_OFF', discountValue: '20', buyQty: '', payQty: '',
                startAt: '2030-01-05T00:00', endAt: '2030-01-10T23:59', campaignId: 'c1'
            });
            expect(text()).toContain('Guardar cambios');
        });

        it('loads the quantities of a BUY_X_PAY_Y', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({ id: 'p1', type: 'BUY_X_PAY_Y', buyQty: 3, payQty: 2 })));
            await create({ id: 'p1' });

            expect(el<HTMLInputElement>('#promotion-buy')?.value).toBe('3');
            expect(el<HTMLInputElement>('#promotion-pay')?.value).toBe('2');
        });

        it('saves with update, without variants or scopes, and goes back to the detail', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', type: 'PERCENT_OFF', discountValue: 20, buyQty: null, payQty: null,
                startAt: '2030-01-05T00:00:00', endAt: '2030-01-10T23:59:00', campaignId: null, campaignName: null,
                variants: [point()], scopes: [{ type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' }]
            })));
            await create({ id: 'p1' });
            component.form.patchValue({ name: 'Nuevo nombre', discountValue: '25' });

            await save();

            expect(service['create']).not.toHaveBeenCalled();
            expect(service['update']).toHaveBeenCalledWith('p1', {
                name: 'Nuevo nombre', type: 'PERCENT_OFF', discountValue: 25,
                startAt: '2030-01-05T00:00', endAt: '2030-01-10T23:59', campaignId: null
            });
            expect(service['update'].mock.calls[0][1]).not.toHaveProperty('variants');
            expect(service['update'].mock.calls[0][1]).not.toHaveProperty('scopes');
            expect(toast.show).toHaveBeenCalledWith({ variant: 'success', message: 'Promoción "Promo" actualizada.' });
            expect(navigateByUrl).toHaveBeenCalledWith('/management/promotions/p1');
        });

        it('lets a finished promotion keep its dates (no future end required if they do not change)', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', status: 'EXPIRED', startAt: '2020-01-01T00:00:00', endAt: '2020-01-31T23:59:00', campaignId: null, campaignName: null
            })));
            await create({ id: 'p1' });
            component.form.patchValue({ name: 'Solo el nombre' });

            await save();

            expect(service['update']).toHaveBeenCalledTimes(1);
        });

        it('requires a future end as soon as the dates change', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', status: 'EXPIRED', startAt: '2020-01-01T00:00:00', endAt: '2020-01-31T23:59:00', campaignId: null, campaignName: null
            })));
            await create({ id: 'p1' });
            component.form.patchValue({ endAt: '2020-02-15T23:59' });

            await save();

            expect(service['update']).not.toHaveBeenCalled();
            expect(text()).toContain('El fin tiene que ser una fecha y hora futura.');
        });

        it('shows the current campaign in the selector even if the list does not include it, and lets it change', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', campaignId: 'c9', campaignName: 'Vieja', startAt: '2030-01-05T00:00:00', endAt: '2030-01-10T23:59:00'
            })));
            campaigns['getById'].mockReturnValue(of(campaignFixture({ id: 'c9', name: 'Vieja', startAt: '2030-01-01T00:00:00', endAt: '2030-01-31T23:59:00' })));
            await create({ id: 'p1' });

            expect(Array.from(root().querySelectorAll('#promotion-campaign option')).map(option => option.textContent?.trim())).toContain('Vieja');
            expect(component.form.controls.campaignId.value).toBe('c9');

            component.form.patchValue({ campaignId: '' });
            await save();

            expect(service['update']).toHaveBeenCalledWith('p1', expect.objectContaining({ campaignId: null }));
        });

        it('validates the dates against the campaign it already belongs to', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', campaignId: 'c1', campaignName: 'Hot Sale', startAt: '2030-01-05T00:00:00', endAt: '2030-01-10T23:59:00'
            })));
            await create({ id: 'p1' });
            component.form.patchValue({ endAt: '2030-03-01T00:00' });

            await save();

            expect(service['update']).not.toHaveBeenCalled();
            expect(text()).toContain('dentro de la de la campaña');
        });

        it('shows an error with a retry when the promotion cannot be loaded', async () => {
            service['getById'].mockReturnValue(throwError(() => httpError(404, 'Promotion not found. ID: p1')));
            await create({ id: 'p1' });

            expect(text()).toContain('Promotion not found');
            expect(el('form')).toBeNull();

            service['getById'].mockReturnValue(of(promotionFixture({ id: 'p1' })));
            Array.from(root().querySelectorAll('button')).find(button => button.textContent?.includes('Reintentar'))!.click();
            fixture.detectChanges();

            expect(el('form')).not.toBeNull();
        });

        it('cancels back to the detail', async () => {
            await create({ id: 'p1' });

            component.cancel();

            expect(navigateByUrl).toHaveBeenCalledWith('/management/promotions/p1');
        });

        it('cancels to the list when creating', async () => {
            await create();

            component.cancel();

            expect(navigateByUrl).toHaveBeenCalledWith('/management/promotions');
        });
    });

    describe('changing the type of an existing promotion', () => {
        const fixedPrice = () => promotionFixture({
            id: 'p1', type: 'FIXED_PRICE', discountValue: null, buyQty: null, payQty: null, campaignId: null, campaignName: null,
            startAt: '2030-01-05T00:00:00', endAt: '2030-01-10T23:59:00',
            variants: [point({ fixedPrice: 8000 }), point({ variantId: 'v2', fixedPrice: 9000 })], scopes: []
        });

        it('shows no warning while the type does not change', async () => {
            service['getById'].mockReturnValue(of(fixedPrice()));
            await create({ id: 'p1' });

            expect(root().querySelectorAll('.alert-warn')).toHaveLength(0);
            expect(root().querySelectorAll('.alert-error')).toHaveLength(0);
        });

        it('warns that leaving fixed price deletes the promotional prices, and asks to confirm before saving', async () => {
            service['getById'].mockReturnValue(of(fixedPrice()));
            await create({ id: 'p1' });

            component.form.patchValue({ type: 'PERCENT_OFF', discountValue: '10' });
            fixture.detectChanges();

            expect(text()).toContain('Al dejar de ser de precio fijo se borran los precios promocionales de 2 variantes.');

            await save();

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                title: 'Cambiar el tipo de la promoción',
                variant: 'warning',
                detail: expect.stringContaining('se borran los precios promocionales de 2 variantes')
            }));
            expect(service['update']).toHaveBeenCalledWith('p1', expect.objectContaining({ type: 'PERCENT_OFF', discountValue: 10 }));
        });

        it('does not save when the confirmation is cancelled', async () => {
            modal.confirm.mockResolvedValue(false);
            service['getById'].mockReturnValue(of(fixedPrice()));
            await create({ id: 'p1' });
            component.form.patchValue({ type: 'AMOUNT_OFF', discountValue: '500' });

            await save();

            expect(service['update']).not.toHaveBeenCalled();
            expect(component.saving()).toBe(false);
        });

        it('does not ask for confirmation when nothing is lost', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', type: 'PERCENT_OFF', discountValue: 10, campaignId: null, campaignName: null,
                startAt: '2030-01-05T00:00:00', endAt: '2030-01-10T23:59:00'
            })));
            await create({ id: 'p1' });
            component.form.patchValue({ type: 'AMOUNT_OFF', discountValue: '500' });

            await save();

            expect(modal.confirm).not.toHaveBeenCalled();
            expect(service['update']).toHaveBeenCalledTimes(1);
        });

        it('blocks a change to fixed price while there are whole products, categories or brands', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', type: 'PERCENT_OFF', discountValue: 10, campaignId: null, campaignName: null,
                startAt: '2030-01-05T00:00:00', endAt: '2030-01-10T23:59:00', variants: [],
                scopes: [{ type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' }]
            })));
            await create({ id: 'p1' });
            component.form.patchValue({ type: 'FIXED_PRICE' });
            fixture.detectChanges();

            expect(text()).toContain('solo admite variantes específicas');
            expect(text()).toContain('1 producto, categoría o marca completo');
            expect(el<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);

            await save();

            expect(service['update']).not.toHaveBeenCalled();
        });

        it('lets the person go back to the original type and then save', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', type: 'PERCENT_OFF', discountValue: 10, campaignId: null, campaignName: null,
                startAt: '2030-01-05T00:00:00', endAt: '2030-01-10T23:59:00', variants: [],
                scopes: [{ type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' }]
            })));
            await create({ id: 'p1' });
            component.form.patchValue({ type: 'FIXED_PRICE' });
            fixture.detectChanges();
            component.form.patchValue({ type: 'PERCENT_OFF' });
            fixture.detectChanges();

            expect(el<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
            expect(root().querySelectorAll('.alert-error')).toHaveLength(0);
        });

        it('warns that the variants will need a promotional price when changing to fixed price', async () => {
            service['getById'].mockReturnValue(of(promotionFixture({
                id: 'p1', type: 'PERCENT_OFF', discountValue: 10, campaignId: null, campaignName: null,
                startAt: '2030-01-05T00:00:00', endAt: '2030-01-10T23:59:00', variants: [point()], scopes: []
            })));
            await create({ id: 'p1' });
            component.form.patchValue({ type: 'FIXED_PRICE' });
            fixture.detectChanges();

            expect(text()).toContain('tenés que indicar el precio promocional de 1 variante');
        });

        it('shows no change warnings while creating', async () => {
            await create();
            fill({ type: 'FIXED_PRICE' });

            expect(root().querySelectorAll('.alert-warn')).toHaveLength(0);
            expect(component.impact()).toEqual({ warnings: [], blocked: null });
        });
    });

    describe('backend errors and duplicates', () => {
        it('shows the backend message and stays on the form', async () => {
            service['create'].mockReturnValue(throwError(() => httpError(409, 'La vigencia de la promoción debe estar dentro de la de la campaña.')));
            await create();
            fill();

            await save();

            expect(text()).toContain('La vigencia de la promoción debe estar dentro de la de la campaña.');
            expect(navigateByUrl).not.toHaveBeenCalled();
            expect(toast.show).not.toHaveBeenCalled();
            expect(component.saving()).toBe(false);
        });

        it('names the fields the backend rejected', async () => {
            service['create'].mockReturnValue(throwError(() => httpError(400, { name: 'must not be blank', startAt: 'must not be null' })));
            await create();
            fill();

            await save();

            expect(text()).toContain('nombre');
            expect(text()).toContain('inicio');
        });

        it('shows the backend error when updating', async () => {
            service['update'].mockReturnValue(throwError(() => httpError(400, 'El porcentaje no puede superar 100.')));
            service['getById'].mockReturnValue(of(promotionFixture({ id: 'p1', campaignId: null, campaignName: null })));
            await create({ id: 'p1' });
            component.form.patchValue({ name: 'Otro' });

            await save();

            expect(text()).toContain('El porcentaje no puede superar 100.');
        });

        it('uses a generic message when the error has no text', async () => {
            service['create'].mockReturnValue(throwError(() => ({ status: 0 })));
            await create();
            fill();

            await save();

            expect(text()).toContain('No se pudo guardar la promoción.');
        });

        it('does not send twice while it is saving', async () => {
            const pending = new Subject<Promotion>();
            service['create'].mockReturnValue(pending);
            await create();
            fill();

            await save();
            fixture.detectChanges();

            expect(component.saving()).toBe(true);
            expect(el<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
            expect(text()).toContain('Guardando...');

            await save();
            await save();

            expect(service['create']).toHaveBeenCalledTimes(1);

            pending.next(promotionFixture({ id: 'new' }));
            pending.complete();
            fixture.detectChanges();

            expect(component.saving()).toBe(false);
        });

        it('cancel is disabled while saving', async () => {
            service['create'].mockReturnValue(new Subject<Promotion>());
            await create();
            fill();
            await save();

            const cancel = Array.from(root().querySelectorAll('button')).find(button => button.textContent?.trim() === 'Cancelar');

            expect(cancel?.disabled).toBe(true);
        });
    });

    it('never touches variants or scopes: the form has no controls for them', async () => {
        await create();
        fill({ type: 'PERCENT_OFF' });

        expect(Object.keys(component.form.controls)).toEqual(['name', 'type', 'discountValue', 'buyQty', 'payQty', 'startAt', 'endAt', 'campaignId']);
        expect(text()).not.toContain('Agregar variante');
    });
});
