import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { computed, signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';

import { PublicCampaign } from '../../models/offers';
import { OffersService } from '../../services/offers.service';

import { ProductService } from '../../services/product.service';
import { Product } from '../../models/product';
import { Home } from './home';
import { hasDuplicates, liveRegions, liveTexts, nestedLiveRegions } from '../../testing/live-regions';
import { pageOf } from '../../testing/page-fixtures';

const makeProduct = (index: number, minPrice: number | null): Product => ({
  id: `prod-${index}`,
  name: `Vino ${index}`,
  description: null,
  active: true,
  supplierId: 'sup-1',
  supplierName: 'Bodega Test',
  categoryId: 'cat-1',
  categoryName: 'Tintos',
  brandId: 'brand-1',
  brandName: 'Marca Test',
  principalImagePath: null,
  images: [],
  minPrice,
  hasActiveVariants: minPrice !== null,
  availableStock: minPrice !== null ? 5 : 0,
  available: minPrice !== null
});

describe('Home featured products', () => {
  let fixture: ComponentFixture<Home>;
  let component: Home;

  const campaigns = signal<PublicCampaign[]>([]);
  let loadOffers: ReturnType<typeof vi.fn>;
  let getCatalog: ReturnType<typeof vi.fn>;

  const campaign = (): PublicCampaign => ({
    id: 'c1', name: 'Hot Sale', description: 'Descuentos', slug: 'hot-sale', coverImageUrl: null,
    startAt: '2026-01-01T00:00:00', endAt: '2026-12-31T00:00:00', promotionCount: 1, promotions: []
  });

  const configure = async (products: Product[], offers: { list?: PublicCampaign[]; load?: () => Observable<void> } = {}) => {
    campaigns.set(offers.list ?? []);
    loadOffers = vi.fn(offers.load ?? (() => of(undefined)));
    getCatalog = vi.fn(() => of(pageOf(products, { page: 0, size: 100 })));
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideRouter([]),
        { provide: OffersService, useValue: { load: loadOffers, featuredCampaign: computed(() => campaigns()[0] ?? null) } },
        {
          provide: ProductService,
          useValue: { getCatalogProducts: getCatalog }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('should render the four featured wines without user interaction', async () => {
    await configure([
      makeProduct(1, 1000),
      makeProduct(2, 2000),
      makeProduct(3, 3000),
      makeProduct(4, 4000),
      makeProduct(5, 5000)
    ]);

    const element = fixture.nativeElement as HTMLElement;
    const cards = element.querySelectorAll('.featured-card');

    expect(component.featuredProducts.length).toBe(4);
    expect(cards.length).toBe(4);
    expect(element.textContent).toContain('Descubrí nuestros');
    expect(element.querySelector('.featured-message')).toBeNull();
  });

  it('should display the backend minimum price and the consult state', async () => {
    await configure([
      makeProduct(1, 1500),
      makeProduct(2, null),
      makeProduct(3, 3500),
      makeProduct(4, 4500)
    ]);

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('.featured-price strong').length).toBe(3);
    expect(element.textContent).toContain('Consultar opciones');
  });

  it('should only show active products', async () => {
    await configure([
      makeProduct(1, 1000),
      { ...makeProduct(2, 2000), active: false },
      makeProduct(3, 3000),
      makeProduct(4, 4000),
      makeProduct(5, 5000)
    ]);

    expect(component.featuredProducts.map(item => item.product.id))
      .toEqual(['prod-1', 'prod-3', 'prod-4', 'prod-5']);
  });

  describe('featured campaign banner', () => {
    const products = [makeProduct(1, 1000)];
    const el = () => fixture.nativeElement as HTMLElement;

    it('shows the banner at the top of Home, after the hero and before the featured wines', async () => {
      await configure(products, { list: [campaign()] });

      const order = Array.from(el().querySelectorAll('.home-page > *')).map(node => node.className.split(' ')[0] || node.tagName.toLowerCase());

      expect(order.slice(0, 3)).toEqual(['hero', 'app-featured-campaign', 'featured-products']);
      expect(el().querySelector('app-featured-campaign h2')?.textContent).toBe('Hot Sale');
      expect(el().querySelector('app-featured-campaign a.banner-link')?.getAttribute('href')).toBe('/campaigns/hot-sale');
    });

    it('keeps the hero and the rest of Home untouched', async () => {
      await configure(products, { list: [campaign()] });

      expect(el().querySelector('.hero h1')?.textContent).toContain('Cada vino tiene');
      expect(el().querySelectorAll('.featured-card')).toHaveLength(1);
      expect(el().querySelector('.experience')).not.toBeNull();
      expect(el().querySelector('.home-cta')).not.toBeNull();
    });

    it('shows nothing and reserves no space when there are no campaigns', async () => {
      await configure(products, { list: [] });

      expect(el().querySelector('app-featured-campaign')?.children.length).toBe(0);
      expect(el().querySelector('app-featured-campaign .banner')).toBeNull();
    });

    it('works normally when the offers cannot be loaded', async () => {
      await configure(products, { load: () => throwError(() => new Error('boom')) });

      expect(el().querySelector('app-featured-campaign .banner')).toBeNull();
      expect(el().querySelectorAll('.featured-card')).toHaveLength(1);
    });

    it('uses the shared load once and does not duplicate requests', async () => {
      await configure(products, { list: [campaign()] });

      expect(loadOffers).toHaveBeenCalledTimes(1);
      expect(getCatalog).toHaveBeenCalledTimes(1);
      expect(getCatalog).toHaveBeenCalledWith({}, { page: 0, size: 4 });
    });

    it('does not block the wines while the offers are still loading', async () => {
      await configure(products, { load: () => new Observable<void>(() => undefined) });

      expect(el().querySelectorAll('.featured-card')).toHaveLength(1);
      expect(el().querySelector('app-featured-campaign .banner')).toBeNull();
    });
  });

  describe('page structure', () => {
    it('has no <main> of its own: the only main landmark is the one of the layout', async () => {
      await configure([makeProduct(1, 1000)], { list: [] });

      expect((fixture.nativeElement as HTMLElement).querySelector('main')).toBeNull();
      expect((fixture.nativeElement as HTMLElement).querySelector('.home-page h1')).not.toBeNull();
    });
  });

});
