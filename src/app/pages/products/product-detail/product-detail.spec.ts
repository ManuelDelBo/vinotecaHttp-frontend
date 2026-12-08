import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';

import { Product } from '../../../models/product';
import { ProductVariant } from '../../../models/product-variant';
import { AuthService } from '../../../services/auth.service';
import { CartService } from '../../../services/cart.service';
import { CostService } from '../../../services/cost.service';
import { OffersService } from '../../../services/offers.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { CatalogService } from '../../../services/catalog.service';
import { ProductService } from '../../../services/product.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { ProductDetail } from './product-detail';

@Component({ template: '' })
class BlankPage {}

const product: Product = {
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
  available: true
};

const variant: ProductVariant = {
  id: 'variant-1',
  attribute: '750 ml',
  price: 1500,
  stock: 5,
  active: true,
  wholesalePrice: null,
  wholesaleMinQty: null,
  productId: 'prod-1',
  productName: 'Malbec Reserva'
};

describe('ProductDetail', () => {
  let component: ProductDetail;
  let element: HTMLElement;
  let harness: RouterTestingHarness;

  let cartService: {
    addItem: ReturnType<typeof vi.fn>;
    getCartOrNull: ReturnType<typeof vi.fn>;
    createOrUpdateCart: ReturnType<typeof vi.fn>;
    previewGuest: ReturnType<typeof vi.fn>;
  };
  let costService: { getVariantCost: ReturnType<typeof vi.fn> };
  let catalogService: { getProductVariants: ReturnType<typeof vi.fn> };
  let variantService: {
    getVariantsByProduct: ReturnType<typeof vi.fn>;
    getInactiveVariantsByProduct: ReturnType<typeof vi.fn>;
  };

  const configure = async (roles: string[], permissions: string[], url = '/products/prod-1') => {
    costService = {
      getVariantCost: vi.fn().mockReturnValue(of({ variantId: 'variant-1', averageCost: 975.5, initialCost: 900, initialCostSource: 'DECLARED' }))
    };
    cartService = {
      addItem: vi.fn().mockReturnValue(of({ cartItems: [] })),
      getCartOrNull: vi.fn(),
      createOrUpdateCart: vi.fn(),
      previewGuest: vi.fn().mockReturnValue(of({ cartItems: [] }))
    };
    catalogService = { getProductVariants: vi.fn().mockReturnValue(of([variant])) };
    variantService = {
      getVariantsByProduct: vi.fn().mockReturnValue(of([variant])),
      getInactiveVariantsByProduct: vi.fn().mockReturnValue(of([]))
    };

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'products/:id', component: ProductDetail },
          { path: 'management/products/:id', component: ProductDetail },
          { path: 'login', component: BlankPage }
        ]),
        {
          provide: ProductService,
          useValue: { getProductById: () => of(product), getInactiveProductById: () => of(product) }
        },
        { provide: ProductVariantService, useValue: variantService },
        { provide: CatalogService, useValue: catalogService },
        { provide: CartService, useValue: cartService },
        { provide: CostService, useValue: costService },
        { provide: OffersService, useValue: { catalogPromotions: signal([]), loadCatalogPromotions: () => of(undefined) } },
        {
          provide: AuthService,
          useValue: {
            isLoggedIn: () => roles.length > 0,
            hasRole: (role: string) => roles.includes(role),
            hasPermission: (permission: string) => permissions.includes(permission)
          }
        }
      ]
    }).compileComponents();

    harness = await RouterTestingHarness.create(url);
    component = harness.routeDebugElement!.componentInstance as ProductDetail;
    element = harness.routeNativeElement as HTMLElement;
    harness.detectChanges();
  };

  const asCustomer = () => configure(['ROLE_CUSTOMER'], ['CART_CREATE_OR_UPDATE']);
  const asVisitor = () => configure([], []);
  const asStaff = () => configure(['ROLE_ADMIN'], ['PRODUCT_VARIANT_UPDATE'], '/management/products/prod-1');

  describe('visitor (CAT-02)', () => {
    beforeEach(asVisitor);

    it('loads the variants from the public catalog', () => {
      expect(catalogService.getProductVariants).toHaveBeenCalledWith('prod-1');
      expect(variantService.getVariantsByProduct).not.toHaveBeenCalled();
      expect(component.activeVariants).toEqual([variant]);
    });

    it('shows variants and prices, and lets a guest build a cart without logging in (VHT-46)', () => {
      expect(element.querySelectorAll('.variant-option').length).toBe(1);
      expect(element.querySelector('.variant-price')?.textContent).toContain('$1.500');

      component.selectVariant(variant);
      harness.detectChanges();

      expect(element.querySelector('.purchase-panel')).not.toBeNull();
      expect(element.querySelector('.btn-add-cart')).not.toBeNull();
    });

    it('adds to the guest cart and shows the same notice with the "Ir al carrito" button', () => {
      component.selectVariant(variant);
      harness.detectChanges();

      component.addToCart();

      expect(cartService.addItem).toHaveBeenCalledWith(variant.id, 1);
    });

    it('explains that logging in is only needed to finish the purchase, and comes back to this product', () => {
      const note = element.querySelector('.guest-note') as HTMLElement;
      expect(note.textContent).toContain('sin iniciar sesión');
      expect(note.textContent).toContain('finalizar la compra');

      const link = note.querySelector('a') as HTMLAnchorElement;

      expect(link.getAttribute('href')).toBe('/login?returnUrl=%2Fproducts%2Fprod-1');
    });
  });

  describe('customer (QTY-01, CAR-02)', () => {
    beforeEach(async () => {
      await asCustomer();
      component.selectVariant(variant);
      harness.detectChanges();
    });

    it('loads the variants from the public catalog', () => {
      expect(catalogService.getProductVariants).toHaveBeenCalledWith('prod-1');
    });

    it.each([-3, 0])('does not turn the invalid quantity %s into 1', quantity => {
      component.quantity = quantity;
      component.onQuantityChange();
      harness.detectChanges();

      // El valor queda como lo ingresó el usuario y se explica el problema.
      expect(component.quantity).toBe(quantity);
      expect(component.quantityError).toBe('La cantidad mínima es 1.');
      expect(element.querySelector('.purchase-actions .field-error')?.textContent)
        .toContain('La cantidad mínima es 1.');
      expect(component.canAddToCart).toBe(false);
      expect((element.querySelector('.btn-add-cart') as HTMLButtonElement).disabled).toBe(true);
    });

    it('does not call the backend when the quantity is invalid', () => {
      for (const quantity of [-3, 0, 2.5, null]) {
        component.quantity = quantity;
        component.addToCart();

        expect(component.cartError.length).toBeGreaterThan(0);
      }

      expect(cartService.addItem).not.toHaveBeenCalled();
    });

    it('rejects decimals and quantities above the stock with a clear message', () => {
      component.quantity = 2.5;
      expect(component.quantityError).toBe('La cantidad debe ser un número entero.');

      component.quantity = 6;
      expect(component.quantityError).toBe('Solo hay 5 unidad(es) disponibles.');

      component.quantity = null;
      expect(component.quantityError).toBe('Ingresá una cantidad.');
    });

    it('adds only the selected variant with the exact quantity', () => {
      component.quantity = 2;
      component.addToCart();

      expect(cartService.addItem).toHaveBeenCalledTimes(1);
      expect(cartService.addItem).toHaveBeenCalledWith('variant-1', 2);
      // Ya no lee ni reenvía el carrito completo: otro ítem no disponible no
      // puede bloquear este agregado.
      expect(cartService.getCartOrNull).not.toHaveBeenCalled();
      expect(cartService.createOrUpdateCart).not.toHaveBeenCalled();
      // Ya no hay mensaje verde en la pagina: se avisa con un toast que NO redirige.
      expect(element.querySelector('.cart-success')).toBeNull();
      const toast = TestBed.inject(ToastService).toasts();
      expect(toast.length).toBe(1);
      expect(toast[0].message).toContain('Malbec Reserva');
      expect(toast[0].message).toContain('750 ml');
      expect(toast[0].detail).toBe('2 unidades');
      expect(toast[0].action).toEqual({ label: 'Ir al carrito', routerLink: '/cart' });
      expect(TestBed.inject(Router).url).toBe('/products/prod-1');
    });

    it('does not stack toasts when adding several times: the latest replaces the previous one', () => {
      component.quantity = 1;
      component.addToCart();
      component.addToCart();

      expect(TestBed.inject(ToastService).toasts().length).toBe(1);
      expect(TestBed.inject(ToastService).toasts()[0].detail).toBe('1 unidad');
    });

    it('does not show the toast when the item cannot be added', () => {
      cartService.addItem.mockReturnValue(throwError(() => ({ status: 409, error: 'sin stock' })));
      component.quantity = 1;
      component.addToCart();

      expect(TestBed.inject(ToastService).toasts()).toEqual([]);
      expect(component.cartError).toBe('sin stock');
    });

    it('shows the backend message when the item cannot be added', () => {
      cartService.addItem.mockReturnValue(throwError(() => ({
        status: 409,
        error: 'No hay stock suficiente de "Malbec Reserva - 750 ml": la cantidad solicitada es 6 y quedan 5.'
      })));

      component.quantity = 2;
      component.addToCart();

      expect(component.cartError).toContain('la cantidad solicitada es 6 y quedan 5');
      expect(component.addingToCart).toBe(false);
    });
  });

  describe('staff', () => {
    beforeEach(asStaff);

    it('keeps using the management endpoints, which include inactive variants', () => {
      expect(variantService.getVariantsByProduct).toHaveBeenCalledWith('prod-1');
      expect(variantService.getInactiveVariantsByProduct).toHaveBeenCalledWith('prod-1');
      expect(catalogService.getProductVariants).not.toHaveBeenCalled();
    });
  });
  describe.each(['ROLE_ADMIN', 'ROLE_EMPLOYEE'])('store view for %s', role => {
    beforeEach(async () => {
      await configure([role], ['CART_CREATE_OR_UPDATE', 'COST_READ', 'PRODUCT_UPDATE']);
      component.selectVariant(variant);
      harness.detectChanges();
    });

    it('shows the same commercial page as a customer, without internal data', () => {
      expect(catalogService.getProductVariants).toHaveBeenCalledWith('prod-1');
      expect(variantService.getInactiveVariantsByProduct).not.toHaveBeenCalled();
      expect(element.querySelector('.buy-section')).not.toBeNull();
      expect(element.querySelector('.management-section')).toBeNull();
      expect(element.querySelector('.header-actions')).toBeNull();
      expect(element.querySelector('app-variant-costs')).toBeNull();
      expect(costService.getVariantCost).not.toHaveBeenCalled();
    });

    it('replaces the cart button with a notice and blocks the action', () => {
      expect(element.querySelector('[data-testid="staff-cart-note"]')?.textContent).toContain('Vista de gestión');
      expect(element.querySelector('.btn-add-cart')).toBeNull();

      component.addToCart();

      expect(cartService.addItem).not.toHaveBeenCalled();
    });
  });

  describe('costs in management', () => {
    const open = (roles: string[], permissions: string[]) => configure(roles, permissions, '/management/products/prod-1');
    const panel = () => element.querySelector('app-variant-costs')?.textContent?.replace(/\s+/g, ' ');

    it.each(['ROLE_ADMIN', 'ROLE_EMPLOYEE'])('shows average and initial cost to %s', async role => {
      await open([role], ['COST_READ']);

      expect(panel()).toContain('Costo promedio actual$975,50');
      expect(panel()).toContain('$900Informado');
    });

    it('explains what is missing while the session has no permission yet', async () => {
      await open(['ROLE_EMPLOYEE'], []);

      expect(panel()).toContain('V11');
      expect(costService.getVariantCost).not.toHaveBeenCalled();
    });

    it('does not exist in the public product page', async () => {
      await configure(['ROLE_ADMIN'], ['COST_READ']);

      expect(panel()).toBeUndefined();
      expect(costService.getVariantCost).not.toHaveBeenCalled();
    });
  });
});
