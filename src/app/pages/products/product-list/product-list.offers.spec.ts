import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { Product } from '../../../models/product';
import { PublicPromotion, PublicPromotionVariant } from '../../../models/offers';
import { CatalogService } from '../../../services/catalog.service';
import { OffersService } from '../../../services/offers.service';
import { ProductService } from '../../../services/product.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { ProductList } from './product-list';
import { pageOf } from '../../../testing/page-fixtures';

const product = (id: string, name: string, overrides: Partial<Product> = {}): Product => ({
    id, name, description: null, active: true, supplierId: 's', supplierName: 'Bodega', categoryId: 'c', categoryName: 'Tintos',
    brandId: 'b', brandName: 'Marca', principalImagePath: null, images: [], minPrice: 10000, hasActiveVariants: true,
    availableStock: 5, available: true, ...overrides
});

const variant = (overrides: Partial<PublicPromotionVariant> = {}): PublicPromotionVariant => ({
    variantId: 'v1', productId: 'p1', productName: 'Malbec', attribute: '750 ml', price: 10000, previewQuantity: 1,
    previewOriginalTotal: 10000, previewFinalTotal: 8000, previewDiscount: 2000, ...overrides
});

const promotion = (overrides: Partial<PublicPromotion> = {}): PublicPromotion => ({
    id: 'pr1', name: 'interna', type: 'PERCENT_OFF', detail: '20 %', startAt: '', endAt: '', campaignSlug: null,
    variants: [variant()], ...overrides
});

