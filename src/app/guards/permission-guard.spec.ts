import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';

import { AuthService } from '../services/auth.service';
import { permissionGuard } from './permission-guard';

describe('permissionGuard', () => {
    let loggedIn = true;
    let permissions: string[] = [];

    const run = (data: Record<string, unknown>, url = '/management/campaigns') => TestBed.runInInjectionContext(() =>
        permissionGuard({ data } as unknown as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));

    const asUrl = (result: unknown): string => TestBed.inject(Router).serializeUrl(result as UrlTree);

    beforeEach(() => {
        loggedIn = true;
        permissions = [];

        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                {
                    provide: AuthService,
                    useValue: {
                        isLoggedIn: () => loggedIn,
                        hasAnyPermission: (wanted: string[]) => wanted.some(permission => permissions.includes(permission))
                    }
                }
            ]
        });
    });

    it('lets in someone who has the permission', () => {
        permissions = ['CAMPAIGN_LIST'];

        expect(run({ permissions: ['CAMPAIGN_LIST'] })).toBe(true);
    });

    it('lets in someone who has any one of several permissions', () => {
        permissions = ['PROMOTION_CREATE'];

        expect(run({ permissions: ['PROMOTION_LIST', 'PROMOTION_CREATE'] })).toBe(true);
    });

    it('sends someone without the permission back to the management home', () => {
        permissions = ['CAMPAIGN_LIST'];

        expect(asUrl(run({ permissions: ['CAMPAIGN_SEND_EMAIL'] }))).toBe('/management');
    });

    it('sends a visitor to sign in, remembering the page', () => {
        loggedIn = false;

        const url = asUrl(run({ permissions: ['CAMPAIGN_LIST'] }, '/management/campaigns/new'));

        expect(url).toContain('/login');
        expect(decodeURIComponent(url)).toContain('/management/campaigns/new');
    });

    it('does not open a route that declares no permissions', () => {
        permissions = ['CAMPAIGN_LIST'];

        expect(asUrl(run({}))).toBe('/management');
        expect(asUrl(run({ permissions: [] }))).toBe('/management');
        expect(asUrl(run({ permissions: 'CAMPAIGN_LIST' }))).toBe('/management');
    });
});
