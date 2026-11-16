import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { loginRedirect, returnUrlParams, safeReturnUrl } from './return-url';

describe('return url', () => {
    describe('safeReturnUrl', () => {
        it.each(['/cart', '/checkout', '/products/abc-123', '/orders?created=1'])(
            'keeps the internal route %s',
            url => {
                expect(safeReturnUrl(url)).toBe(url);
            }
        );

        it.each([
            null,
            undefined,
            '',
            'cart',
            '//evil.example.com',
            'https://evil.example.com',
            '/\\evil.example.com',
            '/redirect?to=https://evil.example.com'
        ])('falls back to the home page for %s', url => {
            expect(safeReturnUrl(url)).toBe('/');
        });

        it('does not send a logged-in user back to login or register', () => {
            expect(safeReturnUrl('/login')).toBe('/');
            expect(safeReturnUrl('/register?returnUrl=%2Fcart')).toBe('/');
        });
    });

    describe('returnUrlParams', () => {
        it('returns the parameter only when there is somewhere to go back to', () => {
            expect(returnUrlParams('/cart')).toEqual({ returnUrl: '/cart' });
            expect(returnUrlParams(null)).toEqual({});
            expect(returnUrlParams('//evil.example.com')).toEqual({});
        });
    });

    describe('loginRedirect', () => {
        it('builds the login url remembering the attempted page', () => {
            TestBed.configureTestingModule({ providers: [provideRouter([])] });
            const router = TestBed.inject(Router);

            expect(router.serializeUrl(loginRedirect(router, '/checkout')))
                .toBe('/login?returnUrl=%2Fcheckout');
            expect(router.serializeUrl(loginRedirect(router, '/')))
                .toBe('/login');
        });
    });
});
