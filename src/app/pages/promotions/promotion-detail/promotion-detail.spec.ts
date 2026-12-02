import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { Campaign } from '../../../models/campaign';
import { Promotion } from '../../../models/promotion';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { PromotionService } from '../../../services/promotion.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { campaignFixture, httpError, promotionFixture } from '../../../testing/campaign-fixtures';
import { PromotionDetail } from './promotion-detail';

const point = (overrides: Partial<Promotion['variants'][number]> = {}) =>
    ({ variantId: 'v1', productId: 'pr1', productName: 'Malbec Reserva', attribute: '750 ml', price: 10000, fixedPrice: null, participating: true, ...overrides });

describe('PromotionDetail', () => {
    let fixture: ComponentFixture<PromotionDetail>;
    let component: any;
    let service: Record<string, ReturnType<typeof vi.fn>>;
    let campaigns: Record<string, ReturnType<typeof vi.fn>>;
    let modal: { confirm: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
    let toast: { show: ReturnType<typeof vi.fn> };
    let permissions: string[];

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');
    const button = (label: string): HTMLButtonElement | undefined =>
        Array.from(root().querySelectorAll('button')).find(candidate => candidate.textContent?.trim() === label);

    const create = async (promotion: Promotion = promotionFixture()) => {
        service['getById'].mockReturnValue(of(promotion));

        await TestBed.configureTestingModule({
            imports: [PromotionDetail],
            providers: [
                provideRouter([]),
                provideHttpClient(),
                provideHttpClientTesting(),
                { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p1' }) } } },
                { provide: PromotionService, useValue: service },
                { provide: CampaignService, useValue: campaigns },
                { provide: ModalService, useValue: modal },
                { provide: ToastService, useValue: toast },
                { provide: AuthService, useValue: { hasPermission: (permission: string) => permissions.includes(permission) } }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(PromotionDetail);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    beforeEach(() => {
        permissions = ['PROMOTION_READ', 'PROMOTION_UPDATE', 'PROMOTION_ACTIVATE', 'PROMOTION_DEACTIVATE', 'CAMPAIGN_READ'];
        service = {
            getById: vi.fn(),
            activate: vi.fn().mockReturnValue(of(promotionFixture({ active: true, status: 'ACTIVE' }))),
            deactivate: vi.fn().mockReturnValue(of(promotionFixture({ active: false, status: 'INACTIVE' })))
        };
        campaigns = { getById: vi.fn().mockReturnValue(of(campaignFixture({ id: 'c1', name: 'Hot Sale' }))) };
        modal = { confirm: vi.fn().mockResolvedValue(true), error: vi.fn().mockResolvedValue(true) };
        toast = { show: vi.fn() };
    });

    describe('loading', () => {
        it('loads the promotion by the id in the url', async () => {
            await create();

            expect(service['getById']).toHaveBeenCalledWith('p1');
            expect(text()).toContain('2x1 de fin de semana');
        });

        it('shows a loading message while it arrives', async () => {
            const pending = new Subject<Promotion>();

            service['getById'].mockReturnValue(pending);
            await TestBed.configureTestingModule({
                imports: [PromotionDetail],
                providers: [
                    provideRouter([]),
                    provideHttpClient(),
                    provideHttpClientTesting(),
                provideHttpClient(),
                provideHttpClientTesting(),
                    { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p1' }) } } },
                    { provide: PromotionService, useValue: service },
                    { provide: CampaignService, useValue: campaigns },
                    { provide: ModalService, useValue: modal },
                    { provide: ToastService, useValue: toast },
                    { provide: AuthService, useValue: { hasPermission: () => true } }
                ]
            }).compileComponents();
            fixture = TestBed.createComponent(PromotionDetail);
            fixture.detectChanges();

            expect(text()).toContain('Cargando promoción');

            pending.next(promotionFixture());
            fixture.detectChanges();

            expect(text()).not.toContain('Cargando promoción');
        });

        it('shows the backend error with a retry, and retries', async () => {
            service['getById'].mockReturnValue(throwError(() => httpError(404, 'Promotion not found. ID: p1')));
            await TestBed.configureTestingModule({
                imports: [PromotionDetail],
                providers: [
                    provideRouter([]),
                    provideHttpClient(),
                    provideHttpClientTesting(),
                provideHttpClient(),
                provideHttpClientTesting(),
                    { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p1' }) } } },
                    { provide: PromotionService, useValue: service },
                    { provide: CampaignService, useValue: campaigns },
                    { provide: ModalService, useValue: modal },
                    { provide: ToastService, useValue: toast },
                    { provide: AuthService, useValue: { hasPermission: () => true } }
                ]
            }).compileComponents();
            fixture = TestBed.createComponent(PromotionDetail);
            component = fixture.componentInstance;
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(text()).toContain('Promotion not found');
            expect(root().querySelector('[role="alert"]')).not.toBeNull();
            expect(root().querySelector('.section')).toBeNull();

            service['getById'].mockReturnValue(of(promotionFixture()));
            button('Reintentar')!.click();
            fixture.detectChanges();

            expect(text()).not.toContain('Promotion not found');
            expect(text()).toContain('2x1 de fin de semana');
        });

        it('uses a generic message when the error has no text', async () => {
            service['getById'].mockReturnValue(throwError(() => ({ status: 0 })));
            await TestBed.configureTestingModule({
                imports: [PromotionDetail],
                providers: [
                    provideRouter([]),
                    provideHttpClient(),
                    provideHttpClientTesting(),
                provideHttpClient(),
                provideHttpClientTesting(),
                    { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p1' }) } } },
                    { provide: PromotionService, useValue: service },
                    { provide: CampaignService, useValue: campaigns },
                    { provide: ModalService, useValue: modal },
                    { provide: ToastService, useValue: toast },
                    { provide: AuthService, useValue: { hasPermission: () => true } }
                ]
            }).compileComponents();
            fixture = TestBed.createComponent(PromotionDetail);
            fixture.detectChanges();

            expect(text()).toContain('No se pudo cargar la promoción.');
        });
    });

    describe('the four types', () => {
        it('PERCENT_OFF', async () => {
            await create(promotionFixture({ type: 'PERCENT_OFF', discountValue: 20, buyQty: null, payQty: null, detail: '20 %' }));

            expect(text()).toContain('Porcentaje de descuento · 20 %');
            expect(text()).toContain('20 % de descuento sobre el precio de lista de cada unidad.');
        });

        it('AMOUNT_OFF', async () => {
            await create(promotionFixture({ type: 'AMOUNT_OFF', discountValue: 1500, buyQty: null, payQty: null, detail: '$ 1.500' }));

            expect(text()).toContain('Descuento fijo por unidad');
            expect(text()).toContain('$ 1.500,00 de descuento por cada unidad.');
        });

        it('FIXED_PRICE, with the promotional price of each variant', async () => {
            await create(promotionFixture({
                type: 'FIXED_PRICE', discountValue: null, buyQty: null, payQty: null, detail: 'Precio promocional',
                variants: [point({ fixedPrice: 8500 }), point({ variantId: 'v2', attribute: '1,5 L', price: 15000, fixedPrice: null })]
            }));

            expect(text()).toContain('Precio fijo');
            expect(text()).toContain('Cada variante se vende a su precio promocional.');
            expect(text()).toContain('Precio promocional');
            expect(text()).toContain('$ 8.500,00');
            expect(text()).toContain('Falta el precio promocional.');
        });

        it('BUY_X_PAY_Y', async () => {
            await create(promotionFixture({ type: 'BUY_X_PAY_Y', buyQty: 3, payQty: 2, detail: '3x2' }));

            expect(text()).toContain('Llevá X y pagá Y (2x1, 3x2) · 3x2');
            expect(text()).toContain('Llevando 3 unidades de la misma variante se pagan 2.');
        });

        it('shows the promotional price column only for FIXED_PRICE', async () => {
            await create(promotionFixture({ type: 'PERCENT_OFF', discountValue: 10, variants: [point()] }));

            expect(text()).not.toContain('Precio promocional');
            expect(text()).toContain('Precio de lista');
        });
    });

    describe('data', () => {
        it('shows the validity in Argentina time, the dates and the activation', async () => {
            await create();

            expect(text()).toContain('05/12/2026 00:00 → 07/12/2026 23:59');
            expect(text()).toContain('Activa');
            expect(text()).toContain('Creada');
            expect(text()).toContain('30/11/2026 08:00');
        });

        it('links to the campaign when the person may read campaigns', async () => {
            await create();

            const link = root().querySelector('a.link');

            expect(link?.textContent).toContain('Hot Sale');
            expect(link?.getAttribute('href')).toBe('/management/campaigns/c1');
        });

        it('shows the campaign name without a link when the person may not read campaigns', async () => {
            permissions = ['PROMOTION_READ'];
            await create();

            expect(root().querySelector('a.link')).toBeNull();
            expect(text()).toContain('Hot Sale');
            expect(campaigns['getById']).not.toHaveBeenCalled();
        });

        it('says it is independent when it has no campaign', async () => {
            await create(promotionFixture({ campaignId: null, campaignName: null, campaignSlug: null }));

            expect(text()).toContain('Independiente');
            expect(campaigns['getById']).not.toHaveBeenCalled();
        });

        it('links back to the list', async () => {
            await create();

            expect(root().querySelector('a.back-link')?.getAttribute('href')).toBe('/management/promotions');
        });
    });

    describe('variants and scopes (read only without PROMOTION_MANAGE_SCOPE)', () => {
        it('lists the point variants with product, variant, list price and whether they participate today', async () => {
            await create(promotionFixture({
                variants: [point(), point({ variantId: 'v2', productName: 'Torrontés', attribute: '375 ml', price: 5000, participating: false })]
            }));

            const rows = Array.from(root().querySelectorAll('.scope-item')).map(row => (row.textContent ?? '').replace(/\s+/g, ' ').trim());

            expect(text()).toContain('Variantes específicas (2)');
            expect(rows[0]).toContain('Malbec Reserva');
            expect(rows[0]).toContain('750 ml');
            expect(rows[0]).toContain('$ 10.000,00');
            expect(rows[0]).not.toContain('No participa');
            expect(rows[1]).toContain('Torrontés');
            expect(rows[1]).toContain('No participa hoy');
        });

        it('lists whole products, categories and brands with their names, grouped by type', async () => {
            await create(promotionFixture({
                type: 'PERCENT_OFF', discountValue: 10, variants: [],
                scopes: [
                    { type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' },
                    { type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' },
                    { type: 'CATEGORY', targetId: 'c2', targetName: 'Blancos' },
                    { type: 'PRODUCT', targetId: 'p1', targetName: 'Malbec Reserva' }
                ]
            }));

            const headings = Array.from(root().querySelectorAll('.scope-block h3')).map(heading => (heading.textContent ?? '').replace(/\s+/g, ' ').trim());

            expect(headings).toEqual(['Producto Productos completos (1)', 'Categoría Categorías completas (2)', 'Marca Marcas completas (1)']);
            expect(Array.from(root().querySelectorAll('.scope-item strong')).map(item => item.textContent?.trim()))
                .toEqual(['Malbec Reserva', 'Tintos', 'Blancos', 'Trapiche']);
            expect(root().querySelector('.scope-item[data-kind="VARIANT"]')).toBeNull();
        });

        it('shows both variants and scopes together', async () => {
            await create(promotionFixture({
                type: 'AMOUNT_OFF', discountValue: 500,
                scopes: [{ type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' }]
            }));

            expect(root().querySelector('.scope-item[data-kind="VARIANT"]')).not.toBeNull();
            expect(text()).toContain('Trapiche');
        });

        it('says so when nothing is associated yet', async () => {
            await create(promotionFixture({ active: false, status: 'INACTIVE', variants: [], scopes: [] }));

            expect(text()).toContain('Todavía no tiene variantes, productos, categorías ni marcas asociados.');
            expect(root().querySelector('.scope-item')).toBeNull();
        });

        it('has no controls to add or remove scopes without PROMOTION_MANAGE_SCOPE', async () => {
            await create(promotionFixture({ scopes: [{ type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' }] }));

            expect(text()).not.toContain('Quitar');
            expect(text()).not.toContain('Agregar');
        });
    });

    describe('scope management from the detail', () => {
        it('hosts the scopes component and offers the controls with PROMOTION_MANAGE_SCOPE', async () => {
            permissions = [...permissions, 'PROMOTION_MANAGE_SCOPE'];
            await create(promotionFixture({ variants: [point()], scopes: [] }));

            expect(root().querySelector('app-promotion-scopes')).not.toBeNull();
            expect(root().querySelector('.scope-tabs')).not.toBeNull();
            expect(button('Quitar')).toBeDefined();
        });

        it('has no scope controls without that permission', async () => {
            await create(promotionFixture({ variants: [point()], scopes: [] }));

            expect(root().querySelector('app-promotion-scopes')).not.toBeNull();
            expect(root().querySelector('.scope-tabs')).toBeNull();
            expect(button('Quitar')).toBeUndefined();
        });

        it('refreshes the whole detail with the promotion the scopes component returns', async () => {
            permissions = [...permissions, 'PROMOTION_MANAGE_SCOPE'];
            await create(promotionFixture({ active: false, status: 'INACTIVE', variants: [], scopes: [] }));
            expect(text()).toContain('Para activarla necesita al menos una variante');

            component.onScopesChanged(promotionFixture({
                active: false, status: 'INACTIVE', variants: [],
                scopes: [{ type: 'CATEGORY', targetId: 'c1', targetName: 'Tintos' }]
            }));
            fixture.detectChanges();

            expect(text()).not.toContain('Para activarla necesita al menos una variante');
            expect(text()).toContain('Tintos');
            expect(service['getById']).toHaveBeenCalledTimes(1);
        });

        it('shows the missing fixed prices of the promotion in the scopes section', async () => {
            await create(promotionFixture({
                active: false, status: 'INACTIVE', type: 'FIXED_PRICE', discountValue: null, buyQty: null, payQty: null,
                variants: [point({ fixedPrice: 100 }), point({ variantId: 'v2' })], scopes: []
            }));

            expect(text()).toContain('Faltan 1 precios promocionales');
        });
    });

    describe('effective state', () => {
        it('shows "Aplicándose" for an active, current promotion whose campaign is current', async () => {
            await create();

            expect(text()).toContain('Aplicándose');
            expect(root().querySelector('.alert-warn')).toBeNull();
        });

        it('explains why an active promotion is not applied when its campaign is not published', async () => {
            campaigns['getById'].mockReturnValue(of(campaignFixture({ id: 'c1', name: 'Hot Sale', active: false, status: 'INACTIVE' })));
            await create();

            expect(text()).toContain('Activa, no se aplica');
            expect(text()).toContain('No se está aplicando: La campaña «Hot Sale» no está publicada.');
        });

        it('says the campaign was not verified when it cannot be read', async () => {
            campaigns['getById'].mockReturnValue(throwError(() => httpError(500, 'Falla')));
            await create();

            expect(text()).toContain('Activa (campaña sin verificar)');
            expect(text()).toContain('no se pudo comprobar si su campaña «Hot Sale» la deja aplicarse');
            expect(text()).not.toContain('Falla');
        });

        it('explains when no variant takes part today', async () => {
            await create(promotionFixture({ campaignId: null, campaignName: null, variants: [point({ participating: false })] }));

            expect(text()).toContain('Ninguna de sus variantes está activa hoy');
        });

        it('shows scheduled, expired and inactive promotions with their notices', async () => {
            await create(promotionFixture({ status: 'SCHEDULED' }));
            expect(text()).toContain('Programada');
            expect(text()).toContain('empieza el 05/12/2026 00:00');
        });

        it('says an expired promotion needs new dates', async () => {
            await create(promotionFixture({ status: 'EXPIRED' }));

            expect(text()).toContain('Vencida');
            expect(text()).toContain('cambiá su vigencia');
        });

        it('tells what an inactive promotion needs before it can be activated', async () => {
            await create(promotionFixture({ active: false, status: 'INACTIVE', variants: [], scopes: [] }));
            expect(text()).toContain('Para activarla necesita al menos una variante');
        });

        it('tells that a fixed price promotion needs every price', async () => {
            await create(promotionFixture({
                active: false, status: 'INACTIVE', type: 'FIXED_PRICE', discountValue: null, buyQty: null, payQty: null,
                variants: [point({ fixedPrice: 100 }), point({ variantId: 'v2' }), point({ variantId: 'v3' })]
            }));

            expect(text()).toContain('faltan 2');
        });
    });

    describe('permissions', () => {
        it('offers activating an inactive promotion only with PROMOTION_ACTIVATE', async () => {
            await create(promotionFixture({ active: false, status: 'INACTIVE' }));

            expect(button('Activar')).toBeDefined();
            expect(button('Desactivar')).toBeUndefined();

            TestBed.resetTestingModule();
            permissions = ['PROMOTION_READ', 'PROMOTION_DEACTIVATE'];
            await create(promotionFixture({ active: false, status: 'INACTIVE' }));

            expect(button('Activar')).toBeUndefined();
            expect(button('Desactivar')).toBeUndefined();
        });

        it('offers deactivating an active promotion only with PROMOTION_DEACTIVATE', async () => {
            await create();

            expect(button('Desactivar')).toBeDefined();
            expect(button('Activar')).toBeUndefined();

            TestBed.resetTestingModule();
            permissions = ['PROMOTION_READ', 'PROMOTION_ACTIVATE'];
            await create();

            expect(button('Desactivar')).toBeUndefined();
        });

        it('shows the edit link only with PROMOTION_UPDATE', async () => {
            await create();
            const edit = Array.from(root().querySelectorAll('a')).find(link => link.textContent?.trim() === 'Editar');

            expect(edit?.getAttribute('href')).toBe('/management/promotions/p1/edit');

            TestBed.resetTestingModule();
            permissions = ['PROMOTION_READ'];
            await create();

            expect(text()).not.toContain('Editar');
        });
    });

    describe('activating', () => {
        const inactive = () => promotionFixture({ active: false, status: 'INACTIVE' });

        it('asks for confirmation, activates, shows the new state and tells the result', async () => {
            await create(inactive());
            expect(text()).toContain('Inactiva');

            await component.toggle();
            fixture.detectChanges();

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                title: 'Activar promoción',
                confirmLabel: 'Activar',
                message: expect.stringContaining('2x1 de fin de semana'),
                detail: expect.stringContaining('su campaña esté publicada y vigente')
            }));
            expect(service['activate']).toHaveBeenCalledWith('p1');
            expect(toast.show).toHaveBeenCalledWith({ variant: 'success', message: 'Promoción "2x1 de fin de semana" activada.' });
            expect(text()).toContain('Aplicándose');
            expect(button('Desactivar')).toBeDefined();
        });

        it('does not mention a campaign in the confirmation of an independent promotion', async () => {
            await create(promotionFixture({ active: false, status: 'INACTIVE', campaignId: null, campaignName: null }));

            await component.toggle();

            expect(modal.confirm.mock.calls[0][0].detail).not.toContain('campaña');
        });

        it('does nothing when the confirmation is cancelled', async () => {
            modal.confirm.mockResolvedValue(false);
            await create(inactive());

            await component.toggle();

            expect(service['activate']).not.toHaveBeenCalled();
            expect(toast.show).not.toHaveBeenCalled();
            expect(component.promotion().active).toBe(false);
        });

        it('shows the backend reason when it rejects the activation, and keeps it inactive', async () => {
            service['activate'].mockReturnValue(throwError(() => httpError(409, 'Agregá al menos una variante, producto, categoría o marca antes de activar la promoción.')));
            await create(inactive());

            await component.toggle();
            fixture.detectChanges();

            expect(modal.error).toHaveBeenCalledWith('No se pudo activar la promoción', expect.stringContaining('Agregá al menos una variante'));
            expect(toast.show).not.toHaveBeenCalled();
            expect(component.promotion().active).toBe(false);
            expect(component.toggling()).toBe(false);
        });

        it.each([
            ['already expired', 'La promoción ya venció: cambiá sus fechas antes de activarla.'],
            ['missing fixed prices', 'Todas las variantes de una promoción de precio fijo necesitan su precio.']
        ])('shows the rejection for %s', async (_case, message) => {
            service['activate'].mockReturnValue(throwError(() => httpError(409, message)));
            await create(inactive());

            await component.toggle();

            expect(modal.error).toHaveBeenCalledWith('No se pudo activar la promoción', message);
        });

        it('uses a generic message when the rejection has no text', async () => {
            service['activate'].mockReturnValue(throwError(() => ({ status: 0 })));
            await create(inactive());

            await component.toggle();

            expect(modal.error).toHaveBeenCalledWith('No se pudo activar la promoción', 'Probá de nuevo en unos instantes.');
        });

        it('does not send twice while it is saving', async () => {
            const pending = new Subject<Promotion>();
            service['activate'].mockReturnValue(pending);
            await create(inactive());

            const first = component.toggle();
            await Promise.resolve();
            await Promise.resolve();
            fixture.detectChanges();

            expect(button('Guardando...')?.disabled).toBe(true);
            void component.toggle();

            pending.next(promotionFixture({ active: true, status: 'ACTIVE' }));
            pending.complete();
            await first;

            expect(service['activate']).toHaveBeenCalledTimes(1);
            expect(modal.confirm).toHaveBeenCalledTimes(1);
        });
    });

    describe('deactivating', () => {
        it('asks for confirmation, deactivates, shows the new state and tells the result', async () => {
            await create();
            expect(text()).toContain('Aplicándose');

            await component.toggle();
            fixture.detectChanges();

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                title: 'Desactivar promoción',
                confirmLabel: 'Desactivar',
                variant: 'warning',
                detail: expect.stringContaining('Deja de aplicarse')
            }));
            expect(service['deactivate']).toHaveBeenCalledWith('p1');
            expect(toast.show).toHaveBeenCalledWith({ variant: 'success', message: 'Promoción "2x1 de fin de semana" desactivada.' });
            expect(text()).toContain('Inactiva');
            expect(button('Activar')).toBeDefined();
        });

        it('does nothing when the confirmation is cancelled', async () => {
            modal.confirm.mockResolvedValue(false);
            await create();

            await component.toggle();

            expect(service['deactivate']).not.toHaveBeenCalled();
            expect(component.promotion().active).toBe(true);
        });

        it('shows the backend error and keeps it active', async () => {
            service['deactivate'].mockReturnValue(throwError(() => httpError(500, 'Falla del servidor')));
            await create();

            await component.toggle();

            expect(modal.error).toHaveBeenCalledWith('No se pudo desactivar la promoción', 'Falla del servidor');
            expect(component.promotion().active).toBe(true);
        });
    });

    it('keeps the campaign it already loaded when the promotion is updated', async () => {
        await create(promotionFixture({ active: false, status: 'INACTIVE' }));

        await component.toggle();
        fixture.detectChanges();

        expect(campaigns['getById']).toHaveBeenCalledTimes(1);
        expect((component.campaign() as Campaign).name).toBe('Hot Sale');
    });
});
