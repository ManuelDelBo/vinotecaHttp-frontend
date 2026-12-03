import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { PublicPromotion } from '../../models/offers';
import { Product } from '../../models/product';
import { CampaignOption } from './offer-filters';
import { OfferCatalog } from './offer-catalog';
import { OfferProduct, buildOfferProducts, withCatalogData } from './offer-products';

const variant = (productId: string, productName: string, finalTotal: number, extra: Record<string, unknown> = {}) => ({
    variantId: `v-${productId}`, productId, productName, attribute: '750 ml', price: 10000,
    previewQuantity: 1, previewOriginalTotal: 20000, previewFinalTotal: finalTotal, previewDiscount: 20000 - finalTotal, ...extra
});

const promotion = (type: string, detail: string, campaignSlug: string | null, variants: unknown[]) => ({
    id: `${type}-${detail}-${campaignSlug}`, name: 'x', type, detail, startAt: '', endAt: '', campaignSlug, variants
}) as unknown as PublicPromotion;

const info = (id: string, category: [string, string], brand: [string, string], supplier: [string, string], available: boolean) => [id, {
    id, categoryId: category[0], categoryName: category[1], brandId: brand[0], brandName: brand[1], supplierId: supplier[0], supplierName: supplier[1],
    available, principalImagePath: null
} as unknown as Product] as const;

const TINTOS: [string, string] = ['c1', 'Tintos'];
const BLANCOS: [string, string] = ['c2', 'Blancos'];
const ROSADOS: [string, string] = ['c3', 'Rosados'];
const CATENA: [string, string] = ['b1', 'Catena'];
const RUTINI: [string, string] = ['b2', 'Rutini'];
const ZUCCARDI: [string, string] = ['b3', 'Zuccardi'];
const S1: [string, string] = ['s1', 'Bodega Uno'];
const S2: [string, string] = ['s2', 'Bodega Dos'];

const CATALOG = new Map<string, Product>([
    info('p1', TINTOS, CATENA, S1, true),
    info('p2', TINTOS, RUTINI, S1, true),
    info('p3', TINTOS, CATENA, S2, false),
    info('p4', BLANCOS, RUTINI, S2, true),
    info('p5', BLANCOS, ZUCCARDI, S1, true),
    info('p6', BLANCOS, CATENA, S1, true),
    info('p7', ROSADOS, ZUCCARDI, S2, false)
]);

const PROMOTIONS: PublicPromotion[] = [
    promotion('PERCENT_OFF', '20 %', 'black-friday', [variant('p1', 'Malbec', 8000)]),
    promotion('BUY_X_PAY_Y', '2x1', 'black-friday', [variant('p2', 'Syrah', 10000, { previewQuantity: 2, previewOriginalTotal: 20000 })]),
    promotion('BUY_X_PAY_Y', '3x2', 'black-friday', [variant('p3', 'Merlot', 20000, { previewQuantity: 3, previewOriginalTotal: 30000 })]),
    promotion('AMOUNT_OFF', '$2.000', 'cyber', [variant('p4', 'Chardonnay', 9000)]),
    promotion('FIXED_PRICE', 'Precio promocional', 'cyber', [variant('p5', 'Torrontés', 5000)]),
    promotion('PERCENT_OFF', '15 %', null, [variant('p6', 'Blanco', 15000)]),
    promotion('FIXED_PRICE', 'Precio promocional', null, [variant('p7', 'Rosado', 7000)]),
    // Sin datos del catálogo (el catálogo no lo trae).
    promotion('PERCENT_OFF', '10 %', null, [variant('p8', 'Álamo sin dato', 6000)])
];

const CAMPAIGNS: CampaignOption[] = [{ slug: 'black-friday', name: 'Black Friday' }, { slug: 'cyber', name: 'Cyber' }];

@Component({
    imports: [OfferCatalog],
    template: `<app-offer-catalog [products]="products()" [campaigns]="campaigns()" [loading]="loading()" />`
})
class Host {
    products = signal<OfferProduct[]>(withCatalogData(buildOfferProducts(PROMOTIONS), CATALOG));
    campaigns = signal<CampaignOption[]>(CAMPAIGNS);
    loading = signal(false);
}

