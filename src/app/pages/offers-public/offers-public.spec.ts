import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';

import { routes } from '../../app.routes';
import { API_URL } from '../../config/api';
import { PublicCampaign, PublicPromotion } from '../../models/offers';
import { OffersService } from '../../services/offers.service';
import { ProductService } from '../../services/product.service';
import { OffersPublic } from './offers-public';

const base = `${API_URL}/api/catalog`;

const variant = (overrides: Record<string, unknown> = {}) => ({
    variantId: 'v1', productId: 'p1', productName: 'Malbec Reserva', attribute: '750 ml', price: 10000,
    previewQuantity: 1, previewOriginalTotal: 10000, previewFinalTotal: 8000, previewDiscount: 2000, ...overrides
});

const promotion = (overrides: Record<string, unknown> = {}) => ({
    id: 'pr1', name: 'descuento vino sin ventas', type: 'PERCENT_OFF', detail: '20 %',
    startAt: '2026-12-01T00:00:00', endAt: '2026-12-31T23:59:00', campaignSlug: null, variants: [variant()], ...overrides
});

const campaign = (overrides: Record<string, unknown> = {}) => ({
    id: 'c1', name: 'Black Friday', description: 'Los mejores precios del año', slug: 'black-friday',
    coverImageUrl: '/uploads/campaigns/bf.jpg', startAt: '2026-12-01T22:00:00', endAt: '2026-12-04T23:59:00',
    promotionCount: 1, promotions: [], ...overrides
});

/** El detalle de una campaña: la misma campaña con sus promociones. */
const detail = (overrides: Record<string, unknown> = {}, promotions: unknown[] = [promotion({ campaignSlug: 'black-friday' })]) =>
    campaign({ promotions, ...overrides });

