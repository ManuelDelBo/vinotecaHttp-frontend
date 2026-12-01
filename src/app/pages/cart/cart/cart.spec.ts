import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';

import { Cart as CartModel } from '../../../models/cart';
import { AuthService } from '../../../services/auth.service';
import { Order } from '../../../models/order';
import { CartService } from '../../../services/cart.service';
import { GuestCartTransfer } from '../../../services/guest-cart-transfer';
import { OrderService } from '../../../services/order.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { Cart } from './cart';

const cart: CartModel = {
  id: 'cart-1',
  userId: 'user-1',
  lastUpdated: '2026-01-10T12:00:00Z',
  totalAmount: 3000,
  cartItems: [
    {
      id: 'item-1',
      productVariantId: 'variant-1',
      productName: 'Malbec Reserva',
      variantAttribute: '750 ml',
      quantity: 2,
      unitPrice: 1500,
      available: true,
      availability: 'AVAILABLE',
      availableStock: 10
    }
  ],
  purchasable: true
};

// Carrito con un ítem comprable, uno deshabilitado y uno con menos stock
// que la cantidad cargada.
const cartWithUnavailableItems: CartModel = {
  ...cart,
  purchasable: false,
  cartItems: [
    cart.cartItems[0],
    {
      id: 'item-2',
      productVariantId: 'variant-2',
      productName: 'Cabernet Roble',
      variantAttribute: '750 ml',
      quantity: 1,
      unitPrice: 2000,
      available: false,
      availability: 'VARIANT_INACTIVE',
      availableStock: 0
    },
    {
      id: 'item-3',
      productVariantId: 'variant-3',
      productName: 'Syrah Joven',
      variantAttribute: '750 ml',
      quantity: 5,
      unitPrice: 1000,
      available: false,
      availability: 'INSUFFICIENT_STOCK',
      availableStock: 2
    }
  ]
};

const inputWith = (value: string) => ({ value }) as HTMLInputElement;

