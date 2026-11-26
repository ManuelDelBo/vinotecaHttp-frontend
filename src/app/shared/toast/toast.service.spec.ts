import { TestBed } from '@angular/core/testing';

import { DEFAULT_TOAST_DURATION, MAX_TOASTS, ToastService } from './toast.service';

describe('ToastService', () => {
  let service: ToastService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({});
    service = TestBed.inject(ToastService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a toast with the defaults and an action', () => {
    service.show({ message: 'Agregaste Malbec', action: { label: 'Ir al carrito', routerLink: '/cart' } });

    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0]).toEqual(expect.objectContaining({
      message: 'Agregaste Malbec',
      variant: 'success',
      duration: DEFAULT_TOAST_DURATION,
      action: { label: 'Ir al carrito', routerLink: '/cart' }
    }));
  });

  it('closes by itself after its duration', () => {
    service.show({ message: 'a', duration: 1000 });

    vi.advanceTimersByTime(999);
    expect(service.toasts()).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(service.toasts()).toHaveLength(0);
  });

  it('can be dismissed by hand, and its timer does not fire later', () => {
    const id = service.show({ message: 'a', duration: 1000 });

    service.dismiss(id);
    expect(service.toasts()).toHaveLength(0);

    vi.advanceTimersByTime(5000);
    expect(service.toasts()).toHaveLength(0);
  });

  it('pauses while the pointer or the focus are on it, and resumes with the remaining time', () => {
    const id = service.show({ message: 'a', duration: 1000 });

    vi.advanceTimersByTime(600);
    service.pause(id);
    vi.advanceTimersByTime(10_000);
    expect(service.toasts()).toHaveLength(1);

    service.resume(id);
    vi.advanceTimersByTime(399);
    expect(service.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(service.toasts()).toHaveLength(0);
  });

  it('a duration of 0 never closes by itself', () => {
    service.show({ message: 'fijo', duration: 0 });

    vi.advanceTimersByTime(60_000);
    expect(service.toasts()).toHaveLength(1);
  });

  it('replaces the previous toast that has the same key instead of stacking', () => {
    service.show({ message: 'uno', key: 'cart-added' });
    service.show({ message: 'dos', key: 'cart-added' });

    expect(service.toasts().map(toast => toast.message)).toEqual(['dos']);
  });

  it('keeps toasts with different keys', () => {
    service.show({ message: 'uno', key: 'a' });
    service.show({ message: 'dos', key: 'b' });

    expect(service.toasts()).toHaveLength(2);
  });

  it(`shows at most ${MAX_TOASTS} at once, dropping the oldest`, () => {
    for (let i = 1; i <= MAX_TOASTS + 2; i++) {
      service.show({ message: `aviso ${i}` });
    }

    expect(service.toasts()).toHaveLength(MAX_TOASTS);
    expect(service.toasts()[0].message).toBe(`aviso ${3}`);
    expect(service.toasts().at(-1)?.message).toBe(`aviso ${MAX_TOASTS + 2}`);
  });
});