describe('OffersPublic', () => {
    let fixture: ComponentFixture<OffersPublic>;
    let component: any;
    let http: HttpTestingController;
    let catalog: { getCatalogProductsByIds: ReturnType<typeof vi.fn> };

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');
    const button = (label: string): HTMLButtonElement | undefined =>
        Array.from(root().querySelectorAll('button')).find(candidate => candidate.textContent?.trim() === label);
    const link = (label: string): HTMLAnchorElement | undefined =>
        Array.from(root().querySelectorAll('a')).find(anchor => (anchor.textContent ?? '').replace(/\s+/g, ' ').trim().startsWith(label));
    const cards = (scope: ParentNode = root()): HTMLElement[] => Array.from(scope.querySelectorAll<HTMLElement>('app-offer-product-card'));

    const flush = (url: string, body: any) => {
        const request = http.expectOne(url);

        if (body instanceof Error) {
            request.flush('Falla', { status: 500, statusText: 'Server Error' });
        } else {
            request.flush(body);
        }
    };

    /**
     * Responde la carga compartida y, para cada campaña, su detalle (por defecto, la campaña con una promoción de 20 %). Un
     * `Error` es una falla del servidor.
     */
    const answer = (campaigns: any, promotions: any, details: Record<string, any> = {}) => {
        flush(`${base}/campaigns`, campaigns);
        flush(`${base}/promotions`, promotions);

        if (Array.isArray(campaigns)) {
            for (const item of campaigns) {
                flush(`${base}/campaigns/${item.slug}`, item.slug in details ? details[item.slug] : detail({ id: item.id, slug: item.slug, name: item.name }, [promotion({ campaignSlug: item.slug })]));
            }
        }

        fixture.detectChanges();
    };

    const create = () => {
        fixture = TestBed.createComponent(OffersPublic);
        component = fixture.componentInstance;
        fixture.detectChanges();
    };

    beforeEach(async () => {
        catalog = {
            getCatalogProductsByIds: vi.fn().mockReturnValue(of([
                { id: 'p1', name: 'Malbec Reserva', principalImagePath: 'http://localhost:8080/uploads/products/malbec.jpg' },
                { id: 'p2', name: 'Torrontés', principalImagePath: null }
            ]))
        };

        await TestBed.configureTestingModule({
            imports: [OffersPublic],
            providers: [
                provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
                { provide: ProductService, useValue: catalog }
            ]
        }).compileComponents();

        http = TestBed.inject(HttpTestingController);
    });

    // Los tests de «cargando» dejan las consultas sin responder a propósito: se descartan antes de verificar.
    afterEach(() => {
        http.match(() => true);
        http.verify();
    });

    describe('header and loading', () => {
        it('shows the title and a single short invitation', () => {
            create();

            expect(root().querySelector('h1')?.textContent).toBe('Ofertas');
            expect(root().querySelector('.page-head p')?.textContent).toBe('Descubrí nuestras campañas y promociones exclusivas');
        });

        it('shows a loading message until the first answer arrives', () => {
            create();

            expect(text()).toContain('Cargando ofertas');
            expect(root().querySelector('[role="status"]')).not.toBeNull();

            answer([campaign()], []);

            expect(text()).not.toContain('Cargando ofertas');
        });

        it('uses the shared load once and then one detail request per campaign', () => {
            create();

            expect(http.match(`${base}/campaigns`)).toHaveLength(1);
            expect(http.match(`${base}/promotions`)).toHaveLength(1);
        });

        it('does not ask for the campaigns and promotions again when another screen already loaded them', () => {
            create();
            answer([campaign()], []);
            fixture.destroy();

            create();

            http.expectNone(`${base}/campaigns`);
            http.expectNone(`${base}/promotions`);
            expect(text()).toContain('Black Friday');
        });
    });

    describe('campaign banners', () => {
        it('shows a large banner per campaign, in the order of the backend, with the name as heading', () => {
            create();
            answer([campaign(), campaign({ id: 'c2', name: 'Navidad', slug: 'navidad' })], []);

            expect(Array.from(root().querySelectorAll('.banner h2')).map(heading => heading.textContent?.trim())).toEqual(['Black Friday', 'Navidad']);
            expect(root().querySelectorAll('section.campaign-block')).toHaveLength(2);
        });

        it('uses the cover with a useful description, and a short phrase from the description', () => {
            create();
            answer([campaign()], []);

            const image = root().querySelector<HTMLImageElement>('img.banner-cover')!;

            expect(image.getAttribute('src')).toBe(`${API_URL}/uploads/campaigns/bf.jpg`);
            expect(image.getAttribute('alt')).toBe('Portada de la campaña Black Friday');
            expect(root().querySelector('.tagline')?.textContent).toBe('Los mejores precios del año');
        });

        it('has a discreet «Ver campaña» link to the public page of the campaign', () => {
            create();
            answer([campaign(), campaign({ id: 'c2', name: 'Navidad', slug: 'navidad' })], []);

            const links = Array.from(root().querySelectorAll<HTMLAnchorElement>('a.banner-link'));

            expect(links.map(anchor => anchor.getAttribute('href'))).toEqual(['/campaigns/black-friday', '/campaigns/navidad']);
            expect(links.map(anchor => anchor.getAttribute('aria-label'))).toEqual(['Ver campaña Black Friday', 'Ver campaña Navidad']);
            expect(links[0].textContent).toContain('Ver campaña');
        });

        it('uses the visual alternative when there is no cover, or when the cover fails to load', () => {
            create();
            answer([campaign({ coverImageUrl: null }), campaign({ id: 'c2', name: 'Navidad', slug: 'navidad' })], []);

            expect(root().querySelectorAll('[data-testid="cover-fallback"]')).toHaveLength(1);
            expect(root().querySelector('[data-testid="cover-fallback"]')?.getAttribute('aria-hidden')).toBe('true');

            root().querySelector('img.banner-cover')!.dispatchEvent(new Event('error'));
            fixture.detectChanges();

            expect(root().querySelectorAll('img.banner-cover')).toHaveLength(0);
            expect(root().querySelectorAll('[data-testid="cover-fallback"]')).toHaveLength(2);
        });

        it('leaves no empty phrase when there is no description', () => {
            create();
            answer([campaign({ description: null })], []);

            expect(root().querySelector('.tagline')).toBeNull();
        });

        it('does not show administrative or promotional detail on the banner', () => {
            create();
            answer([campaign({ promotionCount: 3 })], []);

            const banner = (root().querySelector('.banner')?.textContent ?? '').replace(/\s+/g, ' ');

            expect(banner).not.toContain('3 promociones');
            expect(banner).not.toContain('promoción');
            expect(banner).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
            expect(banner).not.toContain('descuento vino sin ventas');
            expect(root().querySelector('.banner .badge')).toBeNull();
            expect(text()).not.toContain('Del 01/12/2026');
            expect(root().querySelector('.banner app-offer-product-card')).toBeNull();
        });
    });

    describe('wines of a campaign', () => {
        it('shows the campaign banner on top and, below it, the catalog with the wines as product cards', () => {
            create();
            answer([campaign()], []);

            const block = root().querySelector('section.campaign-block')!;
            const catalogElement = root().querySelector('app-offer-catalog')!;

            expect(block.querySelector('.banner')).not.toBeNull();
            expect(cards(block)).toHaveLength(0);
            expect(cards(catalogElement)).toHaveLength(1);
            expect(block.compareDocumentPosition(catalogElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });

        it('shows the name, the presentation, the crossed original price, the promotional price and the benefit', () => {
            create();
            answer([campaign()], []);

            const card = (cards()[0].textContent ?? '').replace(/\s+/g, ' ');

            expect(card).toContain('Malbec Reserva');
            expect(card).toContain('750 ml');
            expect(card).toContain('Precio anterior: $10.000');
            expect(card).toContain('Precio en oferta: $8.000');
            expect(cards()[0].querySelector('[data-testid="badge"]')?.textContent).toBe('20% OFF');
            expect(cards()[0].querySelector('del')).not.toBeNull();
        });

        it('shows the real image of the product, and a placeholder when it has none', () => {
            create();
            answer([campaign()], [], {
                'black-friday': detail({}, [promotion({ campaignSlug: 'black-friday', variants: [variant(), variant({ variantId: 'v2', productId: 'p2', productName: 'Torrontés' })] })])
            });

            const images = cards().map(card => card.querySelector('img')?.getAttribute('src') ?? null);

            expect(images).toEqual(['http://localhost:8080/uploads/products/malbec.jpg', null]);
            expect(cards()[1].querySelector('[data-testid="image-placeholder"]')).not.toBeNull();
            expect(cards()[0].querySelector('img')?.getAttribute('alt')).toBe('Malbec Reserva');
        });

        it('goes to the detail of the product', () => {
            create();
            answer([campaign()], []);

            const anchor = cards()[0].querySelector<HTMLAnchorElement>('a.card-link')!;

            expect(anchor.getAttribute('href')).toBe('/products/p1');
            expect(anchor.textContent).toContain('Malbec Reserva');
            expect(cards()[0].querySelectorAll('a')).toHaveLength(1);
        });

        it('shows the benefit badges of each kind of promotion: percentage, 2x1, 3x2, amount off and fixed price', () => {
            create();
            answer([campaign()], [], {
                'black-friday': detail({}, [
                    promotion({ id: 'a', campaignSlug: 'black-friday', detail: '20 %', variants: [variant({ variantId: 'a', productId: 'a', productName: 'A' })] }),
                    promotion({ id: 'b', campaignSlug: 'black-friday', type: 'BUY_X_PAY_Y', detail: '2x1', variants: [variant({ variantId: 'b', productId: 'b', productName: 'B', previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000 })] }),
                    promotion({ id: 'c', campaignSlug: 'black-friday', type: 'BUY_X_PAY_Y', detail: '3x2', variants: [variant({ variantId: 'c', productId: 'c', productName: 'C', previewQuantity: 3, previewOriginalTotal: 30000, previewFinalTotal: 20000, previewDiscount: 10000 })] }),
                    promotion({ id: 'd', campaignSlug: 'black-friday', type: 'AMOUNT_OFF', detail: '$ 2000 menos por unidad', variants: [variant({ variantId: 'd', productId: 'd', productName: 'D', previewFinalTotal: 8000, previewDiscount: 2000 })] }),
                    promotion({ id: 'e', campaignSlug: 'black-friday', type: 'FIXED_PRICE', detail: 'Precio promocional', variants: [variant({ variantId: 'e', productId: 'e', productName: 'E' })] })
                ])
            });

            expect(cards().map(card => card.querySelector('[data-testid="badge"]')?.textContent))
                .toEqual(['20% OFF', '2x1', '3x2', '$2.000 OFF', 'Precio especial']);
        });

        it('shows the quantity of a 2x1 without explaining how it works', () => {
            create();
            answer([campaign()], [], {
                'black-friday': detail({}, [promotion({ campaignSlug: 'black-friday', type: 'BUY_X_PAY_Y', detail: '2x1', variants: [variant({ previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000 })] })])
            });

            const card = (cards()[0].textContent ?? '').replace(/\s+/g, ' ');

            expect(card).toContain('Llevando 2');
            expect(card).toContain('$20.000');
            expect(card).toContain('$10.000');
            expect(card).not.toContain('Llevá X y pagá Y');
        });

        it('keeps every promoted variant of a product inside one card instead of repeating or hiding it', () => {
            create();
            answer([campaign()], [], {
                'black-friday': detail({}, [promotion({ campaignSlug: 'black-friday', variants: [
                    variant(),
                    variant({ variantId: 'v2', attribute: '1 L', price: 15000, previewOriginalTotal: 15000, previewFinalTotal: 12000, previewDiscount: 3000 })
                ] })])
            });

            expect(cards()).toHaveLength(1);

            const rows = Array.from(cards()[0].querySelectorAll('.presentations li')).map(row => (row.textContent ?? '').replace(/\s+/g, ' '));

            expect(rows).toHaveLength(2);
            expect(rows[0]).toContain('750 ml');
            expect(rows[0]).toContain('$8.000');
            expect(rows[1]).toContain('1 L');
            expect(rows[1]).toContain('$12.000');
        });

        it('shows the amounts of the backend without calculating anything', () => {
            create();
            answer([campaign()], [], {
                'black-friday': detail({}, [promotion({ campaignSlug: 'black-friday', variants: [variant({ previewOriginalTotal: 777, previewFinalTotal: 111, previewDiscount: 666 })] })])
            });

            const card = (cards()[0].textContent ?? '').replace(/\s+/g, ' ');

            expect(card).toContain('$777');
            expect(card).toContain('$111');
        });

        it('says it is loading the wines of the campaign while the detail arrives, but already shows the banner', () => {
            create();
            flush(`${base}/campaigns`, [campaign()]);
            flush(`${base}/promotions`, []);
            fixture.detectChanges();

            expect(root().querySelector('.banner')).not.toBeNull();
            expect(text()).toContain('Cargando vinos');
            expect(cards()).toHaveLength(0);

            flush(`${base}/campaigns/black-friday`, detail());
            fixture.detectChanges();

            expect(text()).not.toContain('Cargando vinos');
            expect(cards()).toHaveLength(1);
        });

        it('keeps the banner and offers a retry when the wines of one campaign cannot be loaded', () => {
            create();
            answer([campaign(), campaign({ id: 'c2', name: 'Navidad', slug: 'navidad' })], [], { 'black-friday': new Error('x') });

            expect(root().querySelectorAll('.banner')).toHaveLength(2);
            expect(root().querySelectorAll('[data-testid="campaign-products-failed"]')).toHaveLength(1);
            expect(text()).toContain('No pudimos cargar los vinos de esta campaña.');
            expect(cards()).toHaveLength(1);

            button('Reintentar')!.click();
            flush(`${base}/campaigns/black-friday`, detail({}, [promotion({ campaignSlug: 'black-friday', variants: [variant({ variantId: 'v2', productId: 'p2', productName: 'Syrah' })] })]));
            fixture.detectChanges();

            expect(text()).not.toContain('No pudimos cargar los vinos');
            expect(cards()).toHaveLength(2);
        });

        it('shows no empty «Vinos de …» area when the campaign turns out to have no promoted wines', () => {
            create();
            answer([campaign()], [], { 'black-friday': detail({}, []) });

            expect(root().querySelector('.banner')).not.toBeNull();
            expect(root().querySelector('.products')).toBeNull();
        });

        it('still shows the wines without images when the catalog cannot be loaded', () => {
            catalog.getCatalogProductsByIds.mockReturnValue(throwError(() => ({ status: 500 })));
            create();
            answer([campaign()], []);

            expect(cards()).toHaveLength(1);
            expect(cards()[0].querySelector('[data-testid="image-placeholder"]')).not.toBeNull();
            expect(root().querySelector('[role="alert"]')).toBeNull();
        });

        it('asks for the catalog images once for the whole page', () => {
            create();
            answer([campaign(), campaign({ id: 'c2', name: 'Navidad', slug: 'navidad' })], [promotion()]);

            expect(catalog.getCatalogProductsByIds).toHaveBeenCalledTimes(1);
        });
    });

    describe('other promotions', () => {
        it('shows the independent promotions as wine cards in the same catalog, after the campaigns', () => {
            create();
            answer([campaign()], [promotion({ detail: '2x1', type: 'BUY_X_PAY_Y', variants: [variant({ variantId: 'v9', productId: 'p9', productName: 'Chardonnay', previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000 })] })]);

            // Las independientes comparten el catálogo con las de las campañas (ya no hay una sección aparte), después de ellas.
            expect(root().querySelector('section.other')).toBeNull();
            expect(cards().map(card => card.querySelector('h3')?.textContent?.trim())).toEqual(['Malbec Reserva', 'Chardonnay']);
            expect(cards()[1].querySelector('[data-testid="badge"]')?.textContent).toBe('2x1');
        });

        it('with no campaigns the catalog starts right below the title', () => {
            create();
            answer([], [promotion()]);

            expect(root().querySelector('.campaign-block')).toBeNull();
            expect(root().querySelector('.page-head')?.nextElementSibling?.tagName).toBe('APP-OFFER-CATALOG');
            expect(cards()).toHaveLength(1);
        });

        it('shows a fixed amount off as «$5.000 OFF»', () => {
            create();
            answer([], [promotion({ type: 'AMOUNT_OFF', detail: '$ 5000 menos por unidad', variants: [variant({ previewFinalTotal: 5000, previewDiscount: 5000 })] })]);

            expect(cards()[0].querySelector('[data-testid="badge"]')?.textContent).toBe('$5.000 OFF');
        });

        it('does not repeat a promotion that belongs to a campaign', () => {
            create();
            answer([campaign()], [
                promotion({ id: 'suelta', variants: [variant({ variantId: 'v8', productId: 'p8', productName: 'Suelto' })] }),
                promotion({ id: 'de-campana', campaignSlug: 'black-friday', variants: [variant({ variantId: 'v7', productId: 'p7', productName: 'De campaña' })] })
            ]);

            const shown = cards().map(card => card.textContent ?? '').join(' ');

            expect(shown).toContain('Suelto');
            expect(shown).not.toContain('De campaña');
        });

        it('goes to the detail of each product', () => {
            create();
            answer([], [promotion()]);

            expect(cards()[0].querySelector('a.card-link')?.getAttribute('href')).toBe('/products/p1');
        });
    });

    describe('what the customer never sees', () => {
        const everything = () => {
            create();
            answer([campaign()], [promotion({ id: 'x', name: 'descuento vino sin ventas', type: 'AMOUNT_OFF', detail: '$ 5000 menos por unidad', variants: [variant({ variantId: 'v5', productId: 'p5', productName: 'Otro', previewDiscount: 5000, previewFinalTotal: 5000 })] })],
                { 'black-friday': detail({}, [promotion({ campaignSlug: 'black-friday', name: '20% en artículos seleccionados' })]) });
        };

        it('does not show the internal names of the promotions', () => {
            everything();

            expect(text()).not.toContain('descuento vino sin ventas');
            expect(text()).not.toContain('20% en artículos seleccionados');
        });

        it.each([
            'Llevá X y pagá Y',
            'Se cuentan las unidades de la misma variante',
            'Descuento fijo por unidad',
            'Porcentaje de descuento',
            'Descuenta un porcentaje del precio de lista',
            'menos por unidad',
            'motor de precios'
        ])('does not show the technical text «%s» in the offers themselves', phrase => {
            everything();

            // El panel de filtros sí ofrece «Porcentaje de descuento» como tipo (es su etiqueta para el cliente); en las ofertas no.
            expect(['.campaign-block', '.catalog-content'].map(selector => root().querySelector(selector)?.textContent ?? '').join(' ').replace(/\s+/g, ' ')).not.toContain(phrase);
        });

        it('does not show the old promotion blocks, the «Campaña» tag, the counts or the dates', () => {
            everything();

            expect(root().querySelector('app-offer-promotion')).toBeNull();
            expect(root().querySelector('.type-tag')).toBeNull();
            expect(text()).not.toMatch(/\d+ promociones?/);
            expect(text()).not.toMatch(/Válida hasta|Vigencia|Del \d{2}\/\d{2}\/\d{4}/);
        });

        it('shows no management information or controls', () => {
            everything();

            expect(text()).not.toMatch(/Editar|Publicar|Despublicar|Activar|Desactivar|Gestión/);
        });
    });

    describe('order and sections', () => {
        it('shows the campaign banners first and then the catalog', () => {
            create();
            answer([campaign()], [promotion()]);

            const headings = Array.from(root().querySelectorAll('.campaign-block h2')).map(heading => heading.textContent?.trim());

            expect(headings).toEqual(['Black Friday']);
            expect(root().querySelector('.campaign-block')!.compareDocumentPosition(root().querySelector('app-offer-catalog')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });

        it('shows only the campaigns when there are no independent promotions, with no empty section', () => {
            create();
            answer([campaign()], []);

            expect(root().querySelector('section.other')).toBeNull();
            expect(text()).not.toContain('Otras promociones');
        });

        it('shows only the independent promotions when there are no campaigns, with no empty banner area', () => {
            create();
            answer([], [promotion()]);

            expect(root().querySelector('.campaign-block')).toBeNull();
            expect(root().querySelector('.banner')).toBeNull();
            expect(cards()).toHaveLength(1);
        });

        it('mentions that the final price is confirmed in the cart when there is something to buy', () => {
            create();
            answer([], [promotion()]);

            expect(text()).toContain('El precio final de tu compra se confirma en el carrito');
        });
    });

    describe('no offers', () => {
        it('shows a clear message and a link to explore the catalog', () => {
            create();
            answer([], []);

            expect(text()).toContain('Por ahora no hay ofertas vigentes');
            expect(link('Ver productos')?.getAttribute('href')).toBe('/products');
            expect(root().querySelector('.banner')).toBeNull();
            expect(cards()).toHaveLength(0);
            expect(text()).not.toContain('El precio final de tu compra');
            expect(root().querySelector('[role="alert"]')).toBeNull();
        });

        it('does not ask for the catalog images when there is nothing to show', () => {
            create();
            answer([], []);

            expect(catalog.getCatalogProductsByIds).not.toHaveBeenCalled();
        });
    });

    describe('errors', () => {
        it('explains a total failure and offers a retry (not an empty-offers message)', () => {
            create();
            answer(new Error('x'), new Error('y'));

            expect(text()).toContain('No pudimos cargar las ofertas');
            expect(root().querySelector('[role="alert"]')).not.toBeNull();
            expect(text()).not.toContain('Por ahora no hay ofertas vigentes');
        });

        it('retries with a forced load and shows the offers when it works', () => {
            create();
            answer(new Error('x'), new Error('y'));

            button('Reintentar')!.click();
            answer([campaign()], [promotion()]);

            expect(text()).not.toContain('No pudimos cargar');
            expect(root().querySelector('.banner')).not.toBeNull();
            expect(cards()).toHaveLength(1);
        });

        it('forces the new load even if a recent one exists', () => {
            create();
            answer([campaign()], []);
            const forced = vi.spyOn(TestBed.inject(OffersService), 'load');

            component.retry();

            expect(forced).toHaveBeenCalledWith(true);
            answer([campaign()], []);
        });

        it('shows the independent promotions that did arrive when the campaigns fail, with a discreet notice', () => {
            create();
            answer(new Error('x'), [promotion()]);

            expect(cards()).toHaveLength(1);
            expect(text()).toContain('No pudimos cargar las campañas en este momento.');
            expect(root().querySelector('[role="alert"]')).toBeNull();
            expect(root().querySelector('.banner')).toBeNull();
        });

        it('shows the campaigns that did arrive when the independent promotions fail, with a discreet notice', () => {
            create();
            answer([campaign()], new Error('y'));

            expect(root().querySelector('.banner')).not.toBeNull();
            expect(cards()).toHaveLength(1);
            expect(text()).toContain('No pudimos cargar las promociones independientes en este momento.');
            expect(root().querySelector('[role="alert"]')).toBeNull();
        });

        it('says that nothing is available when one part failed and the other is empty, without calling it a total failure', () => {
            create();
            answer(new Error('x'), []);

            expect(text()).toContain('No pudimos cargar las campañas en este momento.');
            expect(text()).toContain('Por ahora no hay ofertas vigentes');
            expect(text()).not.toContain('No pudimos cargar las ofertas');
        });

        it('keeps the previous offers when a refresh fails, and says they may be outdated', () => {
            create();
            answer([campaign()], [promotion()]);

            component.retry();
            flush(`${base}/campaigns`, new Error('x'));
            flush(`${base}/promotions`, new Error('y'));
            fixture.detectChanges();

            expect(root().querySelector('.banner')).not.toBeNull();
            expect(cards()).toHaveLength(1);
            expect(text()).toContain('No pudimos actualizar las ofertas');
            expect(root().querySelector('[role="alert"]')).toBeNull();
        });
    });

    describe('banners on top and the catalog below', () => {
        const info = (id: string, categoryId: string, brandId: string, available = true) => ({
            id, name: id, principalImagePath: null, categoryId, categoryName: `Categoría ${categoryId}`, brandId, brandName: `Marca ${brandId}`,
            supplierId: 's1', supplierName: 'Bodega', available
        });
        const names = () => cards().map(card => card.querySelector('h3')?.textContent?.trim());
        const check = (label: string) => {
            Array.from(root().querySelectorAll<HTMLElement>('aside .option')).find(option => option.textContent?.trim() === label)!.querySelector('input')!.click();
            fixture.detectChanges();
        };
        const syrah = promotion({ id: 'pr2', type: 'BUY_X_PAY_Y', detail: '2x1', variants: [variant({ variantId: 'v2', productId: 'p2', productName: 'Syrah', previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000 })] });

        beforeEach(() => {
            catalog.getCatalogProductsByIds.mockReturnValue(of([info('p1', 'c1', 'b1'), info('p2', 'c2', 'b2', false)]));
        });

        const open = (campaigns: unknown[], promotions: unknown[], details: Record<string, unknown> = {}) => {
            create();
            vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
            answer(campaigns, promotions, details);
        };

        it('puts every campaign banner full width on top, then the search bar, the panel and the list', () => {
            open([campaign()], []);

            const order = ['.page-head', '.campaign-block .banner', 'form[role="search"]', 'aside', '[data-testid="result-count"]', 'app-listing-sort', 'app-offer-product-card']
                .map(selector => root().querySelector(selector)!);

            order.forEach((element, index) => {
                expect(element).not.toBeNull();
                if (index > 0) {
                    expect(order[index - 1].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
                }
            });
            expect(root().querySelector('.banner')?.closest('app-offer-catalog')).toBeNull();
            expect(root().querySelector('.banner')?.closest('aside')).toBeNull();
        });

        it('keeps the search bar and the catalog even when there are no campaigns', () => {
            open([], [promotion()]);

            expect(root().querySelector('.banner')).toBeNull();
            expect(root().querySelector('form[role="search"]')).not.toBeNull();
            expect(root().querySelector('aside')).not.toBeNull();
        });

        it('has the usual filters (from the catalog) next to the ones of the promotions', () => {
            open([campaign(), campaign({ id: 'c2', name: 'Navidad', slug: 'navidad' })], [promotion({ variants: [variant({ variantId: 'v9', productId: 'p9', productName: 'Suelto' })] })]);

            expect(Array.from(root().querySelectorAll('.group-toggle')).map(button => button.querySelector('span')?.textContent?.trim())).toEqual([
                'Tipo de promoción', 'Campaña', 'Categorías', 'Marcas', 'Disponibilidad', 'Proveedores', 'Precio'
            ]);
        });

        it('combines a brand, a category, a price range and 2x1 in the same list', () => {
            open([campaign()], [syrah]);

            expect(names()).toEqual(['Malbec Reserva', 'Syrah']);

            check('Categoría c2');
            check('Marca b2');
            check('2x1');
            const max = root().querySelector<HTMLInputElement>('input[aria-label="Precio máximo"]')!;

            max.value = '12000';
            max.dispatchEvent(new Event('input'));
            max.dispatchEvent(new Event('change'));
            fixture.detectChanges();

            expect(names()).toEqual(['Syrah']);
        });

        it('keeps every banner when the filters leave no product, with the message in the list', () => {
            open([campaign(), campaign({ id: 'c2', name: 'Navidad', slug: 'navidad' })], []);

            check('Descuento de importe fijo');

            expect(root().querySelectorAll('.banner')).toHaveLength(2);
            expect(cards()).toHaveLength(0);
            expect(root().querySelector('[data-testid="no-match"]')?.textContent).toContain('No hay productos que coincidan con los filtros');
        });

        it('filters by campaign, with the wines of each campaign and the independent ones in the same list', () => {
            open(
                [campaign(), campaign({ id: 'c2', name: 'Navidad', slug: 'navidad' })],
                [promotion({ variants: [variant({ variantId: 'v9', productId: 'p9', productName: 'Suelto' })] })],
                { 'black-friday': detail({}, [promotion({ campaignSlug: 'black-friday' })]), navidad: detail({ id: 'c2', slug: 'navidad', name: 'Navidad' }, [syrah]) }
            );

            expect(names()).toEqual(['Malbec Reserva', 'Syrah', 'Suelto']);

            check('Navidad');
            expect(names()).toEqual(['Syrah']);

            check('Navidad');
            check('Otras promociones');
            expect(names()).toEqual(['Suelto']);
            expect(root().querySelectorAll('.banner')).toHaveLength(2);
        });

        it('shows «Cargando vinos» in the list while the wines of a campaign arrive', () => {
            create();
            flush(`${base}/campaigns`, [campaign()]);
            flush(`${base}/promotions`, []);
            fixture.detectChanges();

            expect(root().querySelector('.banner')).not.toBeNull();
            expect(root().querySelector('[data-testid="catalog-loading"]')).not.toBeNull();
        });
    });

    describe('informative footnote', () => {
        it('keeps the note that the final price is confirmed in the cart, under the catalog', () => {
            create();
            answer([campaign()], [promotion()]);

            const note = root().querySelector('.footnote');

            expect(note?.textContent).toContain('El precio final de tu compra se confirma en el carrito');
            expect(root().querySelector('app-offer-catalog')!.compareDocumentPosition(note!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });

        it('does not show the note when there are no offers', () => {
            create();
            answer([], []);

            expect(root().querySelector('.footnote')).toBeNull();
        });
    });

    describe('accessibility', () => {
        it('has no <main> of its own (the layout already has the only one) and ordered headings: h1, the campaign as h2 and the wines as h3', () => {
            create();
            answer([campaign()], [promotion({ variants: [variant({ variantId: 'v9', productId: 'p9', productName: 'Chardonnay' })] })]);

            expect(root().querySelector('main')).toBeNull();
            expect(root().querySelectorAll('h1')).toHaveLength(1);
            expect(Array.from(root().querySelectorAll('h1, .campaign-block h2, app-offer-product-card h3')).map(heading => heading.tagName)).toEqual(['H1', 'H2', 'H3', 'H3']);
        });

        it('names each campaign section, the search and the filters for assistive technology', () => {
            create();
            answer([campaign()], []);

            const section = root().querySelector('section.campaign-block')!;

            expect(root().querySelector(`#${section.getAttribute('aria-labelledby')}`)?.textContent).toBe('Black Friday');
            expect(root().querySelector('form[role="search"]')?.getAttribute('aria-label')).toBe('Buscar en las ofertas');
            expect(root().querySelector('aside')?.getAttribute('aria-label')).toBe('Filtros');
        });

        it('says what each amount is for screen readers, without relying on the strike-through or the color', () => {
            create();
            answer([campaign()], []);

            const hidden = Array.from(cards()[0].querySelectorAll('.sr-only')).map(item => item.textContent?.trim());

            expect(hidden).toEqual(['Precio anterior:', 'Precio en oferta:']);
        });

        it('has a loading and an error state announced to assistive technology', () => {
            create();
            expect(root().querySelector('[role="status"]')).not.toBeNull();

            answer(new Error('x'), new Error('y'));
            expect(root().querySelector('[role="alert"]')).not.toBeNull();
        });

        it('keeps everything reachable by keyboard: one link per card, a link per banner and nothing out of the tab order', () => {
            create();
            answer([campaign()], [promotion()]);

            const focusable = Array.from(root().querySelectorAll('.campaign-block a, .campaign-block button, .catalog-content a, .catalog-content button'));

            // Un enlace por banner y uno por tarjeta (la campaña y la independiente son del mismo vino: una tarjeta).
            expect(focusable.length).toBe(2);
            expect(focusable.every(element => element.getAttribute('tabindex') !== '-1')).toBe(true);
        });
    });
});

describe('the public route /offers', () => {
    const fakeOffers = (campaigns: PublicCampaign[] = [], promotions: PublicPromotion[] = []) => ({
        status: signal('ready'),
        campaigns: signal(campaigns),
        independentPromotions: signal(promotions),
        campaignsFailed: signal(false),
        promotionsFailed: signal(false),
        load: vi.fn().mockReturnValue(of(undefined)),
        getCampaign: vi.fn()
    });

    it('opens by typing the address, with no session', async () => {
        TestBed.configureTestingModule({
            providers: [
                provideRouter(routes),
                { provide: OffersService, useValue: fakeOffers() },
                { provide: ProductService, useValue: { getCatalogProductsByIds: () => of([]) } }
            ]
        });

        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl('/offers');
        harness.detectChanges();

        expect(TestBed.inject(Router).url).toBe('/offers');
        expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Ofertas');
    });

    it('has no guard and loads on demand', () => {
        const route = routes.find(candidate => candidate.path === 'offers');

        expect(route).toBeDefined();
        expect(route?.canActivate ?? []).toHaveLength(0);
        expect(route?.canMatch ?? []).toHaveLength(0);
        expect(route?.loadComponent).toBeTypeOf('function');
    });

    it('does not interfere with the campaign page, the management area or the other routes', () => {
        const paths = routes.map(route => route.path);

        expect(paths.filter(path => path === 'offers')).toHaveLength(1);
        expect(paths).toContain('campaigns/:slug');
        expect(paths).toContain('management');
        expect(paths.indexOf('offers')).toBeLessThan(paths.indexOf('**'));
        for (const path of ['', 'home', 'products', 'products/:id', 'cart']) {
            expect(paths).toContain(path);
        }
        expect(routes.find(route => route.path === 'management')?.canMatch).toBeDefined();
    });
});
