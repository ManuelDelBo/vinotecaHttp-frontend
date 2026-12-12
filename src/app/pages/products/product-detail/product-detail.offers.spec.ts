import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';

import { Cart, CartItem } from '../../../models/cart';
import { PublicPromotion } from '../../../models/offers';
import { Product } from '../../../models/product';
import { ProductVariant } from '../../../models/product-variant';
import { AuthService } from '../../../services/auth.service';
import { CartService } from '../../../services/cart.service';
import { CatalogService } from '../../../services/catalog.service';
import { OffersService } from '../../../services/offers.service';
import { ProductService } from '../../../services/product.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { ProductDetail } from './product-detail';

@Component({ template: '' })
class BlankPage {}

const product: Product = {
  id: 'prod-1', name: 'Angélica Zapata Chardonnay', description: null, active: true, supplierId: 's', supplierName: 'Bodega',
  categoryId: 'c', categoryName: 'Blancos', brandId: 'b', brandName: 'Marca', principalImagePath: null, images: [],
  minPrice: 21000, hasActiveVariants: true, availableStock: 10, available: true
};

const variant = (id: string, attribute: string, price: number, overrides: Partial<ProductVariant> = {}): ProductVariant => ({
  id, attribute, price, stock: 10, active: true, wholesalePrice: null, wholesaleMinQty: null, productId: 'prod-1',
  productName: 'Angélica Zapata Chardonnay', ...overrides
});

const promotion = (
  variantId: string,
  type: PublicPromotion['type'],
  detail: string,
  overrides: Partial<PublicPromotion> = {}
): PublicPromotion => ({
  id: `promo-${variantId}`, name: 'descuento vino sin ventas', type, detail, startAt: '2026-12-01T00:00:00',
  endAt: '2026-12-07T23:59:00', campaignSlug: null,
  variants: [{
    variantId, productId: 'prod-1', productName: 'Angélica Zapata Chardonnay', attribute: '750 ml', price: 21000,
    previewQuantity: 1, previewOriginalTotal: 21000, previewFinalTotal: 21000, previewDiscount: 0
  }],
  ...overrides
});

/** Cotización tal como la devuelve el backend: lista × cantidad − descuento = total. */
const backendQuote = (quantity: number, list: number, discount: number, extra: Partial<CartItem> = {}): Cart => ({
  id: 'guest', userId: '', lastUpdated: '', totalAmount: list * quantity - discount, purchasable: true,
  cartItems: [{
    id: 'variant-1', productVariantId: 'variant-1', productName: 'Angélica Zapata Chardonnay', variantAttribute: '750 ml',
    quantity, unitPrice: (list * quantity - discount) / quantity, originalUnitPrice: list, originalTotal: list * quantity,
    discountAmount: discount, lineTotal: list * quantity - discount, priceSource: discount > 0 ? 'PROMOTION' : 'RETAIL',
    promotionName: 'descuento vino sin ventas', promotionDetail: '2x1', available: true, availability: 'AVAILABLE',
    availableStock: 10, ...extra
  }]
});

const money = (n: number) => n.toLocaleString('es-AR');

