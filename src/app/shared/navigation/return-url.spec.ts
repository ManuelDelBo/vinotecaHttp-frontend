import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { MANAGEMENT_HOME, loginRedirect, returnUrlParams, safeManagementReturnUrl, safeReturnUrl } from './return-url';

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

    describe('safeManagementReturnUrl', () => {
        it.each([
            '/management/campaigns/c1',
            '/management/campaigns/c1?tab=promotions',
            '/management/campaigns?filter=published&page=2',
            '/management/promotions#top',
            '/management'
        ])('keeps the management route %s', url => {
            expect(safeManagementReturnUrl(url)).toBe(url);
        });

        it.each([
            null,
            undefined,
            '',
            '/',
            '/cart',
            '/managementx/campaigns',
            '/products/management/x',
            '//evil.example.com/management/x',
            'https://evil.example.com/management/x',
            'management/campaigns',
            '/management\\evil',
            '/management/%5Cevil',
            '/management/../cart',
            '/management/%2e%2e/cart',
            '/management/%2E%2E/cart',
            '/management/./campaigns',
            '/management/%zz',
            '/management/campaigns\n/x',
            '/management/campaigns x',
            'javascript:alert(1)'
        ])('falls back to the management home for %s', url => {
            expect(safeManagementReturnUrl(url)).toBe(MANAGEMENT_HOME);
        });

        it('uses the given fallback instead of the home', () => {
            expect(safeManagementReturnUrl('/cart', '/management/campaigns')).toBe('/management/campaigns');
            expect(safeManagementReturnUrl(null, '/management/promotions')).toBe('/management/promotions');
        });

        it('allows dots inside the query string (only path segments are checked)', () => {
            expect(safeManagementReturnUrl('/management/campaigns?q=..')).toBe('/management/campaigns?q=..');
        });
    });
});
