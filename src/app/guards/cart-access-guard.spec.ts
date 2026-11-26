import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';

import { AuthService } from '../services/auth.service';
import { cartAccessGuard } from './cart-access-guard';
import { customerGuard } from './customer-guard';

describe('cart and checkout access (VHT-46)', () => {
    let loggedIn = false;
    let roles: string[] = [];

    const run = (guard: typeof cartAccessGuard, url = '/cart') =>
        TestBed.runInInjectionContext(() => guard({} as any, { url } as any));

    beforeEach(() => {
        loggedIn = false;
        roles = [];

        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                {
                    provide: AuthService,
                    useValue: { isLoggedIn: () => loggedIn, hasRole: (role: string) => roles.includes(role) }
                }
            ]
        });
    });

    it('the cart can be opened without logging in (guest cart)', () => {
        expect(run(cartAccessGuard)).toBe(true);
    });

    it('the cart can be opened by a customer', () => {
        loggedIn = true;
        roles = ['ROLE_CUSTOMER'];

        expect(run(cartAccessGuard)).toBe(true);
    });

    it('the cart is not for staff: they go to the home page', () => {
        loggedIn = true;
        roles = ['ROLE_ADMIN'];

        const result = run(cartAccessGuard) as UrlTree;

        expect(TestBed.inject(Router).serializeUrl(result)).toBe('/');
    });

    it('finishing the purchase still requires a customer session: a guest is sent to log in and comes back', () => {
        const result = run(customerGuard, '/checkout') as UrlTree;
        const url = TestBed.inject(Router).serializeUrl(result);

        expect(url).toContain('/login');
        expect(decodeURIComponent(url)).toContain('returnUrl=/checkout');
    });
});
