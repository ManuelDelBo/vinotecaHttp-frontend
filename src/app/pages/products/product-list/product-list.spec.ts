import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';

import { CatalogSearchService } from '../../../services/catalog-search.service';
import { CatalogService } from '../../../services/catalog.service';
import { OffersService } from '../../../services/offers.service';
import { ProductService } from '../../../services/product.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { Product } from '../../../models/product';
import { ProductList } from './product-list';

const makeProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 'prod-1',
  name: 'Malbec Reserva',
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
  minPrice: 1500,
  hasActiveVariants: true,
  availableStock: 5,
  available: true,
  ...overrides
});

describe('ProductList', () => {
  let fixture: ComponentFixture<ProductList>;
  let component: ProductList;
  let productService: {
    getProducts: ReturnType<typeof vi.fn>;
    getCatalogProducts: ReturnType<typeof vi.fn>;
    getInactiveProducts: ReturnType<typeof vi.fn>;
    deleteProduct: ReturnType<typeof vi.fn>;
    activateProduct: ReturnType<typeof vi.fn>;
  };
  let router: { url: string; navigate: ReturnType<typeof vi.fn> };
  let variantService: { getInactiveVariantsByProduct: ReturnType<typeof vi.fn> };
  let modal: { confirm: ReturnType<typeof vi.fn> };
  let currentUrl = '/products';
  let inactiveVariants: unknown[] = [];

  beforeEach(() => {
    currentUrl = '/products';
    inactiveVariants = [];
  });
  let catalogService: {
    getCategories: ReturnType<typeof vi.fn>;
    getBrands: ReturnType<typeof vi.fn>;
    getSuppliers: ReturnType<typeof vi.fn>;
  };

  const configure = async (
    params: Record<string, string>,
    products: Product[] = [makeProduct()],
    catalogSuppliers?: ReturnType<typeof vi.fn>
  ) => {
    productService = {
      getProducts: vi.fn().mockReturnValue(of(products)),
      getCatalogProducts: vi.fn().mockReturnValue(of(products)),
      getInactiveProducts: vi.fn().mockReturnValue(of(products)),
      deleteProduct: vi.fn(),
      activateProduct: vi.fn().mockReturnValue(of(void 0))
    };

    variantService = { getInactiveVariantsByProduct: vi.fn().mockReturnValue(of(inactiveVariants)) };
    modal = { confirm: vi.fn().mockResolvedValue(true) };

    // Catálogo público: las mismas opciones para visitantes y usuarios con sesión.
    catalogService = {
      getCategories: vi.fn().mockReturnValue(of([{ id: 'cat-1', name: 'Tintos' }])),
      getBrands: vi.fn().mockReturnValue(of([{ id: 'brand-1', name: 'Marca Test' }])),
      getSuppliers: catalogSuppliers ?? vi.fn().mockReturnValue(of([{ id: 'sup-1', name: 'Bodega Test' }]))
    };

    router = {
      url: currentUrl,
      navigate: vi.fn().mockResolvedValue(true)
    };

    await TestBed.configureTestingModule({
      imports: [ProductList],
      providers: [
        { provide: ProductService, useValue: productService },
        { provide: CatalogService, useValue: catalogService },
        { provide: ModalService, useValue: modal },
        { provide: OffersService, useValue: { catalogPromotions: signal([]), loadCatalogPromotions: () => of(undefined) } },
        { provide: ProductVariantService, useValue: variantService },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(params) },
            queryParamMap: of(convertToParamMap(params)),
            navigate: vi.fn()
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ProductList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('should request products filtered by supplier when supplierId is present', async () => {
    await configure({ supplierId: 'sup-1', supplierName: 'Bodega Test' });

    expect(productService.getCatalogProducts).toHaveBeenCalledWith(
      expect.objectContaining({ supplierId: 'sup-1' })
    );
    expect(component.hasEntityFilter).toBe(true);
    expect(component.contextLabel).toContain('Bodega Test');

    const banner = fixture.nativeElement.querySelector('.context-banner');
    expect(banner?.textContent).toContain('Mostrando productos filtrados por');
    expect(banner?.textContent).toContain('Quitar filtro');
  });

  it('should request products filtered by category and brand', async () => {
    await configure({ categoryId: 'cat-1', brandId: 'brand-1' });

    expect(productService.getCatalogProducts).toHaveBeenCalledWith(
      expect.objectContaining({ categoryId: 'cat-1', brandId: 'brand-1' })
    );
    expect(component.contextLabel).toContain('Categoría: Tintos');
    expect(component.contextLabel).toContain('Marca: Marca Test');
  });

  it('should clear the entity filter and reload the catalog', async () => {
    await configure({ supplierId: 'sup-1', supplierName: 'Bodega Test' });
    productService.getCatalogProducts.mockClear();

    component.removeContextFilter();

    expect(component.hasEntityFilter).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {} })
    );
    expect(productService.getCatalogProducts).toHaveBeenCalledWith(
      expect.objectContaining({ supplierId: undefined })
    );
  });

  it('should render the backend minimum price and the unavailable state', async () => {
    await configure({}, [
      makeProduct({ id: 'a', name: 'Con precio', minPrice: 2500 }),
      makeProduct({ id: 'b', name: 'Sin variantes', minPrice: null, hasActiveVariants: false, available: false, availableStock: 0 })
    ]);

    const priceValues = fixture.nativeElement.querySelectorAll('app-product-card .card-now');
    const unavailable = fixture.nativeElement.querySelectorAll('app-product-card .card-from:not(:first-child), app-product-card .card-from');
    const texts = Array.from(unavailable).map(item => (item as HTMLElement).textContent?.trim());

    expect(priceValues.length).toBe(1);
    expect(priceValues[0].textContent?.trim().length).toBeGreaterThan(0);
    expect(texts).toContain('Desde');
    expect(texts).toContain('Sin variantes disponibles');
  });

  it('should fill the filters from the public catalog', async () => {
    await configure({});

    expect(catalogService.getCategories).toHaveBeenCalled();
    expect(catalogService.getBrands).toHaveBeenCalled();
    expect(catalogService.getSuppliers).toHaveBeenCalled();

    // El catálogo público los muestra como casillas en el panel lateral (el proveedor, en una sección contraída).
    const labels = (group: string) => Array.from(
      fixture.nativeElement.querySelectorAll(`[data-testid="group-${group}"] .option`) as NodeListOf<HTMLElement>
    ).map(option => option.textContent?.trim());

    expect(labels('categoryId')).toContain('Tintos');
    expect(labels('brandId')).toContain('Marca Test');
    expect(component.filterGroups.find(group => group.key === 'supplierId')?.options.map(option => option.label)).toContain('Bodega Test');
    expect(component.filtersError).toBe('');
  });

  it('should keep the management screen with its drop-down filters and without the side panel', async () => {
    currentUrl = '/management/products';
    await configure({});

    expect(fixture.nativeElement.querySelector('app-filter-panel')).toBeNull();
    expect(fixture.nativeElement.querySelector('.filters #category')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.filters #brand')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.filters #supplier')).not.toBeNull();
  });

  it('should tell the user when a filter could not be loaded instead of hiding it', async () => {
    await configure({}, [makeProduct()], vi.fn().mockReturnValue(throwError(() => ({ status: 500 }))));

    expect(component.suppliers).toEqual([]);
    expect(component.filtersError).toContain('No se pudieron cargar todos los filtros');
    expect(fixture.nativeElement.textContent).toContain('No se pudieron cargar todos los filtros');
    // El catálogo sigue funcionando.
    expect(productService.getCatalogProducts).toHaveBeenCalled();
  });

  // ---------- Etapa 4: disponibilidad en el catálogo ----------

  it('should use the public catalog for visitors and the management search for staff', async () => {
    await configure({});

    expect(productService.getCatalogProducts).toHaveBeenCalled();
    expect(productService.getProducts).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    currentUrl = '/management/products';
    await configure({});

    expect(productService.getProducts).toHaveBeenCalled();
    expect(productService.getCatalogProducts).not.toHaveBeenCalled();
  });

  it('should always list products with stock before those without, whatever the chosen order', async () => {
    const outOfStock = { hasActiveVariants: true, available: false, availableStock: 0 };

    await configure({}, [
      makeProduct({ id: 'a', name: 'Alfa agotado', minPrice: 500, ...outOfStock }),
      makeProduct({ id: 'b', name: 'Beta disponible', minPrice: 3000 }),
      makeProduct({ id: 'c', name: 'Gama agotado', minPrice: 9000, ...outOfStock }),
      makeProduct({ id: 'd', name: 'Delta disponible', minPrice: 1000 })
    ]);

    const order = () => component.sortedProducts.map(product => product.id);

    component.sortBy = 'name-asc';
    expect(order()).toEqual(['b', 'd', 'a', 'c']);

    component.sortBy = 'name-desc';
    expect(order()).toEqual(['d', 'b', 'c', 'a']);

    component.sortBy = 'price-asc';
    expect(order()).toEqual(['d', 'b', 'a', 'c']);

    component.sortBy = 'price-desc';
    expect(order()).toEqual(['b', 'd', 'c', 'a']);
  });

  it('should show out-of-stock products with their price and a "Sin stock" label, not as disabled', async () => {
    await configure({}, [
      makeProduct({ id: 'a', name: 'Agotado', minPrice: 2500, available: false, availableStock: 0 }),
      makeProduct({ id: 'b', name: 'Disponible', minPrice: 1000 })
    ]);

    const cards = Array.from(fixture.nativeElement.querySelectorAll('app-product-card')) as HTMLElement[];
    const soldOut = cards.find(card => card.textContent?.includes('Agotado'))!;
    const inStock = cards.find(card => card.textContent?.includes('Disponible'))!;

    expect(soldOut.querySelector('.card-stock')?.textContent).toContain('Sin stock');
    expect(soldOut.querySelector('.card-now')?.textContent?.trim().length).toBeGreaterThan(0);
    expect(inStock.querySelector('.card-stock')).toBeNull();
  });

  // ---------- Etapa 4: reactivar producto y variantes ----------

  it('should ask explicitly, with the amount, before reactivating the variants of a product', async () => {
    currentUrl = '/management/products';
    inactiveVariants = [{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }];
    await configure({});

    await component.activateProduct(makeProduct({ active: false }));

    expect(modal.confirm).toHaveBeenCalledTimes(2);
    expect(modal.confirm.mock.calls[1][0].message).toContain('3 variante(s)');
    expect(productService.activateProduct).toHaveBeenCalledWith('prod-1', true);
  });

  it('should reactivate only the product when the user declines the variants', async () => {
    currentUrl = '/management/products';
    inactiveVariants = [{ id: 'v1' }];
    await configure({});
    modal.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await component.activateProduct(makeProduct({ active: false }));

    expect(productService.activateProduct).toHaveBeenCalledWith('prod-1', false);
  });

  it('should not ask about variants when the product has none inactive', async () => {
    currentUrl = '/management/products';
    await configure({});

    await component.activateProduct(makeProduct({ active: false }));

    expect(modal.confirm).toHaveBeenCalledTimes(1);
    expect(productService.activateProduct).toHaveBeenCalledWith('prod-1', false);
  });

  it('should sort products by minimum price without breaking null prices', async () => {
    await configure({}, [
      makeProduct({ id: 'a', name: 'Caro', minPrice: 3000 }),
      makeProduct({ id: 'b', name: 'Sin precio', minPrice: null, hasActiveVariants: false, available: false, availableStock: 0 }),
      makeProduct({ id: 'c', name: 'Barato', minPrice: 1000 })
    ]);

    component.sortBy = 'price-asc';

    expect(component.sortedProducts.map(product => product.id)).toEqual(['c', 'a', 'b']);
  });

  describe('shared search implementation', () => {
    it('asks for the products through the same search service the header uses, keeping all the filters', async () => {
      await configure({ categoryId: 'cat-1', brandId: 'brand-1', supplierId: 'sup-1', name: 'malbec' });

      const service = TestBed.inject(CatalogSearchService);
      const spy = vi.spyOn(service, 'searchProducts');

      component.search();

      expect(spy).toHaveBeenCalledWith('malbec', { name: 'malbec', categoryId: 'cat-1', brandId: 'brand-1', supplierId: 'sup-1' });
      expect(productService.getCatalogProducts).toHaveBeenLastCalledWith({
        name: 'malbec', categoryId: 'cat-1', brandId: 'brand-1', supplierId: 'sup-1'
      });
    });

    it('writes the filters in the address with the parameters shared with the global search', async () => {
      await configure({ categoryId: 'cat-1', categoryName: 'Tintos' });

      component.searchName = 'malbec';
      component.search();

      expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({
        queryParams: { categoryId: 'cat-1', categoryName: 'Tintos', name: 'malbec' }
      }));
    });
  });

  describe('side filter panel (public catalog)', () => {
    const products = [
      makeProduct({ id: 'a', name: 'Alfa', categoryId: 'cat-1', brandId: 'brand-1', minPrice: 1000 }),
      makeProduct({ id: 'b', name: 'Beta', categoryId: 'cat-2', categoryName: 'Blancos', brandId: 'brand-1', minPrice: 3000 }),
      makeProduct({ id: 'c', name: 'Gama', categoryId: 'cat-3', categoryName: 'Rosados', brandId: 'brand-2', minPrice: 5000 }),
      makeProduct({ id: 'd', name: 'Delta', categoryId: 'cat-1', brandId: 'brand-2', minPrice: null, hasActiveVariants: false, available: false, availableStock: 0 })
    ];
    const ids = () => component.products.map(product => product.id).sort();
    const filters = (selections: Record<string, string[]>, minPrice: number | null = null, maxPrice: number | null = null) => ({
      selections: { categoryId: [], brandId: [], supplierId: [], ...selections }, minPrice, maxPrice
    });

    it('shows the panel in the public catalog', async () => {
      await configure({}, products);

      expect(fixture.nativeElement.querySelector('app-filter-panel aside')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.search-bar #searchName')).not.toBeNull();
    });

    it('with a single choice asks the server, as before', async () => {
      await configure({}, products);
      productService.getCatalogProducts.mockClear();

      component.onPanelFiltersChange(filters({ categoryId: ['cat-1'] }));

      expect(productService.getCatalogProducts).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 'cat-1' }));
    });

    it('combines several categories and brands on this side without asking the server again', async () => {
      await configure({}, products);

      component.onPanelFiltersChange(filters({ categoryId: ['cat-1', 'cat-2'] }));
      expect(productService.getCatalogProducts).toHaveBeenLastCalledWith(expect.objectContaining({ categoryId: undefined }));
      expect(ids()).toEqual(['a', 'b', 'd']);

      productService.getCatalogProducts.mockClear();
      component.onPanelFiltersChange(filters({ categoryId: ['cat-1', 'cat-2'], brandId: ['brand-1', 'brand-2'] }, 2000, null));

      expect(productService.getCatalogProducts).not.toHaveBeenCalled();
      expect(ids()).toEqual(['b']);
    });

    it('filters by the price range on the "desde" price and leaves out the products with no price', async () => {
      await configure({}, products);

      component.onPanelFiltersChange(filters({}, 2000, 5000));

      expect(ids()).toEqual(['b', 'c']);

      component.onPanelFiltersChange(filters({}, null, 1000));

      expect(ids()).toEqual(['a']);
    });

    it('goes back to the first page and shows the number of results when filtering', async () => {
      await configure({}, products);
      component.currentPage = 3;

      component.onPanelFiltersChange(filters({ brandId: ['brand-2'] }));

      expect(component.currentPage).toBe(1);
      expect(component.products).toHaveLength(2);
    });

    describe('page in the address', () => {
      const many = Array.from({ length: 30 }, (_, index) => makeProduct({ id: `p${index}`, name: `Vino ${String(index).padStart(2, '0')}` }));

      it('writes the page in the address when it is not the first, and leaves it out of the first', async () => {
        await configure({}, many);

        component.changePage(2);

        expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { page: '2' } }));

        component.changePage(1);

        expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: {} }));
      });

      it('opens on the page of the address', async () => {
        await configure({ page: '3' }, many);

        expect(component.currentPage).toBe(3);
        expect(component.paginatedProducts[0].id).toBe('p24');
      });

      it('falls back to the last page, or the first, when the page of the address does not exist or is not valid', async () => {
        await configure({ page: '99' }, many);
        expect(component.currentPage).toBe(3);

        TestBed.resetTestingModule();
        await configure({ page: 'abc' }, many);
        expect(component.currentPage).toBe(1);
      });

      it('goes back to the first page when something else changes the address', async () => {
        await configure({ page: '3' }, many);

        component.onPanelFiltersChange(filters({ brandId: ['brand-1'] }));

        expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: expect.not.objectContaining({ page: expect.anything() }) }));
      });
    });

    it('writes several choices and the range in the address, and keeps the old single-value links working', async () => {
      await configure({}, products);

      component.onPanelFiltersChange(filters({ categoryId: ['cat-1', 'cat-2'], brandId: ['brand-1'] }, 1000, 4000));

      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
        queryParams: { categoryId: 'cat-1,cat-2', brandId: 'brand-1', brandName: 'Marca Test', minPrice: '1000', maxPrice: '4000' }
      }));
    });

    it('reads several choices and the range from the address', async () => {
      await configure({ categoryId: 'cat-1,cat-2', minPrice: '2000' }, products);

      expect(component.filters.selections['categoryId']).toEqual(['cat-1', 'cat-2']);
      expect(component.filters.minPrice).toBe(2000);
      expect(ids()).toEqual(['b']);
    });

    it('names every chosen category in the banner', async () => {
      await configure({ categoryId: 'cat-1,cat-2' }, products);
      component.categories = [{ id: 'cat-1', name: 'Tintos' }, { id: 'cat-2', name: 'Blancos' }];

      expect(component.contextLabel).toContain('Categoría: Tintos, Blancos');
    });

    it('"Limpiar" removes the choices, the range and the typed name', async () => {
      await configure({ categoryId: 'cat-1', minPrice: '10', name: 'alfa' }, products);

      component.clearFilters();

      expect(component.filters.selections['categoryId']).toEqual([]);
      expect(component.filters.minPrice).toBeNull();
      expect(component.searchName).toBe('');
      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: {} }));
    });

    it('"Quitar filtro" removes the choices but keeps the price range', async () => {
      await configure({ categoryId: 'cat-1', minPrice: '10' }, products);

      component.removeContextFilter();

      expect(component.filters.selections['categoryId']).toEqual([]);
      expect(component.filters.minPrice).toBe(10);
    });

  describe('availability and sorting (D9.2)', () => {
      const stock = [
        makeProduct({ id: 'a', name: 'Alfa', minPrice: 3000 }),
        makeProduct({ id: 'b', name: 'Beta agotado', minPrice: 1000, available: false, availableStock: 0 }),
        makeProduct({ id: 'c', name: 'Gama', minPrice: 2000, categoryId: 'cat-2' }),
        makeProduct({ id: 'd', name: 'Delta agotado', minPrice: 500, available: false, availableStock: 0, categoryId: 'cat-2' })
      ];
      const ids = () => component.products.map(product => product.id).sort();
      const order = () => component.sortedProducts.map(product => product.id);
      const withFilters = (selections: Record<string, string[]>, minPrice: number | null = null, maxPrice: number | null = null) => ({
        selections: { categoryId: [], brandId: [], supplierId: [], availability: [], ...selections }, minPrice, maxPrice
      });

      it('offers «Solo productos con stock» in the panel as a group of its own', async () => {
        await configure({}, stock);

        const group = component.filterGroups.find(item => item.key === 'availability')!;

        expect(group.label).toBe('Disponibilidad');
        expect(group.options).toEqual([{ value: 'stock', label: 'Solo productos con stock' }]);
      });

      it('keeps only the products with stock (using available) and shows them all otherwise', async () => {
        await configure({}, stock);
        expect(ids()).toEqual(['a', 'b', 'c', 'd']);

        component.onPanelFiltersChange(withFilters({ availability: ['stock'] }));

        expect(ids()).toEqual(['a', 'c']);
      });

      it('combines the stock filter with the category and the price range, with no new request', async () => {
        await configure({}, stock);
        productService.getCatalogProducts.mockClear();

        component.onPanelFiltersChange(withFilters({ availability: ['stock'], categoryId: ['cat-1', 'cat-2'] }, 2500, null));

        expect(productService.getCatalogProducts).not.toHaveBeenCalled();
        expect(ids()).toEqual(['a']);
      });

      it('range of prices uses minPrice, ignoring promotions', async () => {
        await configure({}, stock);
        (component as any).offerByProduct = new Map([['a', { productId: 'a', badge: '50% OFF', variants: [{ finalTotal: 1 }] }]]);

        component.onPanelFiltersChange(withFilters({}, 2500, 3500));

        expect(ids()).toEqual(['a']);
      });

      it('"Quitar filtro" keeps the stock filter', async () => {
        await configure({ categoryId: 'cat-1', availability: 'stock' }, stock);

        component.removeContextFilter();

        expect(component.filters.selections['availability']).toEqual(['stock']);
      });

      it('writes the stock filter and the order in the address and reads them back', async () => {
        await configure({}, stock);

        component.onPanelFiltersChange(withFilters({ availability: ['stock'] }));
        component.onSortChange('price-desc');

        expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
          queryParams: { availability: 'stock', sort: 'price-desc' }
        }));

        TestBed.resetTestingModule();
        await configure({ availability: 'stock', sort: 'price-desc' }, stock);

        expect(component.filters.selections['availability']).toEqual(['stock']);
        expect(component.sortBy).toBe('price-desc');
        expect(ids()).toEqual(['a', 'c']);
      });

      it('does not write the default order in the address', async () => {
        await configure({ sort: 'name-asc' }, stock);

        component.onSortChange('default');

        expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: {} }));
      });

      it('ignores an unknown order in the address', async () => {
        await configure({ sort: 'nada' }, stock);

        expect(component.sortBy).toBe('default');
      });

      it('shows the five options of the order, the default first', async () => {
        await configure({}, stock);

        const options = Array.from(fixture.nativeElement.querySelectorAll('app-listing-sort option')) as HTMLOptionElement[];

        expect(options.map(option => option.textContent?.trim())).toEqual([
          'Predeterminado', 'Precio: menor a mayor', 'Precio: mayor a menor', 'Nombre: A-Z', 'Nombre: Z-A'
        ]);
        expect(fixture.nativeElement.querySelector('#sortBy')).toBeNull();
      });

      it('sorts: default keeps the catalog order (stock first); then each criterion, going back to page 1', async () => {
        await configure({}, stock);
        component.currentPage = 2;

        component.onSortChange('default');
        expect(order()).toEqual(['a', 'c', 'b', 'd']);
        expect(component.currentPage).toBe(1);

        component.onSortChange('price-asc');
        expect(order()).toEqual(['c', 'a', 'd', 'b']);

        component.onSortChange('price-desc');
        expect(order()).toEqual(['a', 'c', 'b', 'd']);

        component.onSortChange('name-asc');
        expect(order()).toEqual(['a', 'c', 'b', 'd']);

        component.onSortChange('name-desc');
        expect(order()).toEqual(['c', 'a', 'd', 'b']);
      });

      it('sorts the filtered list, not the whole catalog', async () => {
        await configure({}, stock);

        component.onPanelFiltersChange(withFilters({ categoryId: ['cat-2'] }));
        component.onSortChange('price-asc');

        expect(order()).toEqual(['c', 'd']);
      });

      it('management keeps its own order list and does not read the order from the address', async () => {
        currentUrl = '/management/products';
        await configure({ sort: 'price-desc' }, stock);

        expect(component.sortBy).toBe('name-asc');
        expect(fixture.nativeElement.querySelector('#sortBy')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('app-listing-sort')).toBeNull();
      });
    });

    it('does not apply a price range in management', async () => {
      currentUrl = '/management/products';
      await configure({ minPrice: '2000' }, products);

      expect(component.products).toHaveLength(4);
    });
  });
});
