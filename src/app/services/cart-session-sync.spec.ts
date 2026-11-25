import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import { AuthService } from './auth.service';
import { CartService } from './cart.service';
import { CartSessionSync } from './cart-session-sync';

describe('CartSessionSync', () => {
  let loggedIn$: BehaviorSubject<boolean>;
  let roles: string[];
  let loggedIn: boolean;
  let cart: { refresh: ReturnType<typeof vi.fn>; clearLocalState: ReturnType<typeof vi.fn> };

  const create = (initiallyLoggedIn: boolean, initialRoles: string[]) => {
    loggedIn = initiallyLoggedIn;
    roles = initialRoles;
    loggedIn$ = new BehaviorSubject<boolean>(initiallyLoggedIn);
    cart = { refresh: vi.fn(), clearLocalState: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            loggedIn$,
            isLoggedIn: () => loggedIn,
            hasRole: (role: string) => roles.includes(role)
          }
        },
        { provide: CartService, useValue: cart }
      ]
    });

    TestBed.inject(CartSessionSync);
  };

  it('reads the account cart on start when a customer already has a session (reload)', () => {
    create(true, ['ROLE_CUSTOMER']);

    expect(cart.refresh).toHaveBeenCalledTimes(1);
    expect(cart.clearLocalState).not.toHaveBeenCalled();
  });

  it('clears the cart on start when there is no session', () => {
    create(false, []);

    expect(cart.clearLocalState).toHaveBeenCalledTimes(1);
    expect(cart.refresh).not.toHaveBeenCalled();
  });

  it('reads the cart when a customer logs in', () => {
    create(false, []);
    cart.refresh.mockClear();

    loggedIn = true;
    roles = ['ROLE_CUSTOMER'];
    loggedIn$.next(true);

    expect(cart.refresh).toHaveBeenCalledTimes(1);
  });

  it('clears the previous account cart completely when the session ends', () => {
    create(true, ['ROLE_CUSTOMER']);
    cart.clearLocalState.mockClear();

    loggedIn = false;
    roles = [];
    loggedIn$.next(false);

    expect(cart.clearLocalState).toHaveBeenCalledTimes(1);
  });

  it('does not load a cart for staff, who cannot buy', () => {
    create(false, []);
    cart.refresh.mockClear();

    loggedIn = true;
    roles = ['ROLE_ADMIN'];
    loggedIn$.next(true);

    expect(cart.refresh).not.toHaveBeenCalled();
    expect(cart.clearLocalState).toHaveBeenCalled();
  });

  it('refreshes when coming back to the tab, so changes made in another tab show up', () => {
    create(true, ['ROLE_CUSTOMER']);
    cart.refresh.mockClear();

    window.dispatchEvent(new Event('focus'));

    expect(cart.refresh).toHaveBeenCalledTimes(1);
  });

  it('clears the cart on focus if the session was closed in another tab', () => {
    create(true, ['ROLE_CUSTOMER']);
    cart.clearLocalState.mockClear();

    loggedIn = false;   // otra pestaña cerró la sesión: ya no hay token valido
    window.dispatchEvent(new Event('focus'));

    expect(cart.clearLocalState).toHaveBeenCalledTimes(1);
  });
});
