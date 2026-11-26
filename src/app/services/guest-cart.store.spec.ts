import { TestBed } from '@angular/core/testing';

import { GUEST_CART_KEY, GUEST_CART_MAX_LINES, GUEST_CART_MAX_QUANTITY, GuestCartStore } from './guest-cart.store';

describe('GuestCartStore', () => {
  const create = (): GuestCartStore => {
    TestBed.resetTestingModule();
    return TestBed.inject(GuestCartStore);
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('starts empty and counts the total units of every line', () => {
    const store = create();

    expect(store.lines()).toEqual([]);
    expect(store.unitCount()).toBe(0);

    store.replaceAll([{ productVariantId: 'a', quantity: 2 }, { productVariantId: 'b', quantity: 3 }]);

    expect(store.unitCount()).toBe(5);
  });

  it('persists across navigation and reloads (a new instance reads what the previous one saved)', () => {
    create().replaceAll([{ productVariantId: 'a', quantity: 2 }]);

    const afterReload = create();

    expect(afterReload.lines()).toEqual([{ productVariantId: 'a', quantity: 2 }]);
    expect(afterReload.quantityOf('a')).toBe(2);
    expect(afterReload.quantityOf('zzz')).toBe(0);
  });

  it('stores only variant and quantity (never prices)', () => {
    create().replaceAll([{ productVariantId: 'a', quantity: 2, unitPrice: 999 } as any]);

    expect(JSON.parse(localStorage.getItem(GUEST_CART_KEY)!)).toEqual([{ productVariantId: 'a', quantity: 2 }]);
  });

  it('removes the saved entry when the cart is cleared', () => {
    const store = create();
    store.replaceAll([{ productVariantId: 'a', quantity: 1 }]);

    store.clear();

    expect(localStorage.getItem(GUEST_CART_KEY)).toBeNull();
    expect(store.lines()).toEqual([]);
  });

  it('sums repeated variants instead of duplicating lines', () => {
    const store = create();

    store.replaceAll([
      { productVariantId: 'a', quantity: 2 },
      { productVariantId: 'b', quantity: 1 },
      { productVariantId: 'a', quantity: 3 }
    ]);

    expect(store.lines()).toEqual([
      { productVariantId: 'a', quantity: 5 },
      { productVariantId: 'b', quantity: 1 }
    ]);
  });

  it('discards corrupted or tampered storage instead of breaking', () => {
    localStorage.setItem(GUEST_CART_KEY, '{no es json');
    expect(create().lines()).toEqual([]);

    localStorage.setItem(GUEST_CART_KEY, JSON.stringify({ productVariantId: 'a', quantity: 1 }));
    expect(create().lines()).toEqual([]);

    localStorage.setItem(GUEST_CART_KEY, JSON.stringify([
      { productVariantId: 'ok', quantity: 2 },
      { productVariantId: '', quantity: 1 },
      { productVariantId: 'x', quantity: 0 },
      { productVariantId: 'y', quantity: -3 },
      { productVariantId: 'z', quantity: 1.5 },
      { productVariantId: 'w', quantity: '4' },
      { productVariantId: 7, quantity: 1 },
      null,
      'texto'
    ]));
    expect(create().lines()).toEqual([{ productVariantId: 'ok', quantity: 2 }]);
  });

  it('applies the same limits as the backend (lines and units per line)', () => {
    const many = Array.from({ length: GUEST_CART_MAX_LINES + 10 }, (_, i) => ({ productVariantId: `v${i}`, quantity: 1 }));
    const store = create();

    store.replaceAll(many);
    expect(store.lines().length).toBe(GUEST_CART_MAX_LINES);

    store.replaceAll([{ productVariantId: 'a', quantity: GUEST_CART_MAX_QUANTITY + 500 }]);
    expect(store.quantityOf('a')).toBe(GUEST_CART_MAX_QUANTITY);
  });

  it('follows changes made by another tab (storage event) and announces them', () => {
    const store = create();
    let announced = 0;
    store.external$.subscribe(() => announced++);

    localStorage.setItem(GUEST_CART_KEY, JSON.stringify([{ productVariantId: 'otra-pestana', quantity: 4 }]));
    window.dispatchEvent(new StorageEvent('storage', { key: GUEST_CART_KEY }));

    expect(store.lines()).toEqual([{ productVariantId: 'otra-pestana', quantity: 4 }]);
    expect(store.unitCount()).toBe(4);
    expect(announced).toBe(1);
  });

  it('keeps working in memory when the storage is not available', () => {
    const store = create();
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cuota excedida');
    });

    expect(() => store.replaceAll([{ productVariantId: 'a', quantity: 2 }])).not.toThrow();
    expect(store.unitCount()).toBe(2);

    setItem.mockRestore();
  });
});