describe('ProductList: promociones en el catálogo', () => {
    let fixture: ComponentFixture<ProductList>;
    let catalogPromotions: ReturnType<typeof signal<PublicPromotion[]>>;
    let loadCatalogPromotions: ReturnType<typeof vi.fn>;
    let productService: { getCatalogProducts: ReturnType<typeof vi.fn>; getProducts: ReturnType<typeof vi.fn> };
    let router: { url: string; navigate: ReturnType<typeof vi.fn> };

    const root = () => fixture.nativeElement as HTMLElement;
    const cards = () => Array.from(root().querySelectorAll<HTMLElement>('app-product-card, article.product-card'));
    const badge = (card: HTMLElement) => card.querySelector('[data-testid="badge"]')?.textContent ?? null;
    const flat = (card: HTMLElement) => (card.textContent ?? '').replace(/\s+/g, ' ').replace('$ ', '$');

    const configure = async (options: {
        products?: Product[];
        promotions?: PublicPromotion[];
        url?: string;
        load?: () => Observable<void>;
    } = {}) => {
        const products = options.products ?? [product('p1', 'Malbec')];

        catalogPromotions = signal(options.promotions ?? []);
        loadCatalogPromotions = vi.fn(options.load ?? (() => of(undefined)));
        productService = { getCatalogProducts: vi.fn().mockReturnValue(of(pageOf(products, {}, 100))), getProducts: vi.fn().mockReturnValue(of(pageOf(products, {}, 100))) };
        router = { url: options.url ?? '/products', navigate: vi.fn().mockResolvedValue(true) };

        await TestBed.configureTestingModule({
            imports: [ProductList],
            providers: [
                { provide: ProductService, useValue: productService },
                { provide: OffersService, useValue: { catalogPromotions, loadCatalogPromotions } },
                {
                    provide: CatalogService,
                    useValue: { getCategories: () => of([]), getBrands: () => of([]), getSuppliers: () => of([]) }
                },
                { provide: ModalService, useValue: { confirm: vi.fn() } },
                { provide: ProductVariantService, useValue: { getInactiveVariantsByProduct: () => of([]) } },
                { provide: Router, useValue: router },
                {
                    provide: ActivatedRoute,
                    useValue: { snapshot: { queryParamMap: convertToParamMap({}) }, queryParamMap: of(convertToParamMap({})) }
                }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(ProductList);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    describe('product without promotions', () => {
        it('keeps the regular «Desde» price and shows no badge', async () => {
            await configure();

            expect(badge(cards()[0])).toBeNull();
            expect(flat(cards()[0])).toContain('Desde');
            expect(flat(cards()[0])).toContain('$10.000');
            expect(cards()[0].querySelector('del')).toBeNull();
        });

        it('only the promoted product is marked when there are several', async () => {
            await configure({
                products: [product('p1', 'Malbec'), product('p2', 'Torrontés')],
                promotions: [promotion()]
            });

            expect(cards().map(badge)).toEqual(['20% OFF', null]);
            expect(flat(cards()[1])).toContain('Desde');
        });
    });

    describe('benefits (taken from the backend, nothing is calculated)', () => {
        it('percentage discount: badge, crossed original price and promotional price', async () => {
            await configure({ promotions: [promotion()] });

            const card = cards()[0];

            expect(badge(card)).toBe('20% OFF');
            expect(card.querySelector('del')?.textContent).toContain('$10.000');
            expect(card.querySelector('strong.now')?.textContent).toContain('$8.000');
            expect(flat(card)).not.toContain('Desde');
        });

        it('fixed amount discount', async () => {
            await configure({
                promotions: [promotion({ type: 'AMOUNT_OFF', detail: '$ 2000 menos por unidad' })]
            });

            expect(badge(cards()[0])).toBe('$2.000 OFF');
        });

        it('2x1 and 3x2 show the backend totals for the units it previewed', async () => {
            await configure({
                products: [product('p1', 'Malbec'), product('p2', 'Torrontés')],
                promotions: [
                    promotion({
                        id: 'a', type: 'BUY_X_PAY_Y', detail: '2x1',
                        variants: [variant({ previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000 })]
                    }),
                    promotion({
                        id: 'b', type: 'BUY_X_PAY_Y', detail: '3x2',
                        variants: [variant({ variantId: 'v2', productId: 'p2', productName: 'Torrontés', previewQuantity: 3, previewOriginalTotal: 30000, previewFinalTotal: 20000, previewDiscount: 10000 })]
                    })
                ]
            });

            expect(cards().map(badge)).toEqual(['2x1', '3x2']);
            expect(flat(cards()[0])).toContain('Llevando 2');
            expect(cards()[0].querySelector('strong.now')?.textContent).toContain('$10.000');
            expect(cards()[1].querySelector('strong.now')?.textContent).toContain('$20.000');
        });

        it('special price', async () => {
            await configure({
                promotions: [promotion({ type: 'FIXED_PRICE', detail: 'Precio promocional', variants: [variant({ previewFinalTotal: 7000, previewDiscount: 3000 })] })]
            });

            expect(badge(cards()[0])).toBe('Precio especial');
            expect(cards()[0].querySelector('strong.now')?.textContent).toContain('$7.000');
        });

        it('shows the amounts of the backend even if they are odd, without recalculating', async () => {
            await configure({ promotions: [promotion({ variants: [variant({ previewOriginalTotal: 777, previewFinalTotal: 111, previewDiscount: 666 })] })] });

            expect(flat(cards()[0])).toContain('$777');
            expect(flat(cards()[0])).toContain('$111');
        });

        it('does not show the crossed price when the backend informs no saving', async () => {
            await configure({ promotions: [promotion({ variants: [variant({ previewFinalTotal: 10000, previewDiscount: 0 })] })] });

            expect(cards()[0].querySelector('del')).toBeNull();
        });

        it('never shows internal promotion names', async () => {
            await configure({ promotions: [promotion({ name: 'descuento interno secreto' })] });

            expect(root().textContent).not.toContain('descuento interno secreto');
        });
    });

    describe('variants', () => {
        it('lists each promoted presentation with its own price and benefit, without assuming the same for all', async () => {
            await configure({
                promotions: [
                    promotion({ id: 'a', variants: [variant()] }),
                    promotion({
                        id: 'b', type: 'FIXED_PRICE', detail: 'Precio promocional',
                        variants: [variant({ variantId: 'v2', attribute: '1 L', price: 15000, previewOriginalTotal: 15000, previewFinalTotal: 12000, previewDiscount: 3000 })]
                    })
                ]
            });

            const items = Array.from(cards()[0].querySelectorAll('.presentations li')).map(item => (item.textContent ?? '').replace(/\s+/g, ' '));

            expect(items).toHaveLength(2);
            expect(items[0]).toContain('750 ml');
            expect(items[0]).toContain('$8.000');
            expect(items[1]).toContain('1 L');
            expect(items[1]).toContain('Precio especial');
            expect(items[1]).toContain('$12.000');
            expect(cards()).toHaveLength(1);
        });

        it('only shows the presentations that have a promotion (the others are not given a price)', async () => {
            await configure({ promotions: [promotion()] });

            expect(cards()[0].querySelectorAll('.attribute')).toHaveLength(1);
            expect(flat(cards()[0])).toContain('750 ml');
            expect(flat(cards()[0])).not.toContain('1 L');
        });

        it('a variant reached by two promotions appears once with the best saving', async () => {
            await configure({
                promotions: [
                    promotion({ id: 'a', variants: [variant({ previewFinalTotal: 9000, previewDiscount: 1000 })] }),
                    promotion({ id: 'b', type: 'FIXED_PRICE', detail: 'Precio promocional', variants: [variant({ previewFinalTotal: 7000, previewDiscount: 3000 })] })
                ]
            });

            expect(cards()[0].querySelectorAll('strong.now')).toHaveLength(1);
            expect(cards()[0].querySelector('strong.now')?.textContent).toContain('$7.000');
        });
    });

    describe('loading and errors', () => {
        it('asks the shared load once and never blocks the catalog', async () => {
            await configure({ promotions: [promotion()] });

            expect(loadCatalogPromotions).toHaveBeenCalledTimes(1);
            expect(productService.getCatalogProducts).toHaveBeenCalled();
        });

        it('shows the catalog with regular prices while the promotions are still loading', async () => {
            await configure({ load: () => new Observable<void>(() => undefined) });

            expect(cards()).toHaveLength(1);
            expect(flat(cards()[0])).toContain('Desde');
            expect(badge(cards()[0])).toBeNull();
        });

        it('keeps working with regular prices and no badges when the promotions fail', async () => {
            await configure({ load: () => throwError(() => new Error('falla')) });

            expect(cards()).toHaveLength(1);
            expect(badge(cards()[0])).toBeNull();
            expect(flat(cards()[0])).toContain('$10.000');
            expect(root().querySelector('.message.error')).toBeNull();
        });

        it('does not reload the promotions when the filters reload the products', async () => {
            await configure({ promotions: [promotion()] });

            fixture.componentInstance.search();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(loadCatalogPromotions).toHaveBeenCalledTimes(1);
            expect(badge(cards()[0])).toBe('20% OFF');
        });
    });

    describe('current card features', () => {
        it('the whole card is one link to the product detail, with no inner buttons', async () => {
            await configure({ promotions: [promotion()] });

            expect(cards()[0].querySelectorAll('a')).toHaveLength(1);
            expect(cards()[0].querySelector('a')?.textContent).toContain('Malbec');
            expect(cards()[0].querySelector('button')).toBeNull();
        });

        it('still shows the «Sin stock» label next to the offer', async () => {
            await configure({ products: [product('p1', 'Malbec', { available: false, availableStock: 0 })], promotions: [promotion()] });

            expect(flat(cards()[0])).toContain('Sin stock');
            expect(badge(cards()[0])).toBe('20% OFF');
        });

        it('keeps the name and the image or placeholder (the card of the store has no brand or supplier)', async () => {
            await configure({ promotions: [promotion()] });

            expect(flat(cards()[0])).toContain('Malbec');
            expect(cards()[0].querySelector('[data-testid="image-placeholder"]')).not.toBeNull();
        });
    });

    describe('customer vs management', () => {
        it('the public catalog shows offers and has no management controls', async () => {
            await configure({ promotions: [promotion()] });

            expect(badge(cards()[0])).toBe('20% OFF');
            expect(root().querySelector('.btn-danger, .btn-activate')).toBeNull();
            expect(flat(root())).not.toContain('Editar');
        });

        it('management keeps its internal prices, with no badges and without asking for promotions', async () => {
            await configure({ url: '/management/products', promotions: [promotion()] });

            expect(badge(cards()[0])).toBeNull();
            expect(flat(cards()[0])).toContain('Desde');
            expect(loadCatalogPromotions).not.toHaveBeenCalled();
        });

        it('management keeps its edit and disable controls', async () => {
            await configure({ url: '/management/products', promotions: [promotion()] });

            const labels = Array.from(cards()[0].querySelectorAll('button')).map(button => button.textContent?.trim());

            expect(labels).toEqual(['Ver detalle', 'Editar', 'Deshabilitar']);
        });
    });
});
