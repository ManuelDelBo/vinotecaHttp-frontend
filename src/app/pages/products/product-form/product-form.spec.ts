import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { BrandService } from '../../../services/brand.service';
import { CategoryService } from '../../../services/category.service';
import { ProductImageService } from '../../../services/product-image.service';
import { ProductService } from '../../../services/product.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { SupplierService } from '../../../services/supplier.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { ProductForm } from './product-form';

describe('ProductForm (alta atómica, INT-03)', () => {
  let fixture: ComponentFixture<ProductForm>;
  let component: ProductForm;
  let productService: { createProductWithVariants: ReturnType<typeof vi.fn> };
  let variantService: { createVariant: ReturnType<typeof vi.fn> };
  let imageService: Record<string, ReturnType<typeof vi.fn>>;
  let modal: { warning: ReturnType<typeof vi.fn> };
  let router: Router;
  let managesCosts: boolean;
  let isAdmin: boolean;

  beforeEach(async () => {
    productService = {
      createProductWithVariants: vi.fn().mockReturnValue(of({ id: 'p1', name: 'Malbec' }))
    };
    variantService = { createVariant: vi.fn() };
    imageService = {
      uploadImages: vi.fn().mockReturnValue(of([])),
      deleteImage: vi.fn().mockReturnValue(of(void 0)),
      setPrincipal: vi.fn().mockReturnValue(of({})),
      getImages: vi.fn().mockReturnValue(of([]))
    };
    modal = { warning: vi.fn().mockResolvedValue(true) };
    managesCosts = true;
    isAdmin = true;

    await TestBed.configureTestingModule({
      imports: [ProductForm],
      providers: [
        provideRouter([]),
        { provide: ProductService, useValue: productService },
        { provide: ProductVariantService, useValue: variantService },
        { provide: ProductImageService, useValue: imageService },
        { provide: CategoryService, useValue: { getCategories: () => of([]), getActiveCategories: () => of([]) } },
        { provide: BrandService, useValue: { getBrands: () => of([]), getActiveBrands: () => of([]) } },
        { provide: SupplierService, useValue: { getSuppliers: () => of([]), getActiveSuppliers: () => of([]) } },
        { provide: ModalService, useValue: modal },
        { provide: AuthService, useValue: { hasPermission: () => managesCosts, hasRole: () => isAdmin } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fixture = TestBed.createComponent(ProductForm);
    component = fixture.componentInstance;
    fixture.detectChanges();

    component.name = 'Malbec';
    component.supplierId = 's';
    component.categoryId = 'c';
    component.brandId = 'b';
    component.variants = [
      { attribute: '750 ml', price: 100, stock: 5, wholesalePrice: null, wholesaleMinQty: null, initialCost: 65, active: true },
      { attribute: '1500 ml', price: 180, stock: 0, wholesalePrice: 150, wholesaleMinQty: 6, initialCost: 117, active: true }
    ];
    component.existingImages = [{ id: 'i1', imagePath: 'x', url: 'x', principal: true }];
    component.existingPrincipalId = 'i1';
  });

  it('creates the product and every variant in one request', () => {
    component.saveProduct();

    expect(component.errorMessage).toBe('');
    expect(productService.createProductWithVariants).toHaveBeenCalledTimes(1);

    const [product, variants] = productService.createProductWithVariants.mock.calls[0];
    expect(product.name).toBe('Malbec');
    expect(variants.length).toBe(2);
    expect(variants[1]).toEqual({
      attribute: '1500 ml', price: 180, stock: 0, wholesalePrice: 150, wholesaleMinQty: 6, initialCost: 117
    });
    // Ya no se crean las variantes de a una desde el navegador.
    expect(variantService.createVariant).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/management/products');
  });

  it('requires the unit cost of each new variant', () => {
    component.variants[1].initialCost = null;

    component.saveProduct();

    expect(component.errorMessage).toContain('1500 ml');
    expect(component.errorMessage).toContain('costo unitario');
    expect(productService.createProductWithVariants).not.toHaveBeenCalled();
  });

  it('keeps the initial stock for staff whose session has no cost permission yet', async () => {
    managesCosts = false;
    component.variants = [
      { attribute: '750 ml', price: 100, stock: 7, wholesalePrice: null, wholesaleMinQty: null, active: true }
    ];
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();

    expect((fixture.nativeElement.querySelector('#stock-0') as HTMLInputElement).readOnly).toBe(false);
    expect((fixture.nativeElement.querySelector('#cost-0') as HTMLInputElement).disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('migración V11');

    component.saveProduct();

    const [, variants] = productService.createProductWithVariants.mock.calls[0];
    expect(variants[0].stock).toBe(7);
    expect(variants[0]).not.toHaveProperty('initialCost');
  });

  it('leaves the form ready to retry when the backend rejects the creation', () => {
    productService.createProductWithVariants.mockReturnValue(
      throwError(() => ({ status: 409, error: 'La variante "750 ml" ya existe.' }))
    );

    component.saveProduct();

    expect(component.errorMessage).toBe('La variante "750 ml" ya existe.');
    expect(component.saving).toBe(false);
    // Nada quedó creado: sigue en modo alta y no se subieron imágenes.
    expect(component.isEditMode).toBe(false);
    expect(component.productId).toBeNull();
    expect(imageService['uploadImages']).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('sends the user to edit the product when only the images fail', () => {
    component.pendingImages = [{ file: new File(['x'], 'a.png', { type: 'image/png' }), previewUrl: 'blob:x' } as any];
    component.pendingPrincipalIndex = 0;
    component.existingImages = [];
    component.existingPrincipalId = null;
    imageService['uploadImages'].mockReturnValue(throwError(() => ({ status: 500 })));

    component.saveProduct();

    expect(modal.warning).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/management/products', 'p1', 'edit']);
    expect(component.saving).toBe(false);
  });
});
