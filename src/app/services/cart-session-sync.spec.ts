import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import { AuthService } from './auth.service';
import { CartService } from './cart.service';
import { CartSessionSync } from './cart-session-sync';
import { GuestCartTransfer } from './guest-cart-transfer';

describe('CartSessionSync', () => {
  let loggedIn$: BehaviorSubject<boolean>;
  let roles: string[];
  let loggedIn: boolean;
  let cart: {
    refresh: ReturnType<typeof vi.fn>;
    clearLocalState: ReturnType<typeof vi.fn>;
    syncMode: ReturnType<typeof vi.fn>;
  };
  let transfer: { onCustomerSession: ReturnType<typeof vi.fn> };

  const create = (initiallyLoggedIn: boolean, initialRoles: string[]) => {
    loggedIn = initiallyLoggedIn;
    roles = initialRoles;
    loggedIn$ = new BehaviorSubject<boolean>(initiallyLoggedIn);
    cart = {
      refresh: vi.fn(),
      clearLocalState: vi.fn(),
      syncMode: vi.fn(() => !loggedIn ? 'guest' : roles.includes('ROLE_CUSTOMER') ? 'account' : 'none')
    };
    transfer = { onCustomerSession: vi.fn().mockResolvedValue(undefined) };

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
        { provide: CartService, useValue: cart },
        { provide: GuestCartTransfer, useValue: transfer }
      ]
    });

    TestBed.inject(CartSessionSync);
  };

  it('hands a customer session (also after a reload) to the guest-cart transfer, which reads the account cart', () => {
    create(true, ['ROLE_CUSTOMER']);

    expect(transfer.onCustomerSession).toHaveBeenCalledTimes(1);
    expect(cart.clearLocalState).not.toHaveBeenCalled();
  });

  it('shows the guest cart (and drops any account state) when there is no session', () => {
    create(false, []);

    expect(cart.clearLocalState).toHaveBeenCalledTimes(1);
    expect(cart.refresh).toHaveBeenCalledTimes(1);
    expect(transfer.onCustomerSession).not.toHaveBeenCalled();
  });

  it('starts the transfer when a customer logs in', () => {
    create(false, []);
    transfer.onCustomerSession.mockClear();

    loggedIn = true;
    roles = ['ROLE_CUSTOMER'];
    loggedIn$.next(true);

    expect(transfer.onCustomerSession).toHaveBeenCalledTimes(1);
  });

  it('clears the previous account cart completely when the session ends, and goes back to the guest cart', () => {
    create(true, ['ROLE_CUSTOMER']);
    cart.clearLocalState.mockClear();
    cart.refresh.mockClear();

    loggedIn = false;
    roles = [];
    loggedIn$.next(false);

    expect(cart.clearLocalState).toHaveBeenCalledTimes(1);
    expect(cart.refresh).toHaveBeenCalledTimes(1);
  });

  it('does not load or transfer any cart for staff, who cannot buy', () => {
    create(false, []);
    cart.refresh.mockClear();
    transfer.onCustomerSession.mockClear();

    loggedIn = true;
    roles = ['ROLE_ADMIN'];
    loggedIn$.next(true);

    expect(cart.refresh).not.toHaveBeenCalled();
    expect(transfer.onCustomerSession).not.toHaveBeenCalled();
    expect(cart.clearLocalState).toHaveBeenCalled();
  });

  it('re-aligns when coming back to the tab, so changes made in another tab show up', () => {
    create(true, ['ROLE_CUSTOMER']);
    transfer.onCustomerSession.mockClear();

    window.dispatchEvent(new Event('focus'));

    expect(transfer.onCustomerSession).toHaveBeenCalledTimes(1);
  });

  it('clears the account cart on focus if the session was closed in another tab', () => {
    create(true, ['ROLE_CUSTOMER']);
    cart.clearLocalState.mockClear();

    loggedIn = false;   // otra pestaña cerró la sesión: ya no hay token valido
    window.dispatchEvent(new Event('focus'));

    expect(cart.clearLocalState).toHaveBeenCalledTimes(1);
  });
});
