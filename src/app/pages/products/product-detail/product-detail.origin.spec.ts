import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { Product } from '../../../models/product';
import { AuthService } from '../../../services/auth.service';
import { CartService } from '../../../services/cart.service';
import { CatalogService } from '../../../services/catalog.service';
import { OffersService } from '../../../services/offers.service';
import { ProductService } from '../../../services/product.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { CatalogOriginService } from '../../../shared/navigation/catalog-origin';
import { ProductDetail } from './product-detail';

@Component({ template: '' })
class BlankPage {}

const product: Product = {
  id: 'prod-1', name: 'Malbec', description: null, active: true, supplierId: 's', supplierName: 'Bodega',
  categoryId: 'c', categoryName: 'Tintos', brandId: 'b', brandName: 'Marca', principalImagePath: null, images: [],
  minPrice: 21000, hasActiveVariants: true, availableStock: 10, available: true
};

describe('ProductDetail: volver al listado de origen', () => {
  let harness: RouterTestingHarness;
  let router: Router;
  let campaigns: ReturnType<typeof signal<{ slug: string; name: string }[]>>;
  let status: ReturnType<typeof signal<'idle' | 'loading' | 'ready' | 'error'>>;
  let load: ReturnType<typeof vi.fn>;

  const back = () => harness.routeNativeElement!.querySelector<HTMLButtonElement>('.detail-header .btn-back')!;
  const label = () => back().textContent!.replace(/\s+/g, ' ').trim();

  const configure = async (roles: string[] = []) => {
    campaigns = signal([{ slug: 'black-friday', name: 'Black Friday' }]);
    status = signal<'idle' | 'loading' | 'ready' | 'error'>('ready');
    load = vi.fn(() => of(undefined));

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: BlankPage },
          { path: 'products', component: BlankPage },
          { path: 'offers', component: BlankPage },
          { path: 'campaigns/:slug', component: BlankPage },
          { path: 'products/:id', component: ProductDetail },
          { path: 'management/products', component: BlankPage },
          { path: 'management/products/:id', component: ProductDetail }
        ]),
        { provide: ProductService, useValue: { getProductById: () => of(product), getInactiveProductById: () => of(product) } },
        { provide: ProductVariantService, useValue: { getVariantsByProduct: () => of([]), getInactiveVariantsByProduct: () => of([]) } },
        { provide: CatalogService, useValue: { getProductVariants: () => of([]) } },
        { provide: CartService, useValue: { addItem: vi.fn(), previewGuest: vi.fn() } },
        {
          provide: OffersService,
          useValue: {
            catalogPromotions: signal([]), loadCatalogPromotions: () => of(undefined), load, status, campaigns,
            campaignsFailed: signal(false)
          }
        },
        {
          provide: AuthService,
          useValue: {
            isLoggedIn: () => roles.length > 0,
            hasRole: (role: string) => roles.includes(role),
            hasPermission: () => roles.includes('ROLE_ADMIN')
          }
        }
      ]
    }).compileComponents();

    TestBed.inject(CatalogOriginService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create('/');
  };

  const enter = async (listing: string, detail = '/products/prod-1') => {
    await harness.navigateByUrl(listing);
    await harness.navigateByUrl(detail);
    harness.detectChanges();
  };

  const clickBack = async () => {
    back().click();
    await harness.fixture.whenStable();
  };

  it('goes back to the catalog with its search, filters, sort and page', async () => {
    await configure();
    await enter('/products?name=malbec&categoryId=c1&minPrice=1000&availability=stock&sort=price-asc&page=2');

    expect(label()).toBe('← Volver al catálogo');

    await clickBack();

    expect(router.url).toBe('/products?name=malbec&categoryId=c1&minPrice=1000&availability=stock&sort=price-asc&page=2');
  });

  it('goes back to the offers with their filters', async () => {
    await configure();
    await enter('/offers?type=2x1&name=syrah&sort=price-desc');

    expect(label()).toBe('← Volver a ofertas');

    await clickBack();

    expect(router.url).toBe('/offers?type=2x1&name=syrah&sort=price-desc');
  });

  it('goes back to the campaign, naming it', async () => {
    await configure();
    await enter('/campaigns/black-friday?brandId=b1&sort=name-desc');

    expect(label()).toBe('← Volver a Black Friday');

    await clickBack();

    expect(router.url).toBe('/campaigns/black-friday?brandId=b1&sort=name-desc');
  });

  it('shows a neutral text while the campaigns are loading and asks for them', async () => {
    await configure();
    status.set('idle');
    await enter('/campaigns/black-friday');

    expect(label()).toBe('← Volver a la campaña');
    expect(load).toHaveBeenCalled();

    status.set('ready');
    harness.detectChanges();

    expect(label()).toBe('← Volver a Black Friday');
  });

  it('falls back to the offers when the campaign of origin no longer exists', async () => {
    await configure();
    campaigns.set([]);
    await enter('/campaigns/terminada');

    expect(label()).toBe('← Volver a ofertas');

    await clickBack();

    expect(router.url).toBe('/offers');
  });

  it('goes to the catalog by default when entered directly, without context', async () => {
    await configure();
    await harness.navigateByUrl('/products/prod-1');
    harness.detectChanges();

    expect(label()).toBe('← Volver al catálogo');

    await clickBack();

    expect(router.url).toBe('/products');
  });

  it('goes to the catalog by default when coming from the home', async () => {
    await configure();
    await enter('/');

    expect(label()).toBe('← Volver al catálogo');

    await clickBack();

    expect(router.url).toBe('/products');
  });

  it('works the same for a customer', async () => {
    await configure(['ROLE_CUSTOMER']);
    await enter('/offers?type=2x1');

    await clickBack();

    expect(router.url).toBe('/offers?type=2x1');
  });

  it('lets the staff come back to the store listing they came from when the detail is the public one', async () => {
    await configure(['ROLE_ADMIN']);
    await enter('/offers?type=2x1');

    expect(label()).toBe('← Volver a ofertas');
  });

  it('keeps the management going back to its own catalog', async () => {
    await configure(['ROLE_ADMIN']);
    await enter('/offers', '/management/products/prod-1');

    expect(label()).toBe('← Volver a gestión de productos');

    await clickBack();

    expect(router.url).toBe('/management/products');
  });

  it('keeps the staff going back to the management when entering the public detail directly', async () => {
    await configure(['ROLE_ADMIN']);
    await harness.navigateByUrl('/products/prod-1');
    harness.detectChanges();

    expect(label()).toBe('← Volver a gestión de productos');

    await clickBack();

    expect(router.url).toBe('/management/products');
  });
});
