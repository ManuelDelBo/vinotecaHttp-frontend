import { TestBed } from '@angular/core/testing';
import { CanActivateFn, Router, UrlTree, provideRouter } from '@angular/router';

import { AuthService } from '../services/auth.service';
import { authGuard } from './auth-guard';
import { customerGuard } from './customer-guard';
import { managementGuard } from './management-guard';

describe('guards that require a session', () => {
  let roles: string[];
  let loggedIn: boolean;

  const run = (guard: CanActivateFn, url: string) =>
    TestBed.runInInjectionContext(() => guard({} as any, { url } as any));

  const serialize = (result: unknown) =>
    TestBed.inject(Router).serializeUrl(result as UrlTree);

  beforeEach(() => {
    roles = [];
    loggedIn = false;

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            hasRole: (role: string) => roles.includes(role),
            isLoggedIn: () => loggedIn
          }
        }
      ]
    });
  });

  describe('customerGuard', () => {
    it('lets a customer in', () => {
      loggedIn = true;
      roles = ['ROLE_CUSTOMER'];

      expect(run(customerGuard, '/checkout')).toBe(true);
    });

    it('sends a visitor to the login remembering the page they wanted', () => {
      expect(serialize(run(customerGuard, '/checkout'))).toBe('/login?returnUrl=%2Fcheckout');
    });

    it('sends a logged-in user without the customer role to the home page', () => {
      loggedIn = true;
      roles = ['ROLE_ADMIN'];

      expect(serialize(run(customerGuard, '/cart'))).toBe('/');
    });
  });

  describe('authGuard', () => {
    it('lets a logged-in user in', () => {
      loggedIn = true;

      expect(run(authGuard, '/profile')).toBe(true);
    });

    it('sends a visitor to the login remembering the page they wanted', () => {
      expect(serialize(run(authGuard, '/profile'))).toBe('/login?returnUrl=%2Fprofile');
    });
  });

  describe('managementGuard', () => {
    it('lets staff in', () => {
      loggedIn = true;
      roles = ['ROLE_EMPLOYEE'];

      expect(run(managementGuard, '/management/products')).toBe(true);
    });

    it('sends a visitor to the login remembering the page they wanted', () => {
      expect(serialize(run(managementGuard, '/management/products')))
        .toBe('/login?returnUrl=%2Fmanagement%2Fproducts');
    });

    it('sends a logged-in customer to the home page', () => {
      loggedIn = true;
      roles = ['ROLE_CUSTOMER'];

      expect(serialize(run(managementGuard, '/management/products'))).toBe('/');
    });
  });
});