describe('Cart', () => {
  let fixture: ComponentFixture<Cart>;
  let component: Cart;
  let cartService: {
    cart$: Observable<CartModel | null>;
    getCartOrNull: ReturnType<typeof vi.fn>;
    updateItemQuantity: ReturnType<typeof vi.fn>;
    removeItem: ReturnType<typeof vi.fn>;
    clearCart: ReturnType<typeof vi.fn>;
    clearLocalState: ReturnType<typeof vi.fn>;
  };
  let modal: { confirm: ReturnType<typeof vi.fn> };
  let orderService: {
    getMyPendingOrders: ReturnType<typeof vi.fn>;
    cancelOrder: ReturnType<typeof vi.fn>;
  };
  let pendingOrders: Order[] = [];

  beforeEach(() => {
    pendingOrders = [];
  });

  let transfer: { pending: ReturnType<typeof vi.fn>; retry: ReturnType<typeof vi.fn> };

  const configure = async (currentCart: CartModel | null, loggedIn = true, transferPending = false) => {
    transfer = { pending: vi.fn().mockReturnValue(transferPending), retry: vi.fn().mockResolvedValue(undefined) };

    cartService = {
      cart$: of(currentCart),
      getCartOrNull: vi.fn().mockReturnValue(of(currentCart)),
      updateItemQuantity: vi.fn().mockReturnValue(of(cart)),
      removeItem: vi.fn().mockReturnValue(of({ ...cart, cartItems: [] })),
      clearCart: vi.fn().mockReturnValue(of(void 0)),
      clearLocalState: vi.fn()
    };

    modal = { confirm: vi.fn().mockResolvedValue(true) };

    orderService = {
      getMyPendingOrders: vi.fn().mockImplementation(() => of(pendingOrders)),
      cancelOrder: vi.fn().mockReturnValue(of(void 0))
    };

    await TestBed.configureTestingModule({
      imports: [Cart],
      providers: [
        provideRouter([]),
        { provide: CartService, useValue: cartService },
        { provide: OrderService, useValue: orderService },
        { provide: AuthService, useValue: { isLoggedIn: () => loggedIn } },
        { provide: GuestCartTransfer, useValue: transfer },
        { provide: ModalService, useValue: modal }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Cart);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('should render the cart items and totals', async () => {
    await configure(cart);

    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('Malbec Reserva');
    expect(element.querySelectorAll('.cart-item').length).toBe(1);
    expect(component.totalUnits).toBe(2);
  });

  it('should show the empty state when there are no products', async () => {
    await configure(null);

    expect(fixture.nativeElement.textContent).toContain('Tu carrito está vacío');
  });

  it('should ask for confirmation before removing an item', async () => {
    await configure(cart);

    await component.removeItem(cart.cartItems[0]);

    expect(modal.confirm).toHaveBeenCalled();
    expect(cartService.removeItem).toHaveBeenCalledWith('variant-1');
    expect(component.successMessage).toContain('Producto eliminado');
  });

  it('should not remove the item when the confirmation is cancelled', async () => {
    await configure(cart);
    modal.confirm.mockResolvedValue(false);

    await component.removeItem(cart.cartItems[0]);

    expect(cartService.removeItem).not.toHaveBeenCalled();
  });

  // ---------- Etapa 2: desglose de precios ----------

  describe('price breakdown', () => {
    /** 3 unidades de $10.000 con 2x1: paga $20.000. */
    const promoCart: CartModel = {
      ...cart,
      totalAmount: 20000,
      itemsOriginalTotal: 30000,
      promotionsDiscountTotal: 10000,
      cartItems: [{
        ...cart.cartItems[0],
        quantity: 3,
        unitPrice: 6666.67,
        originalUnitPrice: 10000,
        originalTotal: 30000,
        discountAmount: 10000,
        lineTotal: 20000,
        priceSource: 'PROMOTION',
        promotionName: 'Fin de semana',
        promotionDetail: '2x1'
      }]
    };

    it('shows the list price, the promotion with its discount and the final subtotal of the line', async () => {
      await configure(promoCart);
      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('.item-price')?.textContent).toContain('Precio de lista');
      expect(element.querySelector('.item-price')?.textContent).toContain('$ 10,000.00');
      expect(element.querySelector('[data-testid="promo-note"]')?.textContent).toContain('Promo «Fin de semana» (2x1)');
      expect(element.querySelector('.item-total strong')?.textContent).toContain('$ 20,000.00');
      // El unitario efectivo (6.666,67) es referencial: no se muestra ni se multiplica por la cantidad.
      expect(element.textContent).not.toContain('6,666.67');
      expect(component.lineTotal(promoCart.cartItems[0])).toBe(20000);
    });

    it('shows subtotal without discounts, discounts and total in the summary', async () => {
      await configure(promoCart);
      const element = fixture.nativeElement as HTMLElement;
      const summary = element.querySelector('.cart-summary')?.textContent ?? '';

      expect(summary).toContain('Subtotal sin descuentos');
      expect(summary).toContain('$ 30,000.00');
      expect(element.querySelector('[data-testid="cart-discounts"]')?.textContent).toContain('−$ 10,000.00');
      expect(element.querySelector('.summary-row.total')?.textContent).toContain('$ 20,000.00');
    });

    it('a wholesale line is labelled as wholesale price', async () => {
      await configure({
        ...promoCart,
        cartItems: [{ ...promoCart.cartItems[0], priceSource: 'WHOLESALE', promotionName: null, promotionDetail: null }]
      });

      expect(fixture.nativeElement.querySelector('[data-testid="promo-note"]')?.textContent).toContain('Precio mayorista');
    });

    it('without discounts it looks exactly as before', async () => {
      await configure(cart);
      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('[data-testid="promo-note"]')).toBeNull();
      expect(element.querySelector('[data-testid="cart-discounts"]')).toBeNull();
      expect(element.querySelector('.item-price')?.textContent).toContain('Precio unitario');
      expect(element.querySelector('.cart-summary')?.textContent).not.toContain('sin descuentos');
    });
  });

  // ---------- VHT-46: carrito de invitado ----------

  describe('as a guest', () => {
    it('shows the cart without a session, with the guest notice and the login / register links', async () => {
      await configure(cart, false);

      const element = fixture.nativeElement as HTMLElement;

      expect(cartService.getCartOrNull).toHaveBeenCalled();
      expect(element.querySelectorAll('.cart-item').length).toBe(1);
      expect(element.querySelector('.guest-notice')?.textContent).toContain('invitado');
      expect(element.querySelector('.guest-notice a[href^="/login"]')).not.toBeNull();
      expect(element.querySelector('.guest-notice a[href="/register"]')).not.toBeNull();
    });

    it('does not ask for pending orders (they belong to an account)', async () => {
      await configure(cart, false);

      expect(orderService.getMyPendingOrders).not.toHaveBeenCalled();
    });

    it('finishing the purchase leads to /checkout, which asks for a session', async () => {
      await configure(cart, false);

      const checkout = fixture.nativeElement.querySelector('.btn-checkout') as HTMLAnchorElement;

      expect(checkout.getAttribute('href')).toBe('/checkout');
      expect(checkout.textContent).toContain('Iniciar sesión para finalizar');
    });

    it('shows the empty state, not a login wall, when the guest has no products', async () => {
      await configure(null, false);

      expect(fixture.nativeElement.textContent).toContain('Tu carrito está vacío');
      expect(fixture.nativeElement.querySelector('.guest-notice')).toBeNull();
    });

    it('changes quantities and removes lines through the same cart service', async () => {
      await configure(cart, false);

      component.changeQuantity(cart.cartItems[0], 1);
      expect(cartService.updateItemQuantity).toHaveBeenCalledWith('variant-1', 3);

      await component.removeItem(cart.cartItems[0]);
      expect(cartService.removeItem).toHaveBeenCalledWith('variant-1');
    });
  });

  describe('products waiting to move to the account', () => {
    it('offers to transfer them now when a previous attempt was deferred or failed', async () => {
      await configure(cart, true, true);

      const banner = fixture.nativeElement.querySelector('.transfer-notice') as HTMLElement;

      expect(banner.textContent).toContain('todavía no pasaron a tu cuenta');

      (banner.querySelector('button') as HTMLButtonElement).click();

      expect(transfer.retry).toHaveBeenCalled();
    });

    it('shows nothing when there is nothing pending', async () => {
      await configure(cart, true, false);

      expect(fixture.nativeElement.querySelector('.transfer-notice')).toBeNull();
    });
  });

  // ---------- Etapa 4: órdenes pendientes de pago ----------

  describe('pending orders', () => {
    const pendingOrder = (id: string): Order => ({
      id,
      userId: 'user-1',
      addressId: null,
      total: 4500,
      createdAt: '2026-01-10T12:00:00',
      status: 'PENDING_PAYMENT',
      deliveryType: 'PICKUP',
      customerName: null,
      expiresAt: '2026-01-10T13:00:00',
      cancellationReason: null,
      cancelledAt: null,
      delivery: null,
      items: [{
        id: 'oi-1',
        orderId: id,
        productVariantId: 'variant-9',
        quantity: 3,
        unitPrice: 1500,
        subtotal: 4500,
        productName: 'Torrontés Dulce',
        variantAttribute: '750 ml'
      }]
    });

    it('shows the pending order with its products, total and deadline, even with an empty cart', async () => {
      pendingOrders = [pendingOrder('abcdef12-0000-0000-0000-000000000000')];
      await configure(null);

      const section = fixture.nativeElement.querySelector('.pending-orders') as HTMLElement;

      expect(section.textContent).toContain('Tenés una orden pendiente de pago');
      expect(section.textContent).toContain('#ABCDEF12');
      expect(section.textContent).toContain('Torrontés Dulce');
      expect(section.textContent).toContain('750 ml');
      expect(section.textContent).toContain('4,500.00');
      expect(section.textContent).toContain('Podés pagarla hasta');
      // El carrito vacío sigue mostrándose aparte.
      expect(fixture.nativeElement.textContent).toContain('Tu carrito está vacío');
    });

    it('offers to continue with the payment of that order', async () => {
      pendingOrders = [pendingOrder('abcdef12-0000-0000-0000-000000000000')];
      await configure(cart);

      const link = fixture.nativeElement.querySelector('.pending-actions a') as HTMLAnchorElement;

      expect(link.textContent).toContain('Continuar con el pago');
      expect(link.getAttribute('href')).toBe('/orders/abcdef12-0000-0000-0000-000000000000');
    });

    it('keeps the pending order separate from the items of the new cart', async () => {
      pendingOrders = [pendingOrder('abcdef12-0000-0000-0000-000000000000')];
      await configure(cart);

      const element = fixture.nativeElement as HTMLElement;

      // El carrito muestra solo sus propios ítems y su propio total.
      expect(element.querySelectorAll('.cart-item').length).toBe(1);
      expect(element.querySelector('.cart-items')?.textContent).not.toContain('Torrontés Dulce');
      expect(component.totalUnits).toBe(2);
    });

    it('cancels the order after confirming and reloads orders and cart', async () => {
      pendingOrders = [pendingOrder('abcdef12-0000-0000-0000-000000000000')];
      await configure(cart);
      cartService.getCartOrNull.mockClear();
      orderService.getMyPendingOrders.mockClear();

      await component.cancelPendingOrder(pendingOrders[0]);

      expect(modal.confirm).toHaveBeenCalled();
      expect(orderService.cancelOrder).toHaveBeenCalledWith('abcdef12-0000-0000-0000-000000000000');
      expect(orderService.getMyPendingOrders).toHaveBeenCalledTimes(1);
      // El stock liberado puede cambiar la disponibilidad del carrito.
      expect(cartService.getCartOrNull).toHaveBeenCalledTimes(1);
      expect(component.successMessage).toContain('Se canceló la orden #ABCDEF12');
    });

    it('does not cancel when the confirmation is dismissed', async () => {
      pendingOrders = [pendingOrder('abcdef12-0000-0000-0000-000000000000')];
      await configure(cart);
      modal.confirm.mockResolvedValue(false);

      await component.cancelPendingOrder(pendingOrders[0]);

      expect(orderService.cancelOrder).not.toHaveBeenCalled();
    });

    it('explains the limit when there are already two pending orders', async () => {
      pendingOrders = [
        pendingOrder('aaaaaaaa-0000-0000-0000-000000000000'),
        pendingOrder('bbbbbbbb-0000-0000-0000-000000000000')
      ];
      await configure(cart);

      const section = fixture.nativeElement.querySelector('.pending-orders') as HTMLElement;

      expect(section.textContent).toContain('Tenés 2 órdenes pendientes de pago');
      expect(section.querySelectorAll('.pending-order').length).toBe(2);
      expect(section.querySelector('.pending-limit')?.textContent).toContain('máximo de 2');
    });

    it('shows nothing when there are no pending orders', async () => {
      await configure(cart);

      expect(fixture.nativeElement.querySelector('.pending-orders')).toBeNull();
    });
  });

  // ---------- QTY-01: cantidades ----------

  describe('quantities', () => {
    it.each([
      ['-3', 'La cantidad mínima es 1.'],
      ['0', 'La cantidad mínima es 1.'],
      ['2.5', 'La cantidad debe ser un número entero.'],
      ['', 'Ingresá una cantidad.'],
      ['11', 'Solo hay 10 unidad(es) disponibles.']
    ])('rejects "%s" with a clear message and without changing the cart', async (value, message) => {
      await configure(cart);
      const input = inputWith(value);

      component.setQuantity(cart.cartItems[0], input);
      fixture.detectChanges();

      expect(cartService.updateItemQuantity).not.toHaveBeenCalled();
      expect(component.quantityErrors['variant-1']).toBe(message);
      expect(fixture.nativeElement.querySelector('.item-quantity .field-error')?.textContent)
        .toContain(message);
      // El campo vuelve a mostrar la cantidad real del carrito, no otra.
      expect(input.value).toBe('2');
    });

    it('sends a valid quantity exactly as it was entered', async () => {
      await configure(cart);

      component.setQuantity(cart.cartItems[0], inputWith('3'));

      expect(cartService.updateItemQuantity).toHaveBeenCalledWith('variant-1', 3);
      expect(component.quantityErrors['variant-1']).toBeUndefined();
    });

    it('does not go below 1 with the minus button', async () => {
      await configure({ ...cart, cartItems: [{ ...cart.cartItems[0], quantity: 1 }] });

      const minus = fixture.nativeElement.querySelector('.qty-control button') as HTMLButtonElement;
      expect(minus.disabled).toBe(true);

      component.changeQuantity(component.cart!.cartItems[0], -1);

      expect(cartService.updateItemQuantity).not.toHaveBeenCalled();
      expect(component.quantityErrors['variant-1']).toBe('La cantidad mínima es 1.');
    });

    it('uses 1 as the minimum of the quantity field', async () => {
      await configure(cart);

      const input = fixture.nativeElement.querySelector('.qty-control input') as HTMLInputElement;

      expect(input.getAttribute('min')).toBe('1');
    });
  });

  // ---------- CAR-01 / CAR-02: ítems no disponibles ----------

  describe('unavailable items', () => {
    it('marks them, leaves them out of the units and blocks the checkout', async () => {
      await configure(cartWithUnavailableItems);

      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelectorAll('.cart-item').length).toBe(3);
      expect(element.querySelectorAll('.cart-item.unavailable').length).toBe(2);
      expect(element.textContent).toContain('No disponible');
      expect(element.textContent).toContain('Quedan 2');
      expect(component.totalUnits).toBe(2);

      expect(element.querySelector('a.btn-checkout')).toBeNull();
      expect((element.querySelector('button.btn-checkout') as HTMLButtonElement).disabled).toBe(true);
      expect(element.textContent).toContain('quitá o ajustá los productos marcados');
    });

    it('allows the checkout when every item is available', async () => {
      await configure(cart);

      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('a.btn-checkout')).not.toBeNull();
      expect(element.querySelector('.cart-notice')).toBeNull();
    });

    it('does not allow changing the quantity of a disabled item, only removing it', async () => {
      await configure(cartWithUnavailableItems);

      const disabledRow = fixture.nativeElement.querySelectorAll('.cart-item')[1] as HTMLElement;
      const quantityInput = disabledRow.querySelector('.qty-control input') as HTMLInputElement;
      const removeButton = disabledRow.querySelector('.btn-remove') as HTMLButtonElement;

      expect(quantityInput.disabled).toBe(true);
      expect(removeButton.disabled).toBe(false);

      await component.removeItem(cartWithUnavailableItems.cartItems[1]);

      expect(cartService.removeItem).toHaveBeenCalledWith('variant-2');
    });

    it('lets the user lower the quantity of an item with insufficient stock', async () => {
      await configure(cartWithUnavailableItems);

      component.adjustToAvailable(cartWithUnavailableItems.cartItems[2]);

      expect(cartService.updateItemQuantity).toHaveBeenCalledWith('variant-3', 2);
    });

    it('removes in one step the items that can only be removed', async () => {
      await configure(cartWithUnavailableItems);

      await component.removeUnavailableItems();

      expect(modal.confirm).toHaveBeenCalled();
      // Solo el deshabilitado: el de stock insuficiente se puede ajustar.
      expect(cartService.removeItem).toHaveBeenCalledTimes(1);
      expect(cartService.removeItem).toHaveBeenCalledWith('variant-2');
      expect(component.successMessage).toContain('no disponibles');
    });
  });
});
