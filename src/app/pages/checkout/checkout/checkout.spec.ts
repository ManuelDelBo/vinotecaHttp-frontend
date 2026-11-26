import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Address } from '../../../models/address';
import { Cart as CartModel } from '../../../models/cart';
import { AddressService } from '../../../services/address.service';
import { CartService } from '../../../services/cart.service';
import { GuestCartTransfer } from '../../../services/guest-cart-transfer';
import { OrderService } from '../../../services/order.service';
import { UserService } from '../../../services/user.service';
import { Checkout } from './checkout';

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

const address: Address = {
  externalId: 'addr-1',
  userExternalId: 'user-1',
  street: 'Av. Siempre Viva',
  streetNumber: '742',
  city: 'Buenos Aires',
  zipCode: '1000',
  floor: null,
  apartmentNumber: null
};

describe('Checkout', () => {
  let fixture: ComponentFixture<Checkout>;
  let component: Checkout;
  let cartService: {
    getCartOrNull: ReturnType<typeof vi.fn>;
    clearLocalState: ReturnType<typeof vi.fn>;
  };
  let orderService: { checkout: ReturnType<typeof vi.fn> };
  let router: Router;

  const configure = async (currentCart: CartModel | null, addresses: Address[] = [], transferGate?: Promise<void>) => {
    cartService = {
      getCartOrNull: vi.fn().mockReturnValue(of(currentCart)),
      clearLocalState: vi.fn()
    };

    orderService = {
      checkout: vi.fn().mockReturnValue(of({
        order: { id: 'order-1' },
        replayed: false
      }))
    };

    await TestBed.configureTestingModule({
      imports: [Checkout],
      providers: [
        provideRouter([]),
        { provide: CartService, useValue: cartService },
        { provide: GuestCartTransfer, useValue: { whenIdle: () => transferGate ?? Promise.resolve() } },
        { provide: OrderService, useValue: orderService },
        {
          provide: UserService,
          useValue: { getMe: () => of({ id: 'user-1' }) }
        },
        {
          provide: AddressService,
          useValue: { getAddressesByUser: () => of(addresses) }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(Checkout);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('waits for the guest-cart transfer to finish before reading the cart (VHT-46)', async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => release = resolve);

    await configure(cart, [address], gate);
    expect(cartService.getCartOrNull).not.toHaveBeenCalled();

    release();
    await gate;
    await Promise.resolve();

    expect(cartService.getCartOrNull).toHaveBeenCalledTimes(1);
  });

  it('should render the cart summary', async () => {
    await configure(cart, [address]);

    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('Malbec Reserva');
    expect(component.totalUnits).toBe(2);
    expect(component.addresses.length).toBe(1);
  });

  it('should block the checkout when the cart is empty', async () => {
    await configure(null);

    component.confirm();

    expect(component.errorMessage).toContain('No hay productos');
    expect(orderService.checkout).not.toHaveBeenCalled();
  });

  it('should require an address for delivery orders', async () => {
    await configure(cart, []);

    component.confirm();

    expect(component.showAddressError).toBe(true);
    expect(component.errorMessage).toContain('Seleccioná una dirección');
    expect(orderService.checkout).not.toHaveBeenCalled();
  });

  it('should confirm the checkout with an idempotency key', async () => {
    await configure(cart, [address]);
    component.form.patchValue({ deliveryType: 'DELIVERY', addressId: 'addr-1' });

    component.confirm();

    expect(orderService.checkout).toHaveBeenCalledWith(
      { deliveryType: 'DELIVERY', addressId: 'addr-1' },
      expect.any(String)
    );
    expect(cartService.clearLocalState).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(
      ['/orders', 'order-1'],
      expect.objectContaining({ queryParams: { created: '1' } })
    );
  });

  // ---------- CAR-01: el checkout no avanza con ítems no disponibles ----------

  it('should not confirm the order while an item is unavailable', async () => {
    const blockedCart: CartModel = {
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
        }
      ]
    };

    await configure(blockedCart, [address]);
    component.form.patchValue({ deliveryType: 'PICKUP', addressId: '' });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(component.canConfirm).toBe(false);
    expect(element.querySelector('.unavailable-notice')?.textContent).toContain('Cabernet Roble');
    expect((element.querySelector('.btn-confirm') as HTMLButtonElement).disabled).toBe(true);
    expect(component.totalUnits).toBe(2);

    component.confirm();

    expect(orderService.checkout).not.toHaveBeenCalled();
    expect(component.errorMessage).toContain('ya no se pueden comprar');
  });

  it('should show the backend reason and reload the cart when the order is rejected', async () => {
    await configure(cart, []);
    component.form.patchValue({ deliveryType: 'PICKUP', addressId: '' });
    orderService.checkout.mockReturnValue(throwError(() => ({
      status: 409,
      error: 'No se puede finalizar la compra. "Malbec Reserva - 750 ml" no tiene stock disponible.'
    })));
    cartService.getCartOrNull.mockClear();

    component.confirm();

    expect(component.errorMessage).toContain('"Malbec Reserva - 750 ml" no tiene stock disponible');
    expect(component.submitting).toBe(false);
    // Vuelve a leer el carrito para marcar el producto afectado.
    expect(cartService.getCartOrNull).toHaveBeenCalledTimes(1);
  });

  it('should explain the pending orders limit and point to them, keeping the cart', async () => {
    await configure(cart, []);
    component.form.patchValue({ deliveryType: 'PICKUP', addressId: '' });
    orderService.checkout.mockReturnValue(throwError(() => ({
      status: 409,
      error: 'Ya tenés 2 órdenes pendientes de pago, que es el máximo permitido. Pagá o cancelá alguna antes de generar una nueva.'
    })));

    component.confirm();
    fixture.detectChanges();

    expect(component.pendingLimitReached).toBe(true);
    expect(component.errorMessage).toContain('2 órdenes pendientes de pago');
    expect(cartService.clearLocalState).not.toHaveBeenCalled();

    const link = fixture.nativeElement.querySelector('.pending-link') as HTMLAnchorElement;
    expect(link.textContent).toContain('Ver mis órdenes pendientes');
    expect(link.getAttribute('href')).toBe('/cart');
  });

  it('should send a pickup order without an address', async () => {
    await configure(cart, []);
    component.form.patchValue({ deliveryType: 'PICKUP', addressId: '' });

    component.confirm();

    expect(orderService.checkout).toHaveBeenCalledWith(
      { deliveryType: 'PICKUP', addressId: null },
      expect.any(String)
    );
  });
});
