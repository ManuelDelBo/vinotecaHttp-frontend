import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { ActivatedRouteSnapshot, CanActivateFn, Route, Router, RouterStateSnapshot, UrlSegment, UrlTree, provideRouter } from '@angular/router';

import { AuthService } from '../services/auth.service';
import { managementGuard, managementMatchGuard } from './management-guard';

describe('managementGuard', () => {
  const executeGuard: CanActivateFn = (...guardParameters) =>
    TestBed.runInInjectionContext(() => managementGuard(...guardParameters));

  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  it('should be created', () => {
    expect(executeGuard).toBeTruthy();
  });
});

describe('management access (canActivate and canMatch share one rule)', () => {
  let roles: string[];
  let loggedIn: boolean;

  const asUrl = (result: unknown): string => TestBed.inject(Router).serializeUrl(result as UrlTree);

  const activate = (url = '/management/products') =>
    TestBed.runInInjectionContext(() => managementGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));

  const match = (...segments: string[]) =>
    TestBed.runInInjectionContext(() => managementMatchGuard({} as Route, segments.map(path => new UrlSegment(path, {})), {} as never));

  beforeEach(() => {
    roles = [];
    loggedIn = false;

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { hasRole: (role: string) => roles.includes(role), isLoggedIn: () => loggedIn }
        }
      ]
    });
  });

  it.each(['ROLE_ADMIN', 'ROLE_EMPLOYEE'])('lets %s in, both before downloading and when activating', role => {
    roles = [role];
    loggedIn = true;

    expect(activate()).toBe(true);
    expect(match('management', 'products')).toBe(true);
  });

  it('sends a visitor to sign in remembering the page, both ways', () => {
    const viaActivate = asUrl(activate('/management/products?categoryId=3'));
    const viaMatch = asUrl(match('management', 'products'));

    expect(viaActivate).toContain('/login');
    expect(decodeURIComponent(viaActivate)).toContain('/management/products?categoryId=3');
    expect(viaMatch).toContain('/login');
    expect(decodeURIComponent(viaMatch)).toContain('/management/products');
  });

  it('sends a signed-in customer to the home page, both ways, without downloading anything', () => {
    roles = ['ROLE_CUSTOMER'];
    loggedIn = true;

    expect(asUrl(activate())).toBe('/');
    expect(asUrl(match('management', 'products'))).toBe('/');
  });

  it('never answers "no match" (that would fall to the catch-all route): it always redirects', () => {
    roles = ['ROLE_CUSTOMER'];
    loggedIn = true;

    expect(match('management')).not.toBe(false);
  });
});

describe('management area with the real router (lazy loading and redirects)', () => {
  let roles: string[];
  let loggedIn: boolean;
  let downloaded: number;

  @Component({ template: '<p>stub</p>' })
  class Stub {}

  const setup = async () => {
    downloaded = 0;

    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'management',
            canMatch: [managementMatchGuard],
            canActivate: [managementGuard],
            // Descarga simulada del área: cuenta cuántas veces se pidió.
            loadChildren: async () => {
              downloaded++;
              return [{ path: 'products', component: Stub }, { path: '', pathMatch: 'full' as const, component: Stub }];
            }
          },
          { path: 'login', component: Stub },
          { path: '**', redirectTo: '' },
          { path: '', component: Stub }
        ]),
        { provide: AuthService, useValue: { hasRole: (role: string) => roles.includes(role), isLoggedIn: () => loggedIn } }
      ]
    });

    return RouterTestingHarness.create();
  };

  beforeEach(() => {
    roles = [];
    loggedIn = false;
  });

  it('does not download the area for a visitor, and sends them to sign in with the full address to come back to', async () => {
    const harness = await setup();

    await harness.navigateByUrl('/management/products?categoryId=3');

    expect(downloaded).toBe(0);
    expect(TestBed.inject(Router).url).toContain('/login');
    expect(decodeURIComponent(TestBed.inject(Router).url)).toContain('returnUrl=/management/products?categoryId=3');
  });

  it('does not download the area for a signed-in customer, and sends them to the home page', async () => {
    roles = ['ROLE_CUSTOMER'];
    loggedIn = true;
    const harness = await setup();

    await harness.navigateByUrl('/management/products');

    expect(downloaded).toBe(0);
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it.each(['ROLE_ADMIN', 'ROLE_EMPLOYEE'])('downloads the area once and opens the screen for %s, including deep links', async role => {
    roles = [role];
    loggedIn = true;
    const harness = await setup();

    await harness.navigateByUrl('/management/products');
    expect(TestBed.inject(Router).url).toBe('/management/products');

    await harness.navigateByUrl('/management');
    expect(TestBed.inject(Router).url).toBe('/management');
    expect(downloaded).toBe(1);
  });
});