describe('OfferCatalog', () => {
    let fixture: ComponentFixture<Host>;
    let host: Host;
    let router: Router;

    const root = (): HTMLElement => fixture.nativeElement;
    const names = (): string[] => Array.from(root().querySelectorAll('app-offer-product-card h3')).map(heading => (heading.textContent ?? '').trim());
    const labels = (group: string): string[] =>
        Array.from(root().querySelectorAll(`[data-testid="group-${group}"] .option`)).map(option => option.textContent?.trim() ?? '');
    const check = (group: string, label: string) => {
        Array.from(root().querySelectorAll<HTMLElement>(`[data-testid="group-${group}"] .option`)).find(option => option.textContent?.trim() === label)!
            .querySelector('input')!.click();
        fixture.detectChanges();
    };
    const type = (selector: string, value: string, event = 'change') => {
        const input = root().querySelector<HTMLInputElement>(selector)!;

        input.value = value;
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event(event));
        fixture.detectChanges();
    };
    const search = (term: string) => {
        type('#offer-search', term, 'input');
        root().querySelector<HTMLButtonElement>('.btn-search')!.click();
        fixture.detectChanges();
    };
    const sortBy = (key: string) => {
        const select = root().querySelector<HTMLSelectElement>('[data-testid="sort-select"]')!;

        select.value = key;
        select.dispatchEvent(new Event('change'));
        fixture.detectChanges();
    };
    const count = () => root().querySelector('[data-testid="result-count"]')?.textContent?.trim();

    const create = async (url = '/') => {
        router = TestBed.inject(Router);
        if (url !== '/') {
            await router.navigateByUrl(url);
        }
        fixture = TestBed.createComponent(Host);
        host = fixture.componentInstance;
        fixture.detectChanges();
    };

    beforeEach(async () => {
        await TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([])] }).compileComponents();
    });

    describe('structure', () => {
        beforeEach(() => create());

        it('has the search bar on top, then the filter panel on the left and the list on the right', () => {
            const search = root().querySelector('form[role="search"]')!;
            const layout = root().querySelector('.catalog-layout')!;

            expect(search.compareDocumentPosition(layout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
            expect(layout.children[0].tagName).toBe('APP-FILTER-PANEL');
            expect(layout.children[1].classList.contains('catalog-content')).toBe(true);
        });

        it('shows the result count and the sort selector before the cards', () => {
            const content = root().querySelector('.catalog-content')!;
            const heading = content.querySelector('.list-heading')!;

            expect(heading.querySelector('[data-testid="result-count"]')).not.toBeNull();
            expect(heading.querySelector('app-listing-sort')).not.toBeNull();
            expect(heading.compareDocumentPosition(content.querySelector('.products-grid')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
            expect(count()).toBe('8 resultado(s)');
        });

        it('shows the usual filters of Productos and the specific ones of the promotions', () => {
            expect(Array.from(root().querySelectorAll('.group-toggle')).map(button => button.querySelector('span')?.textContent?.trim())).toEqual([
                'Tipo de promoción', 'Campaña', 'Categorías', 'Marcas', 'Disponibilidad', 'Proveedores', 'Precio'
            ]);
            expect(labels('type')).toEqual(['Porcentaje de descuento', '2x1', '3x2', 'Descuento de importe fijo', 'Precio especial']);
            expect(labels('campaign')).toEqual(['Black Friday', 'Cyber', 'Otras promociones']);
            expect(labels('categoryId')).toEqual(['Blancos', 'Rosados', 'Tintos']);
            expect(labels('brandId')).toEqual(['Catena', 'Rutini', 'Zuccardi']);
            expect(labels('availability')).toEqual(['Solo productos con stock']);
            expect(root().querySelector('input[aria-label="Precio mínimo"]')).not.toBeNull();
        });

        it('offers the suppliers inside their collapsible group', () => {
            const toggle = root().querySelector<HTMLElement>('[data-testid="group-supplierId"] .group-toggle')!;

            expect(toggle.getAttribute('aria-expanded')).toBe('false');

            toggle.click();
            fixture.detectChanges();

            expect(labels('supplierId')).toEqual(['Bodega Dos', 'Bodega Uno']);
        });
    });

    describe('search by name', () => {
        beforeEach(() => create());

        it('finds products by part of the name, ignoring case and accents', () => {
            search('TORRONTES');
            expect(names()).toEqual(['Torrontés']);

            search('alamo');
            expect(names()).toEqual(['Álamo sin dato']);
        });

        it('searches with Enter (submitting the form) as well as with the button', () => {
            type('#offer-search', 'malb', 'input');
            root().querySelector('form')!.dispatchEvent(new Event('submit'));
            fixture.detectChanges();

            expect(names()).toEqual(['Malbec']);
        });

        it('does not search while typing, only when asked', () => {
            type('#offer-search', 'malb', 'input');

            expect(names()).toHaveLength(8);
        });

        it('combines the search with the filters', () => {
            check('type', 'Precio especial');
            search('ro');
            sortBy('name-asc');

            expect(names()).toEqual(['Rosado', 'Torrontés']);
        });

        it('writes the search in the address and «Limpiar» removes it together with the filters', () => {
            const navigate = vi.spyOn(router, 'navigate');

            search('malbec');
            expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { name: 'malbec' } }));

            check('type', 'Porcentaje de descuento');
            root().querySelector<HTMLButtonElement>('.btn-clear')!.click();
            fixture.detectChanges();

            expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: {} }));
            expect(names()).toHaveLength(8);
            expect(root().querySelector<HTMLInputElement>('#offer-search')!.value).toBe('');
        });
    });

    describe('each filter', () => {
        beforeEach(() => create());

        it.each([
            ['Porcentaje de descuento', ['Álamo sin dato', 'Blanco', 'Malbec']],
            ['2x1', ['Syrah']],
            ['3x2', ['Merlot']],
            ['Descuento de importe fijo', ['Chardonnay']],
            ['Precio especial', ['Rosado', 'Torrontés']]
        ])('by promotion type «%s»', (label, expected) => {
            check('type', label);
            sortBy('name-asc');

            expect(names()).toEqual(expected);
        });

        it('by category (several at once)', () => {
            check('categoryId', 'Tintos');
            sortBy('name-asc');
            expect(names()).toEqual(['Malbec', 'Merlot', 'Syrah']);

            check('categoryId', 'Rosados');
            expect(names()).toEqual(['Malbec', 'Merlot', 'Rosado', 'Syrah']);
        });

        it('by brand', () => {
            check('brandId', 'Zuccardi');
            sortBy('name-asc');

            expect(names()).toEqual(['Rosado', 'Torrontés']);
        });

        it('by supplier', () => {
            root().querySelector<HTMLElement>('[data-testid="group-supplierId"] .group-toggle')!.click();
            fixture.detectChanges();
            check('supplierId', 'Bodega Dos');
            sortBy('name-asc');

            expect(names()).toEqual(['Chardonnay', 'Merlot', 'Rosado']);
        });

        it('by stock, using what the catalog says (a product the catalog does not know is not shown as in stock)', () => {
            check('availability', 'Solo productos con stock');
            sortBy('name-asc');

            expect(names()).toEqual(['Blanco', 'Chardonnay', 'Malbec', 'Syrah', 'Torrontés']);
        });

        it('by campaign, and the independent ones with «Otras promociones»', () => {
            check('campaign', 'Cyber');
            sortBy('name-asc');
            expect(names()).toEqual(['Chardonnay', 'Torrontés']);

            check('campaign', 'Otras promociones');
            expect(names()).toEqual(['Álamo sin dato', 'Blanco', 'Chardonnay', 'Rosado', 'Torrontés']);
        });

        it('by price range, on the effective cost with the limits included', () => {
            type('input[aria-label="Precio mínimo"]', '8000');
            type('input[aria-label="Precio máximo"]', '10000');
            sortBy('price-asc');

            expect(names()).toEqual(['Malbec', 'Chardonnay', 'Syrah']);
        });

        it('compares a 3x2 by what the needed quantity costs, not by a unit price', () => {
            type('input[aria-label="Precio máximo"]', '10000');

            expect(names()).not.toContain('Merlot');
        });
    });

    describe('combining filters', () => {
        beforeEach(() => create());

        it('brand, category, price range and 2x1 at the same time', () => {
            check('brandId', 'Rutini');
            check('categoryId', 'Tintos');
            type('input[aria-label="Precio mínimo"]', '5000');
            type('input[aria-label="Precio máximo"]', '15000');
            check('type', '2x1');

            expect(names()).toEqual(['Syrah']);
        });

        it('shows nothing when the combination has no product, with the message', () => {
            check('brandId', 'Rutini');
            check('type', '3x2');

            expect(names()).toEqual([]);
            expect(root().querySelector('[data-testid="no-match"]')?.textContent).toContain('No hay productos que coincidan con los filtros');
            expect(count()).toBe('0 resultado(s)');
        });

        it('type, campaign, stock and search together', () => {
            check('type', 'Precio especial');
            check('campaign', 'Cyber');
            check('availability', 'Solo productos con stock');
            search('torr');

            expect(names()).toEqual(['Torrontés']);
        });

        it('a product the catalog does not know never matches a category, brand, supplier or stock filter', () => {
            check('categoryId', 'Blancos');
            check('categoryId', 'Tintos');
            check('categoryId', 'Rosados');

            expect(names()).not.toContain('Álamo sin dato');
        });
    });

    describe('campaign filter', () => {
        it('does not exist with only one campaign, and a campaign in the address is ignored', async () => {
            await create('/?campaign=cyber');
            host.campaigns.set([CAMPAIGNS[0]]);
            fixture.detectChanges();

            expect(root().querySelector('[data-testid="group-campaign"]')).toBeNull();
            expect(names()).toHaveLength(8);
        });

        it('does not exist without campaigns (a single campaign page)', async () => {
            await create();
            host.campaigns.set([]);
            fixture.detectChanges();

            expect(root().querySelector('[data-testid="group-campaign"]')).toBeNull();
        });

        it('has no «Otras promociones» when everything belongs to a campaign', async () => {
            await create();
            host.products.set(withCatalogData(buildOfferProducts(PROMOTIONS.slice(0, 5)), CATALOG));
            fixture.detectChanges();

            expect(labels('campaign')).toEqual(['Black Friday', 'Cyber']);
        });
    });

    describe('sorting', () => {
        beforeEach(() => create());

        it('default keeps the order the backend sent', () => {
            expect(names()).toEqual(['Malbec', 'Syrah', 'Merlot', 'Chardonnay', 'Torrontés', 'Blanco', 'Rosado', 'Álamo sin dato']);
        });

        it('by price from lowest to highest (effective cost)', () => {
            sortBy('price-asc');

            expect(names()).toEqual(['Torrontés', 'Álamo sin dato', 'Rosado', 'Malbec', 'Chardonnay', 'Syrah', 'Blanco', 'Merlot']);
        });

        it('by price from highest to lowest', () => {
            sortBy('price-desc');

            expect(names()).toEqual(['Merlot', 'Blanco', 'Syrah', 'Chardonnay', 'Malbec', 'Rosado', 'Álamo sin dato', 'Torrontés']);
        });

        it('by name A-Z and Z-A', () => {
            sortBy('name-asc');
            expect(names()).toEqual(['Álamo sin dato', 'Blanco', 'Chardonnay', 'Malbec', 'Merlot', 'Rosado', 'Syrah', 'Torrontés']);

            sortBy('name-desc');
            expect(names()).toEqual(['Torrontés', 'Syrah', 'Rosado', 'Merlot', 'Malbec', 'Chardonnay', 'Blanco', 'Álamo sin dato']);
        });

        it('sorts what the filters left', () => {
            check('type', 'Precio especial');
            sortBy('price-desc');

            expect(names()).toEqual(['Rosado', 'Torrontés']);
        });
    });

    describe('empty and loading states', () => {
        it('says that nothing matches when there are no products at all', async () => {
            await create();
            host.products.set([]);
            fixture.detectChanges();

            expect(root().querySelector('[data-testid="no-match"]')).not.toBeNull();
        });

        it('says it is loading while the wines of a campaign are still arriving', async () => {
            await create();
            host.products.set([]);
            host.loading.set(true);
            fixture.detectChanges();

            expect(root().querySelector('[data-testid="catalog-loading"]')).not.toBeNull();
            expect(root().querySelector('[data-testid="no-match"]')).toBeNull();
        });

        it('hides the filters that depend on the catalog when the catalog did not bring the products', async () => {
            await create();
            host.products.set(buildOfferProducts(PROMOTIONS));
            fixture.detectChanges();

            expect(Array.from(root().querySelectorAll('.group-toggle')).map(button => button.querySelector('span')?.textContent?.trim()))
                .toEqual(['Tipo de promoción', 'Campaña', 'Precio']);
        });
    });

    describe('the address', () => {
        it('restores search, filters and order when the page is entered with them', async () => {
            await create('/?name=tor&type=percent,fixed&categoryId=c2&brandId=b3&availability=stock&minPrice=4000&maxPrice=12000&campaign=cyber&sort=price-desc');

            expect(names()).toEqual(['Torrontés']);
            expect(root().querySelector<HTMLInputElement>('#offer-search')!.value).toBe('tor');
            expect(root().querySelectorAll('aside input[type="checkbox"]:checked')).toHaveLength(6);
            expect(root().querySelector<HTMLSelectElement>('[data-testid="sort-select"]')!.value).toBe('price-desc');
        });

        it('writes every filter, the search and the order, leaving out what is empty or default', async () => {
            await create();
            const navigate = vi.spyOn(router, 'navigate');

            check('categoryId', 'Tintos');
            check('brandId', 'Catena');
            check('type', '2x1');
            check('availability', 'Solo productos con stock');
            sortBy('name-desc');

            expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
                queryParams: { type: '2x1', categoryId: 'c1', brandId: 'b1', availability: 'stock', sort: 'name-desc' }
            }));

            sortBy('default');
            expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
                queryParams: { type: '2x1', categoryId: 'c1', brandId: 'b1', availability: 'stock' }
            }));
        });

        it('follows the address when it changes (back and forward)', async () => {
            await create();

            await router.navigateByUrl('/?type=3x2&sort=name-desc');
            fixture.detectChanges();
            expect(names()).toEqual(['Merlot']);

            await router.navigateByUrl('/');
            fixture.detectChanges();
            expect(names()).toHaveLength(8);
        });

        it('ignores an invalid order and an invalid price', async () => {
            await create('/?sort=nada&minPrice=abc&maxPrice=-5');

            expect(names()).toHaveLength(8);
        });
    });
});
