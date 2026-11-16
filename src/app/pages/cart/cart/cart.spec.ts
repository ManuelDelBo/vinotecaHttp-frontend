import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';

import { Cart as CartModel } from '../../../models/cart';
import { AuthService } from '../../../services/auth.service';
import { CartService } from '../../../services/cart.service';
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

  const configure = async (currentCart: CartModel | null) => {
    cartService = {
      cart$: of(currentCart),
      getCartOrNull: vi.fn().mockReturnValue(of(currentCart)),
      updateItemQuantity: vi.fn().mockReturnValue(of(cart)),
      removeItem: vi.fn().mockReturnValue(of({ ...cart, cartItems: [] })),
      clearCart: vi.fn().mockReturnValue(of(void 0)),
      clearLocalState: vi.fn()
    };

    modal = { confirm: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [Cart],
      providers: [
        provideRouter([]),
        { provide: CartService, useValue: cartService },
        { provide: AuthService, useValue: { isLoggedIn: () => true } },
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
