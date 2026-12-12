import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { computed, signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';

import { PublicCampaign, PublicPromotion } from '../../models/offers';
import { Product } from '../../models/product';
import { CatalogService } from '../../services/catalog.service';
import { OffersService } from '../../services/offers.service';
import { ProductService } from '../../services/product.service';
import { Home } from './home';

const makeProduct = (index: number, minPrice: number | null = 1000): Product => ({
  id: `prod-${index}`,
  name: `Vino ${index}`,
  description: null,
  active: true,
  supplierId: 'sup-1',
  supplierName: 'Bodega Test',
  categoryId: 'cat-1',
  categoryName: 'Malbec',
  brandId: 'brand-1',
  brandName: 'Marca Test',
  principalImagePath: null,
  images: [],
  minPrice,
  hasActiveVariants: minPrice !== null,
  availableStock: minPrice !== null ? 5 : 0,
  available: minPrice !== null
});

const promotion = (productId: string): PublicPromotion => ({
  id: 'p1', name: 'Promo', type: 'PERCENT_OFF', detail: '20 %', startAt: '2026-01-01T00:00:00', endAt: '2026-12-31T00:00:00',
  campaignSlug: null,
  variants: [{
    variantId: `var-${productId}`, productId, productName: `Vino ${productId}`, attribute: '750 ml', price: 1000,
    previewQuantity: 1, previewOriginalTotal: 1000, previewFinalTotal: 800, previewDiscount: 200
  }]
});

describe('Home', () => {
  let fixture: ComponentFixture<Home>;
  let getBestSellers: ReturnType<typeof vi.fn>;
  let getByIds: ReturnType<typeof vi.fn>;

  const campaigns = signal<PublicCampaign[]>([]);
  const promotions = signal<PublicPromotion[]>([]);

  const campaign: PublicCampaign = {
    id: 'c1', name: 'Hot Sale', description: 'Descuentos', slug: 'hot-sale', coverImageUrl: null,
    startAt: '2026-01-01T00:00:00', endAt: '2026-12-31T00:00:00', promotionCount: 1, promotions: []
  };

  const configure = async (options: {
    best?: Observable<Product[]>;
    campaigns?: PublicCampaign[];
    promotions?: PublicPromotion[];
    categories?: { id: string; name: string }[];
    onSale?: Product[];
  } = {}) => {
    campaigns.set(options.campaigns ?? []);
    promotions.set(options.promotions ?? []);
    getBestSellers = vi.fn(() => options.best ?? of([makeProduct(2), makeProduct(1, null)]));
    getByIds = vi.fn(() => of(options.onSale ?? []));

    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideRouter([]),
        {
          provide: OffersService,
          useValue: {
            load: () => of(undefined),
            loadCatalogPromotions: () => of(undefined),
            featuredCampaign: computed(() => campaigns()[0] ?? null),
            catalogPromotions: promotions
          }
        },
        { provide: ProductService, useValue: { getBestSellers, getCatalogProductsByIds: getByIds } },
        {
          provide: CatalogService,
          useValue: {
            getCategories: () => of(options.categories ?? [
              { id: 'id-malbec', name: 'Malbec' }, { id: 'id-cab', name: 'Cabernet Sauvignon' }
            ])
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const names = (section: string) => Array.from(el().querySelectorAll(`${section} h3`)).map(node => node.textContent?.trim());
  const href = (selector: string) => el().querySelector(selector)?.getAttribute('href');

  it('shows the real best sellers in the order given by the backend', async () => {
    await configure();

    expect(getBestSellers).toHaveBeenCalledWith(16);
    expect(names('.best-sellers')).toEqual(['Vino 2', 'Vino 1']);
    expect(el().querySelector('.best-sellers')?.textContent).toContain('Marca Test');
    expect(el().querySelector('.best-sellers')?.textContent).toContain('Consultar opciones');
    expect(href('.catalog-link')).toBe('/products');
    expect(href('.hero-button')).toBe('/products');
  });

  it('does not invent a ranking when there are no sales or it cannot be loaded', async () => {
    await configure({ best: of([]) });

    expect(el().querySelectorAll('.best-sellers app-product-card')).toHaveLength(0);
    expect(el().textContent).toContain('Todavía no hay ventas suficientes');
  });

  it('says so when the best sellers fail', async () => {
    await configure({ best: throwError(() => new Error('boom')) });

    expect(el().textContent).toContain('No pudimos cargar los vinos');
  });

  it('shows only products with a current promotion, with the old and the new price', async () => {
    await configure({ best: of([]), promotions: [promotion('prod-7')], onSale: [makeProduct(7)] });

    expect(getByIds).toHaveBeenCalledWith(['prod-7']);
    expect(names('.offers')).toEqual(['Vino prod-7']);
    expect(el().querySelector('.offers del')?.textContent).toContain('1.000');
    expect(el().querySelector('.offers .now')?.textContent).toContain('800');
    expect(el().querySelector('.offers')?.textContent).toContain('20% OFF');
    expect(href('.offers-all-link')).toBe('/offers');
  });

  it('applies the promotion to a best seller too', async () => {
    await configure({ best: of([makeProduct(7)]), promotions: [promotion('prod-7')], onSale: [makeProduct(7)] });

    expect(el().querySelector('.best-sellers del')).not.toBeNull();
  });

  it('has no offers section without promotions', async () => {
    await configure();

    expect(el().querySelector('.offers')).toBeNull();
    expect(getByIds).not.toHaveBeenCalled();
  });

  it('links each category tile to the catalog filtered by that category', async () => {
    await configure();

    const links = Array.from(el().querySelectorAll('.category-tile')).map(node => node.getAttribute('href'));

    expect(links).toEqual([
      '/products?categoryId=id-malbec&categoryName=Malbec',
      '/products?categoryId=id-cab&categoryName=Cabernet%20Sauvignon'
    ]);
  });

  it('hides the tile of a category that does not exist', async () => {
    await configure({ categories: [{ id: 'id-malbec', name: 'MALBEC' }] });

    expect(el().querySelectorAll('.category-tile')).toHaveLength(1);
  });

  it('keeps the campaign right after the hero', async () => {
    await configure({ campaigns: [campaign] });

    const order = Array.from(el().querySelectorAll('.home-page > *')).map(node => node.className.split(' ')[0] || node.tagName.toLowerCase());

    expect(order.slice(0, 3)).toEqual(['hero', 'app-featured-campaign', 'home-section']);
    expect(href('app-featured-campaign a.banner-link')).toBe('/campaigns/hot-sale');
    expect(el().querySelector('main')).toBeNull();
  });
});
