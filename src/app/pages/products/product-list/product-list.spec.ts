import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';

import { CatalogService } from '../../../services/catalog.service';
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

    const priceValues = fixture.nativeElement.querySelectorAll('.price-value');
    const unavailable = fixture.nativeElement.querySelectorAll('.price-unavailable');

    expect(priceValues.length).toBe(1);
    expect(priceValues[0].textContent?.trim().length).toBeGreaterThan(0);
    expect(unavailable.length).toBe(1);
    expect(unavailable[0].textContent).toContain('Sin variantes disponibles');
  });

  it('should fill the filters from the public catalog', async () => {
    await configure({});

    expect(catalogService.getCategories).toHaveBeenCalled();
    expect(catalogService.getBrands).toHaveBeenCalled();
    expect(catalogService.getSuppliers).toHaveBeenCalled();

    const options = (id: string) => Array.from(
      fixture.nativeElement.querySelectorAll(`#${id} option`) as NodeListOf<HTMLOptionElement>
    ).map(option => option.textContent?.trim());

    expect(options('category')).toContain('Tintos');
    expect(options('brand')).toContain('Marca Test');
    expect(options('supplier')).toContain('Bodega Test');
    expect(component.filtersError).toBe('');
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

    const cards = Array.from(fixture.nativeElement.querySelectorAll('.product-card')) as HTMLElement[];
    const soldOut = cards.find(card => card.textContent?.includes('Agotado'))!;
    const inStock = cards.find(card => card.textContent?.includes('Disponible'))!;

    expect(soldOut.querySelector('.stock-badge.out-of-stock')?.textContent).toContain('Sin stock');
    expect(soldOut.querySelector('.price-value')?.textContent?.trim().length).toBeGreaterThan(0);
    expect(soldOut.querySelector('.status')?.textContent).toContain('Activo');
    expect(soldOut.querySelector('.status.inactive')).toBeNull();
    expect(inStock.querySelector('.stock-badge')).toBeNull();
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
});
