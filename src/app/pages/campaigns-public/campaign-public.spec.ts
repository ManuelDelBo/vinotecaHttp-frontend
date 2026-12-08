import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

import { PublicCampaign, PublicPromotion, PublicPromotionVariant } from '../../models/offers';
import { AuthService } from '../../services/auth.service';
import { OffersService } from '../../services/offers.service';
import { ProductService } from '../../services/product.service';
import { routes } from '../../app.routes';
import { httpError } from '../../testing/campaign-fixtures';
import { CampaignPublic } from './campaign-public';

const variant = (overrides: Partial<PublicPromotionVariant> = {}): PublicPromotionVariant => ({
    variantId: 'v1', productId: 'p1', productName: 'Malbec Reserva', attribute: '750 ml', price: 10000,
    previewQuantity: 1, previewOriginalTotal: 10000, previewFinalTotal: 8000, previewDiscount: 2000, ...overrides
});

const promotion = (overrides: Partial<PublicPromotion> = {}): PublicPromotion => ({
    id: 'pr1', name: '20 % en tintos', type: 'PERCENT_OFF', detail: '20 %',
    startAt: '2026-12-01T00:00:00', endAt: '2026-12-20T23:59:00', campaignSlug: 'hot-sale', variants: [variant()], ...overrides
});

const campaign = (overrides: Partial<PublicCampaign> = {}): PublicCampaign => ({
    id: 'c1', name: 'Hot Sale', description: 'Descuentos de verano', slug: 'hot-sale',
    coverImageUrl: 'http://localhost:8080/uploads/campaigns/a.jpg',
    startAt: '2026-12-01T00:00:00', endAt: '2026-12-31T23:59:00', promotionCount: 1, promotions: [promotion()], ...overrides
});

