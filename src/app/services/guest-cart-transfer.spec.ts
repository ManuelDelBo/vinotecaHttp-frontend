import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { Cart, CartMergeResult, GuestCartLine } from '../models/cart';
import { ToastService } from '../shared/toast/toast.service';
import { CartService } from './cart.service';
import { GUEST_CART_KEY, GuestCartStore } from './guest-cart.store';
import { GuestCartTransfer, TRANSFER_LOCK_KEY, TRANSFER_STATE_KEY } from './guest-cart-transfer';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function cartOf(...items: { id: string; quantity: number }[]): Cart {
  return {
    id: 'c', userId: 'u', lastUpdated: '', totalAmount: 0, purchasable: true,
    cartItems: items.map(item => ({
      id: item.id, productVariantId: item.id, productName: `Vino ${item.id}`, variantAttribute: '750 ml',
      quantity: item.quantity, unitPrice: 100, available: true, availability: 'AVAILABLE', availableStock: 99
    } as Cart['cartItems'][number]))
  };
}

function resultOf(overrides: Partial<CartMergeResult> = {}): CartMergeResult {
  return { cart: cartOf({ id: 'a', quantity: 2 }), transferredLines: 1, skippedLines: 0, skipped: [], replayed: false, ...overrides };
}

describe('GuestCartTransfer', () => {
  let cart: {
    mode: ReturnType<typeof signal<string>>;
    fetchAccountCart: ReturnType<typeof vi.fn>;
    previewGuest: ReturnType<typeof vi.fn>;
    mergeGuestCart: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
  };
  let store: GuestCartStore;
  let toast: ToastService;
  let transfer: GuestCartTransfer;

  const guestLines: GuestCartLine[] = [{ productVariantId: 'a', quantity: 2 }, { productVariantId: 'b', quantity: 1 }];

  beforeEach(() => {
    localStorage.clear();

    cart = {
      mode: signal('account'),
      fetchAccountCart: vi.fn(() => of(null)),
      previewGuest: vi.fn(() => of(cartOf({ id: 'a', quantity: 2 }, { id: 'b', quantity: 1 }))),
      mergeGuestCart: vi.fn(() => of(resultOf())),
      refresh: vi.fn()
    };

    TestBed.configureTestingModule({ providers: [{ provide: CartService, useValue: cart }] });

    store = TestBed.inject(GuestCartStore);
    toast = TestBed.inject(ToastService);
    transfer = TestBed.inject(GuestCartTransfer);
    store.replaceAll(guestLines);
  });

  afterEach(() => localStorage.clear());

  const choose = async (choice: 'COMBINE' | 'REPLACE' | 'KEEP' | 'LATER') => {
    await vi.waitFor(() => expect(transfer.dialog()?.kind).toBe('choice'));
    (transfer.dialog() as any).resolve(choice);
  };

  it('only reads the account cart when there is no guest cart', async () => {
    store.clear();

    await transfer.onCustomerSession();

    expect(cart.refresh).toHaveBeenCalledTimes(1);
    expect(cart.mergeGuestCart).not.toHaveBeenCalled();
  });

  it('transfers straight away when the account cart is empty, then clears the guest cart and notifies', async () => {
    await transfer.onCustomerSession();

    expect(transfer.dialog()).toBeNull();
    expect(cart.mergeGuestCart).toHaveBeenCalledTimes(1);

    const [transferId, strategy, policy, items] = cart.mergeGuestCart.mock.calls[0];
    expect(transferId).toMatch(UUID);
    expect(strategy).toBe('COMBINE');
    expect(policy).toBe('FAIL');
    expect(items).toEqual(guestLines);

    expect(store.lines()).toEqual([]);
    expect(localStorage.getItem(GUEST_CART_KEY)).toBeNull();
    expect(localStorage.getItem(TRANSFER_STATE_KEY)).toBeNull();
    expect(toast.toasts()[0].message).toContain('Pasamos 1 producto');
    expect(toast.toasts()[0].action?.routerLink).toBe('/cart');
  });

  it('keeps the guest cart until the backend confirms the transfer', async () => {
    const response = new Subject<CartMergeResult>();
    cart.mergeGuestCart.mockReturnValue(response);

    const done = transfer.onCustomerSession();
    await vi.waitFor(() => expect(cart.mergeGuestCart).toHaveBeenCalled());

    expect(store.lines()).toEqual(guestLines);
    expect(transfer.running()).toBe(true);

    response.next(resultOf());
    response.complete();
    await done;

    expect(store.lines()).toEqual([]);
    expect(transfer.running()).toBe(false);
  });

  describe('when the account already has a cart', () => {
    beforeEach(() => cart.fetchAccountCart.mockReturnValue(of(cartOf({ id: 'z', quantity: 4 }))));

    it('asks what to do and transfers nothing until the person decides', async () => {
      const done = transfer.onCustomerSession();

      await vi.waitFor(() => expect(transfer.dialog()?.kind).toBe('choice'));
      expect(cart.mergeGuestCart).not.toHaveBeenCalled();
      expect(store.lines()).toEqual(guestLines);

      (transfer.dialog() as any).resolve('LATER');
      await done;
    });

    it('Combinar: sends COMBINE', async () => {
      const done = transfer.onCustomerSession();
      await choose('COMBINE');
      await done;

      expect(cart.mergeGuestCart.mock.calls[0][1]).toBe('COMBINE');
      expect(store.lines()).toEqual([]);
    });

    it('Reemplazar: sends REPLACE', async () => {
      const done = transfer.onCustomerSession();
      await choose('REPLACE');
      await done;

      expect(cart.mergeGuestCart.mock.calls[0][1]).toBe('REPLACE');
      expect(store.lines()).toEqual([]);
    });

    it('Conservar el carrito de mi cuenta: discards the guest cart without calling the backend', async () => {
      const done = transfer.onCustomerSession();
      await choose('KEEP');
      await done;

      expect(cart.mergeGuestCart).not.toHaveBeenCalled();
      expect(store.lines()).toEqual([]);
      expect(toast.toasts()[0].message).toContain('Conservaste el carrito de tu cuenta');
    });

    it('Decidir más tarde: keeps the guest cart and does not ask again until reload', async () => {
      const first = transfer.onCustomerSession();
      await choose('LATER');
      await first;

      expect(store.lines()).toEqual(guestLines);
      expect(transfer.pending()).toBe(true);

      await transfer.onCustomerSession();   // por ejemplo, al volver a la pestaña
      expect(transfer.dialog()).toBeNull();
      expect(cart.mergeGuestCart).not.toHaveBeenCalled();

      // Desde la página del carrito se puede retomar.
      const retry = transfer.retry();
      await choose('COMBINE');
      await retry;
      expect(cart.mergeGuestCart).toHaveBeenCalledTimes(1);
    });
  });

  describe('products that cannot be transferred', () => {
    const problems = [{
      productVariantId: 'b', name: 'Vino b - 750 ml', reason: 'OUT_OF_STOCK',
      requestedQuantity: 1, availableStock: 0, message: 'No tiene stock disponible.'
    }];
    const rejection = { status: 409, error: { code: 'CART_TRANSFER_UNAVAILABLE_ITEMS', message: 'x', problems } };

    it('is atomic: shows the reasons and leaves the guest cart untouched', async () => {
      cart.mergeGuestCart.mockReturnValueOnce(throwError(() => rejection));

      const done = transfer.onCustomerSession();
      await vi.waitFor(() => expect(transfer.dialog()?.kind).toBe('problems'));

      expect((transfer.dialog() as any).problems).toEqual(problems);
      expect(store.lines()).toEqual(guestLines);

      (transfer.dialog() as any).resolve({ kind: 'later' });
      await done;

      expect(store.lines()).toEqual(guestLines);
    });

    it('lets the person adjust the cart and retries with a NEW transferId (the content changed)', async () => {
      cart.mergeGuestCart.mockReturnValueOnce(throwError(() => rejection));

      const done = transfer.onCustomerSession();
      await vi.waitFor(() => expect(transfer.dialog()?.kind).toBe('problems'));
      (transfer.dialog() as any).resolve({ kind: 'retry', lines: [guestLines[0]] });
      await done;

      expect(cart.mergeGuestCart).toHaveBeenCalledTimes(2);
      const [first, second] = cart.mergeGuestCart.mock.calls;
      expect(second[0]).not.toBe(first[0]);
      expect(second[3]).toEqual([guestLines[0]]);
      expect(store.lines()).toEqual([]);
    });

    it('transfers only the available lines when the person authorizes it (policy SKIP)', async () => {
      cart.mergeGuestCart
        .mockReturnValueOnce(throwError(() => rejection))
        .mockReturnValueOnce(of(resultOf({ skippedLines: 1, skipped: problems })));

      const done = transfer.onCustomerSession();
      await vi.waitFor(() => expect(transfer.dialog()?.kind).toBe('problems'));
      (transfer.dialog() as any).resolve({ kind: 'skip' });
      await done;

      expect(cart.mergeGuestCart.mock.calls[1][2]).toBe('SKIP');
      expect(cart.mergeGuestCart.mock.calls[1][3]).toEqual(guestLines);
      expect(store.lines()).toEqual([]);
      expect(toast.toasts()[0].message).toContain('Pasamos 1 producto');
      expect(toast.toasts()[0].detail).toContain('1 no estaba disponible');
    });
  });

  describe('retries and failures', () => {
    it('keeps the guest cart when the transfer fails and reuses the same transferId on retry', async () => {
      cart.mergeGuestCart.mockReturnValueOnce(throwError(() => ({ status: 0 })));

      await transfer.onCustomerSession();

      expect(store.lines()).toEqual(guestLines);
      expect(toast.toasts()[0].variant).toBe('error');
      expect(transfer.pending()).toBe(true);

      await transfer.retry();

      const [first, second] = cart.mergeGuestCart.mock.calls;
      expect(second[0]).toBe(first[0]);   // el backend lo reconoce: no duplica aunque la primera sí hubiera llegado
      expect(store.lines()).toEqual([]);
    });

    it('does not run two transfers at once (double click or two events)', async () => {
      const response = new Subject<CartMergeResult>();
      cart.mergeGuestCart.mockReturnValue(response);

      const first = transfer.onCustomerSession();
      await vi.waitFor(() => expect(cart.mergeGuestCart).toHaveBeenCalled());

      await transfer.onCustomerSession();
      await transfer.retry();
      expect(cart.mergeGuestCart).toHaveBeenCalledTimes(1);

      response.next(resultOf());
      response.complete();
      await first;
    });

    it('lets another tab that is already transferring finish (cross-tab lock)', async () => {
      localStorage.setItem(TRANSFER_LOCK_KEY, JSON.stringify({ owner: 'otra-pestana', at: Date.now() }));

      await transfer.onCustomerSession();

      expect(cart.mergeGuestCart).not.toHaveBeenCalled();
      expect(store.lines()).toEqual(guestLines);
    });

    it('releases the lock when the page is reloaded or closed mid-transfer (so the new page is not blocked)', async () => {
      cart.fetchAccountCart.mockReturnValue(of(cartOf({ id: 'z', quantity: 4 })));

      const running = transfer.onCustomerSession();
      await vi.waitFor(() => expect(transfer.dialog()?.kind).toBe('choice'));
      expect(localStorage.getItem(TRANSFER_LOCK_KEY)).not.toBeNull();

      window.dispatchEvent(new Event('pagehide'));
      expect(localStorage.getItem(TRANSFER_LOCK_KEY)).toBeNull();

      (transfer.dialog() as any).resolve('LATER');
      await running;
    });

    it('ignores an abandoned lock', async () => {
      localStorage.setItem(TRANSFER_LOCK_KEY, JSON.stringify({ owner: 'otra-pestana', at: Date.now() - 5 * 60_000 }));

      await transfer.onCustomerSession();

      expect(cart.mergeGuestCart).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(TRANSFER_LOCK_KEY)).toBeNull();
    });

    it('whenIdle() waits for the transfer in progress (checkout must not read a half-built cart)', async () => {
      const response = new Subject<CartMergeResult>();
      cart.mergeGuestCart.mockReturnValue(response);

      const running = transfer.onCustomerSession();
      await vi.waitFor(() => expect(cart.mergeGuestCart).toHaveBeenCalled());

      let idle = false;
      void transfer.whenIdle().then(() => idle = true);
      await Promise.resolve();
      expect(idle).toBe(false);

      response.next(resultOf());
      response.complete();
      await running;
      await transfer.whenIdle();

      expect(idle).toBe(true);
    });
  });
});