describe('ProductDetail: promociones y cotización', () => {
  let component: ProductDetail;
  let element: HTMLElement;
  let harness: RouterTestingHarness;
  let previewGuest: ReturnType<typeof vi.fn>;
  let loadCatalogPromotions: ReturnType<typeof vi.fn>;

  const text = (selector: string) => (element.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const options = () => Array.from(element.querySelectorAll<HTMLButtonElement>('.variant-option'));

  const configure = async (config: {
    variants?: ProductVariant[];
    promotions?: PublicPromotion[];
    quote?: (quantity: number) => Cart;
    roles?: string[];
    url?: string;
    load?: () => Observable<void>;
  } = {}) => {
    const roles = config.roles ?? ['ROLE_CUSTOMER'];
    const variants = config.variants ?? [variant('variant-1', '750 ml', 21000)];

    previewGuest = vi.fn((lines: { quantity: number }[]) => of(config.quote ? config.quote(lines[0].quantity) : backendQuote(lines[0].quantity, 21000, 0)));
    loadCatalogPromotions = vi.fn(config.load ?? (() => of(undefined)));

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'products/:id', component: ProductDetail },
          { path: 'management/products/:id', component: ProductDetail },
          { path: 'login', component: BlankPage }
        ]),
        { provide: ProductService, useValue: { getProductById: () => of(product), getInactiveProductById: () => of(product) } },
        {
          provide: ProductVariantService,
          useValue: { getVariantsByProduct: () => of(variants), getInactiveVariantsByProduct: () => of([]) }
        },
        { provide: CatalogService, useValue: { getProductVariants: () => of(variants) } },
        { provide: CartService, useValue: { addItem: vi.fn().mockReturnValue(of({ cartItems: [] })), previewGuest } },
        { provide: OffersService, useValue: { catalogPromotions: signal(config.promotions ?? []), loadCatalogPromotions } },
        {
          provide: AuthService,
          useValue: {
            isLoggedIn: () => roles.length > 0,
            hasRole: (role: string) => roles.includes(role),
            hasPermission: (permission: string) => roles.includes('ROLE_CUSTOMER') && permission === 'CART_CREATE_OR_UPDATE'
          }
        }
      ]
    }).compileComponents();

    harness = await RouterTestingHarness.create(config.url ?? '/products/prod-1');
    component = harness.routeDebugElement!.componentInstance as ProductDetail;
    element = harness.routeNativeElement as HTMLElement;
    harness.detectChanges();
  };

  const select = (index = 0) => {
    options()[index].click();
    harness.detectChanges();
  };

  const setQuantity = (quantity: number | null) => {
    component.quantity = quantity;
    component.onQuantityChange();
    harness.detectChanges();
  };

  describe('product without a promotion', () => {
    beforeEach(() => configure());

    it('shows no badge nor validity', () => {
      expect(element.querySelector('[data-testid="variant-offer"]')).toBeNull();
    });

    it('shows the list price and the total of the backend, with no discount lines', () => {
      select();

      expect(text('.purchase-summary')).toContain(`Precio de lista$${money(21000)}`);
      expect(text('[data-testid="quote-total"]')).toBe(`$${money(21000)}`);
      expect(element.querySelector('[data-testid="quote-discount"]')).toBeNull();
      expect(element.querySelector('[data-testid="quote-original"]')).toBeNull();
    });
  });

  describe('2x1 with a list price of $21.000 (the quote comes from the backend)', () => {
    const quote = (quantity: number) => backendQuote(quantity, 21000, Math.floor(quantity / 2) * 21000);

    beforeEach(() => configure({ promotions: [promotion('variant-1', 'BUY_X_PAY_Y', '2x1')], quote }));

    it('shows the 2x1 badge and the validity next to the variant, with the list price unchanged', () => {
      expect(text('[data-testid="variant-offer-badge"]')).toBe('2x1');
      expect(text('.variant-offer-until')).toBe('Vigente hasta el 07/12/2026');
      expect(text('.variant-price')).toBe(`$${money(21000)}`);
      expect(text('.variant-option')).not.toContain('10,500');
    });

    const cases: [number, number, number][] = [
      // cantidad, descuento, total
      [1, 0, 21000],
      [2, 21000, 21000],
      [3, 21000, 42000],
      [4, 42000, 42000]
    ];

    for (const [quantity, discount, total] of cases) {
      it(`quantity ${quantity}: list price $21.000 per unit, ${discount ? 'Promoción 2x1' : 'no discount'}, total ${total}`, () => {
        select();
        setQuantity(quantity);

        expect(previewGuest).toHaveBeenLastCalledWith([{ productVariantId: 'variant-1', quantity }]);
        expect(text('.purchase-summary')).toContain(`Precio de lista$${money(21000)}`);
        expect(text('.purchase-summary')).not.toContain('10,500');
        expect(text('[data-testid="quote-total"]')).toBe(`$${money(total)}`);

        if (discount > 0) {
          expect(text('[data-testid="quote-discount"]')).toBe(`Promoción 2x1-$${money(discount)}`);
          expect(text('[data-testid="quote-original"]')).toContain(`$${money(21000 * quantity)}`);
        } else {
          expect(element.querySelector('[data-testid="quote-discount"]')).toBeNull();
        }
      });
    }

    it('updates the preview every time the quantity changes, one request per change', () => {
      select();
      previewGuest.mockClear();

      setQuantity(2);
      setQuantity(3);

      expect(previewGuest).toHaveBeenCalledTimes(2);
      expect(text('[data-testid="quote-total"]')).toBe(`$${money(42000)}`);
    });

    it('does not ask for a quote when the quantity is not valid, and shows no total', () => {
      select();
      previewGuest.mockClear();

      setQuantity(0);
      expect(previewGuest).not.toHaveBeenCalled();
      expect(element.querySelector('[data-testid="quote-total"]')).toBeNull();

      setQuantity(null);
      expect(previewGuest).not.toHaveBeenCalled();

      setQuantity(11);
      expect(previewGuest).not.toHaveBeenCalled();
    });
  });

  describe('prices on the variant cards', () => {
    it('strikes the list price and highlights the final one only when the backend reports a discount', async () => {
      await configure({
        variants: [variant('variant-1', '1 l', 8000)],
        quote: quantity => backendQuote(quantity, 8000, 5000 * quantity)
      });

      expect(text('[data-testid="variant-price-before"]')).toContain(`$${money(8000)}`);
      expect(text('[data-testid="variant-price-final"]')).toContain(`$${money(3000)}`);
      expect(previewGuest).toHaveBeenCalledWith([{ productVariantId: 'variant-1', quantity: 1 }]);
    });

    it('keeps the list price when there is no discount, and asks only for variants with stock', async () => {
      await configure({ variants: [variant('variant-1', '750 ml', 21000), variant('variant-2', '1 l', 30000, { stock: 0 })] });

      expect(element.querySelector('[data-testid="variant-price-before"]')).toBeNull();
      expect(text('.variant-price')).toBe(`$${money(21000)}`);
      expect(previewGuest).toHaveBeenCalledTimes(1);
      expect(previewGuest).toHaveBeenCalledWith([{ productVariantId: 'variant-1', quantity: 1 }]);
    });
  });

  describe('2x1 explanation', () => {
    const quote = (quantity: number) => backendQuote(quantity, 21000, Math.floor(quantity / 2) * 21000);
    const twoForOne = [promotion('variant-1', 'BUY_X_PAY_Y', '2x1')];

    it('keeps quantity 1, says the promotion is not used yet and what two units cost', async () => {
      await configure({ promotions: twoForOne, quote });
      expect(text('[data-testid="variant-bundle"]')).toBe('Llevás 2 y pagás 1');
      select();

      expect(component.quantity).toBe(1);
      expect(text('[data-testid="bundle-offer"]')).toContain('Todavía no estás aprovechando la promoción 2x1.');
      expect(text('[data-testid="bundle-preview"]')).toBe(`Llevando 2 pagás $${money(21000)} y ahorrás $${money(21000)}.`);
      expect(element.querySelector('[data-testid="bundle-applied"]')).toBeNull();
    });

    it('the button selects two units and shows what is paid and saved', async () => {
      await configure({ promotions: twoForOne, quote });
      select();
      element.querySelector<HTMLButtonElement>('[data-testid="bundle-select"]')!.click();
      harness.detectChanges();

      expect(component.quantity).toBe(2);
      expect(previewGuest).toHaveBeenLastCalledWith([{ productVariantId: 'variant-1', quantity: 2 }]);
      expect(text('[data-testid="bundle-applied"]')).toContain(`pagás $${money(21000)} y ahorrás $${money(21000)}`);
      expect(element.querySelector('[data-testid="bundle-select"]')).toBeNull();
    });

    it('does not offer it with a single unit in stock', async () => {
      await configure({ variants: [variant('variant-1', '750 ml', 21000, { stock: 1 })], promotions: twoForOne, quote });
      select();

      expect(element.querySelector('[data-testid="bundle-select"]')).toBeNull();
      expect(text('[data-testid="bundle-offer"]')).toContain('No hay stock suficiente');
    });

    it('promises no amounts when the backend applies another benefit', async () => {
      await configure({
        promotions: twoForOne,
        quote: quantity => backendQuote(quantity, 21000, 4000 * quantity, { priceSource: 'WHOLESALE', promotionDetail: undefined })
      });
      select();

      expect(element.querySelector('[data-testid="bundle-preview"]')).toBeNull();
      expect(element.querySelector('[data-testid="bundle-select"]')).toBeNull();
    });
  });

  describe('3x2, percentage, fixed amount and special price', () => {
    it('3x2: badge and promotion named after its benefit', async () => {
      await configure({
        promotions: [promotion('variant-1', 'BUY_X_PAY_Y', '3x2')],
        quote: quantity => backendQuote(quantity, 21000, 21000, { promotionDetail: '3x2' })
      });
      select();
      setQuantity(3);

      expect(text('[data-testid="variant-offer-badge"]')).toBe('3x2');
      expect(text('[data-testid="quote-discount"]')).toBe(`Promoción 3x2-$${money(21000)}`);
      expect(text('[data-testid="quote-total"]')).toBe(`$${money(42000)}`);
    });

    it('percentage discount', async () => {
      const percent = promotion('variant-1', 'PERCENT_OFF', '20 %');
      percent.variants[0] = { ...percent.variants[0], previewFinalTotal: 16800, previewDiscount: 4200 };
      await configure({
        promotions: [percent],
        quote: quantity => backendQuote(quantity, 21000, 4200 * quantity, { promotionDetail: '20 %' })
      });
      select();
      setQuantity(2);

      expect(text('[data-testid="variant-offer-badge"]')).toBe('20% OFF');
      expect(text('[data-testid="quote-discount"]')).toBe(`Descuento aplicado-$${money(8400)}`);
      expect(text('[data-testid="quote-total"]')).toBe(`$${money(33600)}`);
    });

    it('fixed amount per unit: list $8.000, discount $5.000, total $3.000; two units show the total discount', async () => {
      const fixed = promotion('variant-1', 'AMOUNT_OFF', '$ 5000 menos por unidad');
      fixed.variants[0] = { ...fixed.variants[0], price: 8000, previewOriginalTotal: 8000, previewFinalTotal: 3000, previewDiscount: 5000 };
      await configure({
        variants: [variant('variant-1', '750 ml', 8000)],
        promotions: [fixed],
        quote: quantity => backendQuote(quantity, 8000, 5000 * quantity, { promotionDetail: '$ 5000 menos por unidad' })
      });
      select();

      expect(text('[data-testid="variant-offer-badge"]')).toBe('$5.000 OFF');
      expect(text('.purchase-summary')).toContain(`Precio de lista$${money(8000)}`);
      expect(text('[data-testid="quote-discount"]')).toBe(`Descuento aplicado-$${money(5000)}`);
      expect(text('[data-testid="quote-total"]')).toBe(`$${money(3000)}`);

      setQuantity(2);

      expect(text('[data-testid="quote-discount"]')).toBe(`Descuento aplicado-$${money(10000)}`);
      expect(text('[data-testid="quote-total"]')).toBe(`$${money(6000)}`);
      expect(element.textContent).not.toContain('menos por unidad');
    });

    it('special price', async () => {
      await configure({
        promotions: [promotion('variant-1', 'FIXED_PRICE', 'Precio promocional')],
        quote: quantity => backendQuote(quantity, 21000, 6000 * quantity, { promotionDetail: 'Precio promocional' })
      });
      select();

      expect(text('[data-testid="variant-offer-badge"]')).toBe('Precio especial');
      expect(text('[data-testid="quote-total"]')).toBe(`$${money(15000)}`);
    });

    it('a wholesale price is named as such', async () => {
      await configure({
        quote: quantity => backendQuote(quantity, 21000, 3000, { priceSource: 'WHOLESALE', promotionDetail: null })
      });
      select();

      expect(text('[data-testid="quote-discount"]')).toBe(`Precio mayorista-$${money(3000)}`);
    });
  });

  describe('variants', () => {
    const variants = [
      variant('variant-1', '750 ml', 21000),
      variant('variant-2', '1 L', 30000),
      variant('variant-3', '375 ml', 12000)
    ];

    it('each variant shows its own benefit and the ones not reached have none', async () => {
      const liter = promotion('variant-2', 'PERCENT_OFF', '15 %');
      liter.variants[0] = { ...liter.variants[0], previewOriginalTotal: 30000, previewFinalTotal: 25500, previewDiscount: 4500 };

      await configure({ variants, promotions: [promotion('variant-1', 'BUY_X_PAY_Y', '2x1'), liter] });

      const badges = options().map(option => option.querySelector('[data-testid="variant-offer-badge"]')?.textContent ?? null);

      expect(badges).toEqual(['2x1', '15% OFF', null]);
    });

    it('selecting another variant asks for the quote of that variant', async () => {
      await configure({ variants, promotions: [promotion('variant-1', 'BUY_X_PAY_Y', '2x1')] });

      select(0);
      select(1);

      expect(previewGuest).toHaveBeenLastCalledWith([{ productVariantId: 'variant-2', quantity: 1 }]);
    });
  });

  describe('what is never shown', () => {
    it('internal promotion names and technical explanations', async () => {
      await configure({
        promotions: [promotion('variant-1', 'AMOUNT_OFF', '$ 5000 menos por unidad')],
        quote: quantity => backendQuote(quantity, 21000, 5000, { promotionDetail: '$ 5000 menos por unidad' })
      });
      select();

      expect(element.textContent).not.toContain('descuento vino sin ventas');
      expect(element.textContent).not.toContain('Promo «');
      expect(element.textContent).not.toContain('menos por unidad');
    });
  });

  describe('errors and loading', () => {
    it('shows no total when the quote fails and says it is confirmed in the cart', async () => {
      await configure();
      previewGuest.mockReturnValue(throwError(() => ({ status: 500 })));
      select();

      expect(element.querySelector('[data-testid="quote-total"]')).toBeNull();
      expect(text('[data-testid="quote-error"]')).toContain('Se confirma en el carrito');
    });

    it('works with no badges when the promotions cannot be loaded', async () => {
      await configure({ load: () => throwError(() => new Error('falla')) });
      select();

      expect(element.querySelector('[data-testid="variant-offer"]')).toBeNull();
      expect(text('[data-testid="quote-total"]')).toBe(`$${money(21000)}`);
    });

    it('does not block the variants while the promotions load', async () => {
      await configure({ load: () => new Observable<void>(() => undefined) });

      expect(options()).toHaveLength(1);
    });

    it('the add to cart button keeps working with the selected quantity', async () => {
      await configure({ promotions: [promotion('variant-1', 'BUY_X_PAY_Y', '2x1')] });
      select();
      setQuantity(2);

      expect(element.querySelector<HTMLButtonElement>('.btn-add-cart')!.disabled).toBe(false);
    });
  });

  describe('staff', () => {
    it('sees the internal prices: no offers and no quote', async () => {
      await configure({
        roles: ['ROLE_ADMIN'], url: '/management/products/prod-1', promotions: [promotion('variant-1', 'BUY_X_PAY_Y', '2x1')]
      });

      expect(loadCatalogPromotions).not.toHaveBeenCalled();
      expect(previewGuest).not.toHaveBeenCalled();
      expect(element.querySelector('[data-testid="variant-offer"]')).toBeNull();
    });
  });
});