describe('CampaignPublic', () => {
    let fixture: ComponentFixture<CampaignPublic>;
    let component: any;
    let offers: { getCampaign: ReturnType<typeof vi.fn> };
    let catalog: { getCatalogProductsByIds: ReturnType<typeof vi.fn> };
    let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');
    const cards = (): HTMLElement[] => Array.from(root().querySelectorAll<HTMLElement>('app-offer-product-card'));
    const link = (label: string): HTMLAnchorElement | undefined =>
        Array.from(root().querySelectorAll('a')).find(anchor => (anchor.textContent ?? '').replace(/\s+/g, ' ').trim().startsWith(label));

    const create = async (slug = 'hot-sale') => {
        params = new BehaviorSubject(convertToParamMap({ slug }));

        await TestBed.configureTestingModule({
            imports: [CampaignPublic],
            providers: [
                provideRouter([]),
                { provide: ActivatedRoute, useValue: { paramMap: params.asObservable(), queryParamMap: of(convertToParamMap({})), snapshot: { paramMap: params.value } } },
                { provide: OffersService, useValue: offers },
                { provide: ProductService, useValue: catalog }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(CampaignPublic);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    beforeEach(() => {
        offers = { getCampaign: vi.fn().mockReturnValue(of(campaign())) };
        catalog = {
            getCatalogProductsByIds: vi.fn().mockReturnValue(of([
                { id: 'p1', name: 'Malbec Reserva', principalImagePath: 'http://localhost:8080/uploads/products/malbec.jpg' },
                { id: 'p2', name: 'Torrontés', principalImagePath: null }
            ]))
        };
    });

    describe('loading the campaign', () => {
        it('asks for the campaign of the address', async () => {
            await create('verano-2026');

            expect(offers.getCampaign).toHaveBeenCalledTimes(1);
            expect(offers.getCampaign).toHaveBeenCalledWith('verano-2026');
        });

        it('shows a loading message while it arrives', async () => {
            const pending = new Subject<PublicCampaign>();
            offers.getCampaign.mockReturnValue(pending);
            await create();

            expect(text()).toContain('Cargando campaña');
            expect(root().querySelector('[role="status"]')).not.toBeNull();

            pending.next(campaign());
            fixture.detectChanges();

            expect(text()).not.toContain('Cargando campaña');
            expect(text()).toContain('Hot Sale');
        });

        it('loads the other campaign when the slug of the address changes', async () => {
            await create();
            offers.getCampaign.mockReturnValue(of(campaign({ name: 'Navidad', slug: 'navidad' })));

            params.next(convertToParamMap({ slug: 'navidad' }));
            fixture.detectChanges();

            expect(offers.getCampaign).toHaveBeenLastCalledWith('navidad');
            expect(text()).toContain('Navidad');
            expect(text()).not.toContain('Hot Sale');
        });

        it('ignores an older answer that arrives after a newer one', async () => {
            const old = new Subject<PublicCampaign>();
            await create();
            offers.getCampaign.mockReturnValueOnce(old).mockReturnValueOnce(of(campaign({ name: 'Navidad' })));

            component.load();
            component.load();
            old.next(campaign({ name: 'Respuesta vieja' }));
            fixture.detectChanges();

            expect(text()).toContain('Navidad');
            expect(text()).not.toContain('Respuesta vieja');
        });
    });

    describe('cover, name, description and validity', () => {
        it('shows the cover with a useful description, the name as the main heading and the description', async () => {
            await create();

            const image = root().querySelector<HTMLImageElement>('img.cover')!;

            expect(image.getAttribute('src')).toBe('http://localhost:8080/uploads/campaigns/a.jpg');
            expect(image.getAttribute('alt')).toBe('Portada de la campaña Hot Sale');
            expect(root().querySelector('h1')?.textContent).toContain('Hot Sale');
            expect(root().querySelectorAll('h1')).toHaveLength(1);
            expect(text()).toContain('Descuentos de verano');
            expect(root().querySelector('[data-testid="cover-fallback"]')).toBeNull();
        });

        it('shows the validity in Argentina local time, with real <time> elements', async () => {
            await create();

            expect(text()).toContain('Vigencia');
            expect(text()).toContain('Del 01/12/2026 00:00 al 31/12/2026 23:59');
            expect(Array.from(root().querySelectorAll('.validity time')).map(time => time.getAttribute('datetime')))
                .toEqual(['2026-12-01T00:00:00', '2026-12-31T23:59:00']);
        });

        it('uses a visual alternative, not a broken image, when there is no cover', async () => {
            offers.getCampaign.mockReturnValue(of(campaign({ coverImageUrl: null })));
            await create();

            expect(root().querySelector('img.cover')).toBeNull();
            expect(root().querySelector('[data-testid="cover-fallback"]')).not.toBeNull();
            expect(root().querySelector('[data-testid="cover-fallback"]')?.getAttribute('aria-hidden')).toBe('true');
            expect(root().querySelector('.fallback-symbol')?.textContent).toBe('H');
        });

        it('switches to the alternative if the cover fails to load', async () => {
            await create();

            root().querySelector('img.cover')!.dispatchEvent(new Event('error'));
            fixture.detectChanges();

            expect(root().querySelector('img.cover')).toBeNull();
            expect(root().querySelector('[data-testid="cover-fallback"]')).not.toBeNull();
        });

        it('leaves no empty space when there is no description', async () => {
            offers.getCampaign.mockReturnValue(of(campaign({ description: null })));
            await create();

            expect(root().querySelector('.description')).toBeNull();
            expect(text()).toContain('Hot Sale');
        });
    });

    describe('wines of the campaign (the same cards as /offers)', () => {
        it('shows «Vinos de …» with a card per wine, below the cover', async () => {
            await create();

            expect(root().querySelector('.products h2')?.textContent).toBe('Vinos de Hot Sale');
            expect(cards()).toHaveLength(1);
            expect(root().querySelector('header.hero')?.nextElementSibling?.classList.contains('products')).toBe(true);
        });

        it('shows the name, the presentation, the crossed original price, the promotional price and the benefit badge', async () => {
            await create();

            const card = (cards()[0].textContent ?? '').replace(/\s+/g, ' ');

            expect(card).toContain('Malbec Reserva');
            expect(card).toContain('750 ml');
            expect(card).toContain('Precio anterior: $10.000');
            expect(card).toContain('Precio en oferta: $8.000');
            expect(cards()[0].querySelector('[data-testid="badge"]')?.textContent).toBe('20% OFF');
            expect(cards()[0].querySelector('del')).not.toBeNull();
        });

        it('shows the real image of each product and a placeholder when it has none', async () => {
            offers.getCampaign.mockReturnValue(of(campaign({ promotions: [promotion({ variants: [variant(), variant({ variantId: 'v2', productId: 'p2', productName: 'Torrontés' })] })] })));
            await create();

            expect(cards().map(card => card.querySelector('img')?.getAttribute('src') ?? null))
                .toEqual(['http://localhost:8080/uploads/products/malbec.jpg', null]);
            expect(cards()[1].querySelector('[data-testid="image-placeholder"]')).not.toBeNull();
        });

        it('goes to the detail of each product', async () => {
            offers.getCampaign.mockReturnValue(of(campaign({ promotions: [promotion({ variants: [variant(), variant({ variantId: 'v2', productId: 'p2', productName: 'Torrontés' })] })] })));
            await create();

            expect(cards().map(card => card.querySelector('a.card-link')?.getAttribute('href'))).toEqual(['/products/p1', '/products/p2']);
        });

        it('shows the benefit of every kind of promotion as the offers page does', async () => {
            offers.getCampaign.mockReturnValue(of(campaign({ promotions: [
                promotion({ id: 'a', variants: [variant({ variantId: 'a', productId: 'a', productName: 'A' })] }),
                promotion({ id: 'b', type: 'BUY_X_PAY_Y', detail: '2x1', variants: [variant({ variantId: 'b', productId: 'b', productName: 'B', previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000 })] }),
                promotion({ id: 'c', type: 'AMOUNT_OFF', detail: '$ 2000 menos por unidad', variants: [variant({ variantId: 'c', productId: 'c', productName: 'C', previewDiscount: 2000 })] }),
                promotion({ id: 'd', type: 'FIXED_PRICE', detail: 'Precio promocional', variants: [variant({ variantId: 'd', productId: 'd', productName: 'D' })] })
            ] })));
            await create();

            expect(cards().map(card => card.querySelector('[data-testid="badge"]')?.textContent)).toEqual(['20% OFF', '2x1', '$2.000 OFF', 'Precio especial']);
        });

        it('puts every promoted variant of a product in one card', async () => {
            offers.getCampaign.mockReturnValue(of(campaign({ promotions: [promotion({ variants: [
                variant(),
                variant({ variantId: 'v2', attribute: '1 L', price: 15000, previewOriginalTotal: 15000, previewFinalTotal: 12000, previewDiscount: 3000 })
            ] })] })));
            await create();

            expect(cards()).toHaveLength(1);
            expect(cards()[0].querySelectorAll('.presentations li')).toHaveLength(2);
        });

        it('shows the amounts of the backend without calculating anything', async () => {
            offers.getCampaign.mockReturnValue(of(campaign({ promotions: [promotion({ variants: [variant({ previewOriginalTotal: 777, previewFinalTotal: 111, previewDiscount: 666 })] })] })));
            await create();

            const card = (cards()[0].textContent ?? '').replace(/\s+/g, ' ');

            expect(card).toContain('$777');
            expect(card).toContain('$111');
        });

        it('does not show the internal names of the promotions nor technical explanations', async () => {
            offers.getCampaign.mockReturnValue(of(campaign({ promotions: [promotion({ name: 'descuento vino sin ventas' })] })));
            await create();

            expect(text()).not.toContain('descuento vino sin ventas');
            // El panel de filtros sí ofrece «Porcentaje de descuento» como tipo (etiqueta para el cliente); en la campaña no.
            const shown = ['.hero', '.catalog-content'].map(selector => root().querySelector(selector)?.textContent ?? '').join(' ');

            expect(shown).not.toContain('Porcentaje de descuento');
            expect(shown).not.toContain('Descuenta un porcentaje');
            expect(text()).not.toMatch(/\d+ promociones? en esta campaña/);
            expect(root().querySelector('.type-tag')).toBeNull();
        });

        it('asks for the catalog images once, and only when there are wines to show', async () => {
            await create();

            expect(catalog.getCatalogProductsByIds).toHaveBeenCalledTimes(1);

            TestBed.resetTestingModule();
            catalog.getCatalogProductsByIds.mockClear();
            offers.getCampaign.mockReturnValue(of(campaign({ promotionCount: 0, promotions: [] })));
            await create();

            expect(catalog.getCatalogProductsByIds).not.toHaveBeenCalled();
        });

        it('still shows the wines, with a placeholder, when the catalog images cannot be loaded', async () => {
            catalog.getCatalogProductsByIds.mockReturnValue(throwError(() => httpError(500, 'Falla')));
            await create();

            expect(cards()).toHaveLength(1);
            expect(cards()[0].querySelector('[data-testid="image-placeholder"]')).not.toBeNull();
            expect(root().querySelector('[role="alert"]')).toBeNull();
        });

        it('mentions that the final price is confirmed in the cart', async () => {
            await create();

            expect(text()).toContain('El precio final de tu compra se confirma en el carrito');
        });

        it('shows no management information or controls', async () => {
            await create();

            expect(text()).not.toMatch(/Editar|Publicar|Despublicar|Activar|Desactivar|Quitar|Gestión/);
            expect(root().querySelector('.hero button')).toBeNull();
        });
    });

    describe('catalog under the cover (search, filters and sorting)', () => {
        const product = (id: string, categoryId: string, brandId: string, available = true) => ({
            id, name: id, principalImagePath: null, categoryId, categoryName: `Categoría ${categoryId}`, brandId, brandName: `Marca ${brandId}`,
            supplierId: 's1', supplierName: 'Bodega', available
        });
        const names = () => cards().map(card => card.querySelector('h3')?.textContent?.trim());
        const check = (label: string) => {
            Array.from(root().querySelectorAll<HTMLElement>('aside .option')).find(option => option.textContent?.trim() === label)!.querySelector('input')!.click();
            fixture.detectChanges();
        };

        beforeEach(() => {
            catalog.getCatalogProductsByIds.mockReturnValue(of([product('p1', 'c1', 'b1'), product('p2', 'c1', 'b2'), product('p3', 'c2', 'b1', false), product('p9', 'c1', 'b1')]));
            offers.getCampaign.mockReturnValue(of(campaign({ promotions: [
                promotion({ id: 'a', variants: [variant({ variantId: 'v1', productId: 'p1', productName: 'Malbec', previewFinalTotal: 8000 })] }),
                promotion({ id: 'b', type: 'BUY_X_PAY_Y', detail: '2x1', variants: [variant({ variantId: 'v2', productId: 'p2', productName: 'Syrah', previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000 })] }),
                promotion({ id: 'c', type: 'BUY_X_PAY_Y', detail: '3x2', variants: [variant({ variantId: 'v3', productId: 'p3', productName: 'Merlot', previewQuantity: 3, previewOriginalTotal: 30000, previewFinalTotal: 20000, previewDiscount: 10000 })] })
            ] })));
        });

        const open = async () => {
            await create();
            vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        };

        it('goes under the cover in this order: search bar, filter panel, count and sort, cards', async () => {
            await open();

            const order = ['.hero', 'form[role="search"]', 'aside', '[data-testid="result-count"]', 'app-listing-sort', 'app-offer-product-card']
                .map(selector => root().querySelector(selector)!);

            order.forEach((element, index) => {
                expect(element).not.toBeNull();
                if (index > 0) {
                    expect(order[index - 1].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
                }
            });
        });

        it('shows the usual filters and the promotion types, and no campaign filter', async () => {
            await open();

            expect(Array.from(root().querySelectorAll('.group-toggle')).map(button => button.querySelector('span')?.textContent?.trim())).toEqual([
                'Tipo de promoción', 'Categorías', 'Marcas', 'Disponibilidad', 'Proveedores', 'Precio'
            ]);
            expect(root().querySelector('[data-testid="group-campaign"]')).toBeNull();
        });

        it('only offers the categories and brands of the products of this campaign', async () => {
            await open();

            const options = (group: string) => Array.from(root().querySelectorAll(`[data-testid="group-${group}"] .option`)).map(option => option.textContent?.trim());

            expect(options('categoryId')).toEqual(['Categoría c1', 'Categoría c2']);
            expect(options('brandId')).toEqual(['Marca b1', 'Marca b2']);
        });

        it('searches only among the products of the campaign, never showing products of other promotions', async () => {
            await open();
            const input = root().querySelector<HTMLInputElement>('#offer-search')!;

            input.value = 'p9';
            input.dispatchEvent(new Event('input'));
            root().querySelector<HTMLButtonElement>('.btn-search')!.click();
            fixture.detectChanges();

            expect(names()).toEqual([]);

            input.value = 'syr';
            input.dispatchEvent(new Event('input'));
            root().querySelector<HTMLButtonElement>('.btn-search')!.click();
            fixture.detectChanges();

            expect(names()).toEqual(['Syrah']);
        });

        it('filters by 2x1 and by 3x2 without confusing them, and combines with a usual filter', async () => {
            await open();

            check('2x1');
            expect(names()).toEqual(['Syrah']);
            check('2x1');

            check('3x2');
            expect(names()).toEqual(['Merlot']);

            check('Solo productos con stock');
            expect(names()).toEqual([]);
        });

        it('sorts by price and by name', async () => {
            await open();
            const select = root().querySelector<HTMLSelectElement>('[data-testid="sort-select"]')!;
            const sortBy = (key: string) => {
                select.value = key;
                select.dispatchEvent(new Event('change'));
                fixture.detectChanges();
            };

            sortBy('price-desc');
            expect(names()).toEqual(['Merlot', 'Syrah', 'Malbec']);

            sortBy('price-asc');
            expect(names()).toEqual(['Malbec', 'Syrah', 'Merlot']);

            sortBy('name-desc');
            expect(names()).toEqual(['Syrah', 'Merlot', 'Malbec']);
        });

        it('keeps the cover and says that nothing matches when the filters leave no product', async () => {
            await open();

            check('Descuento de importe fijo');

            expect(names()).toEqual([]);
            expect(root().querySelector('.hero')).not.toBeNull();
            expect(root().querySelector('h1')?.textContent).toBe('Hot Sale');
            expect(root().querySelector('[data-testid="no-match"]')?.textContent).toContain('No hay productos que coincidan con los filtros');
        });

        it('has the cover as a banner with its name and description', async () => {
            await open();

            expect(root().querySelector('.hero h1')?.textContent).toBe('Hot Sale');
            expect(root().querySelector('.hero .description')?.textContent).toContain('Descuentos de verano');
        });
    });

    describe('a campaign without visible promotions', () => {
        beforeEach(() => {
            offers.getCampaign.mockReturnValue(of(campaign({ promotionCount: 0, promotions: [] })));
        });

        it('is informative, not an error: it still shows the campaign and says there is nothing right now', async () => {
            await create();

            expect(text()).toContain('Hot Sale');
            expect(text()).toContain('Por ahora no hay promociones vigentes');
            expect(root().querySelector('[role="alert"]')).toBeNull();
            expect(text()).not.toContain('no está disponible');
            expect(text()).not.toContain('No pudimos');
            expect(cards()).toHaveLength(0);
            expect(text()).not.toContain('El precio final de tu compra');
        });

        it('offers the catalog', async () => {
            await create();

            expect(link('Ver productos')?.getAttribute('href')).toBe('/products');
        });
    });

    describe('errors', () => {
        it('explains a 404 clearly and offers the catalog (not found or no longer current)', async () => {
            offers.getCampaign.mockReturnValue(throwError(() => httpError(404, 'Campaign not found. Slug: x')));
            await create('x');

            expect(text()).toContain('Esta campaña no está disponible');
            expect(text()).toContain('No existe o ya no está vigente');
            expect(link('Ver productos')?.getAttribute('href')).toBe('/products');
            expect(root().querySelector('h1')?.textContent).toContain('Esta campaña no está disponible');
            expect(cards()).toHaveLength(0);
            expect(text()).not.toContain('Reintentar');
        });

        it('does not show the technical message of the backend', async () => {
            offers.getCampaign.mockReturnValue(throwError(() => httpError(404, 'Campaign not found. Slug: secreto-interno')));
            await create();

            expect(text()).not.toContain('secreto-interno');
        });

        it.each([[500], [503], [0]])('shows a message with a retry for a server or connection error (%s)', async status => {
            offers.getCampaign.mockReturnValue(throwError(() => httpError(status, 'Falla')));
            await create();

            expect(text()).toContain('No pudimos cargar la campaña');
            expect(root().querySelector('[role="alert"]')).not.toBeNull();
            expect(text()).not.toContain('Esta campaña no está disponible');
            expect(Array.from(root().querySelectorAll('button')).some(button => button.textContent?.trim() === 'Reintentar')).toBe(true);
        });

        it('retries and shows the campaign when it works the second time', async () => {
            offers.getCampaign.mockReturnValue(throwError(() => httpError(500, 'Falla')));
            await create();

            offers.getCampaign.mockReturnValue(of(campaign()));
            Array.from(root().querySelectorAll('button')).find(button => button.textContent?.trim() === 'Reintentar')!.click();
            fixture.detectChanges();

            expect(offers.getCampaign).toHaveBeenCalledTimes(2);
            expect(text()).not.toContain('No pudimos cargar');
            expect(text()).toContain('Hot Sale');
        });

        it('forgets the previous campaign when the next one fails', async () => {
            await create();
            offers.getCampaign.mockReturnValue(throwError(() => httpError(404, 'x')));

            params.next(convertToParamMap({ slug: 'vencida' }));
            fixture.detectChanges();

            expect(text()).toContain('Esta campaña no está disponible');
            expect(text()).not.toContain('Hot Sale');
        });
    });

    describe('accessibility', () => {
        it('uses semantic landmarks and headings in order (h1, then h2 for the wines, then h3 per card)', async () => {
            await create();

            // El único <main> es el del layout (app.html): la página no agrega otro.
            expect(root().querySelector('main')).toBeNull();
            expect(root().querySelector('nav[aria-label]')).not.toBeNull();
            expect(root().querySelector('header')).not.toBeNull();
            expect(Array.from(root().querySelectorAll('h1, #products-title, app-offer-product-card h3')).map(heading => heading.tagName)).toEqual(['H1', 'H2', 'H3']);
        });

        it('names the group of wines and each card for assistive technology', async () => {
            await create();

            const section = root().querySelector('section.products')!;

            expect(root().querySelector(`#${section.getAttribute('aria-labelledby')}`)?.textContent).toBe('Vinos de Hot Sale');
            expect(root().querySelector(`#${cards()[0].querySelector('article')?.getAttribute('aria-labelledby')}`)?.textContent).toContain('Malbec Reserva');
        });

        it('says what each amount is for screen readers, without relying on strike-through or color', async () => {
            await create();

            expect(Array.from(cards()[0].querySelectorAll('.sr-only')).map(item => item.textContent?.trim())).toEqual(['Precio anterior:', 'Precio en oferta:']);
        });

        it('hides the decorative fallback from assistive technology', async () => {
            offers.getCampaign.mockReturnValue(of(campaign({ coverImageUrl: null })));
            await create();

            expect(root().querySelector('.fallback-symbol')?.parentElement?.getAttribute('aria-hidden')).toBe('true');
        });

        it('has everything reachable by keyboard: only links and buttons, none removed from the tab order', async () => {
            await create();

            const focusable = Array.from(root().querySelectorAll('a, button'));

            expect(focusable.length).toBeGreaterThan(0);
            expect(focusable.every(element => element.getAttribute('tabindex') !== '-1')).toBe(true);
        });
    });
});

describe('the public route /campaigns/:slug', () => {
    let offers: { getCampaign: ReturnType<typeof vi.fn> };

    const open = async (url: string, loggedIn = false) => {
        offers = { getCampaign: vi.fn().mockReturnValue(of(campaign())) };

        TestBed.configureTestingModule({
            providers: [
                provideRouter(routes),
                { provide: OffersService, useValue: offers },
                { provide: ProductService, useValue: { getCatalogProductsByIds: () => of([]) } },
                { provide: AuthService, useValue: { isLoggedIn: () => loggedIn, hasRole: () => false, hasPermission: () => false, loggedIn$: of(loggedIn) } }
            ]
        });

        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl(url);
        harness.detectChanges();

        return harness;
    };

    it('is public: it opens by typing the address, with no session', async () => {
        const harness = await open('/campaigns/hot-sale');

        expect(TestBed.inject(Router).url).toBe('/campaigns/hot-sale');
        expect(harness.routeNativeElement?.textContent).toContain('Hot Sale');
        expect(offers.getCampaign).toHaveBeenCalledWith('hot-sale');
    });

    it('is the address the campaign email points to (frontend url + /campaigns/{slug})', async () => {
        await open('/campaigns/fin-de-semana-del-vino');

        expect(offers.getCampaign).toHaveBeenCalledWith('fin-de-semana-del-vino');
        expect(TestBed.inject(Router).url).toBe('/campaigns/fin-de-semana-del-vino');
    });

    it('works the same for a signed-in customer', async () => {
        const harness = await open('/campaigns/hot-sale', true);

        expect(harness.routeNativeElement?.textContent).toContain('Hot Sale');
    });

    it('has no guard on the route and loads on demand', () => {
        const route = routes.find(candidate => candidate.path === 'campaigns/:slug');

        expect(route).toBeDefined();
        expect(route?.canActivate ?? []).toHaveLength(0);
        expect(route?.canMatch ?? []).toHaveLength(0);
        expect(route?.loadComponent).toBeTypeOf('function');
    });

    it('does not take over the management routes for campaigns', async () => {
        const paths = routes.map(route => route.path);

        expect(paths).toContain('management');
        expect(paths.filter(path => path === 'campaigns/:slug')).toHaveLength(1);
        expect(paths.indexOf('campaigns/:slug')).toBeLessThan(paths.indexOf('**'));
    });

    it('keeps the existing public routes', () => {
        const paths = routes.map(route => route.path);

        for (const path of ['', 'home', 'products', 'products/:id', 'cart', 'login', 'register']) {
            expect(paths).toContain(path);
        }
    });
});
