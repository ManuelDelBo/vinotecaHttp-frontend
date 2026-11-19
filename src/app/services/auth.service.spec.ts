import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_URL } from '../config/api';
import { AuthService } from './auth.service';

const fakeToken = (roles: string[], expiresInSeconds = 3600) => {
  const payload = { exp: Math.floor(Date.now() / 1000) + expiresInSeconds, roles };

  return `header.${btoa(JSON.stringify(payload))}.signature`;
};

describe('AuthService', () => {
  let http: HttpTestingController;

  const create = () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);

    return TestBed.inject(AuthService);
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('logs in, stores the token and exposes roles and permissions apart', () => {
    const service = create();

    service.login({ username: 'ana@test.com', password: 'clave-segura-1' }).subscribe();
    http.expectOne(`${API_URL}/api/auth/login`).flush({ token: fakeToken(['ROLE_ADMIN', 'USER_LIST']) });

    expect(service.isLoggedIn()).toBe(true);
    expect(service.hasRole('ROLE_ADMIN')).toBe(true);
    expect(service.hasRole('USER_LIST')).toBe(false);
    expect(service.hasPermission('USER_LIST')).toBe(true);
    expect(service.hasAnyPermission(['X', 'USER_LIST'])).toBe(true);
    expect(service.hasAnyPermission(['X'])).toBe(false);
  });

  it('starts the session on registration when the backend returns a token', () => {
    const service = create();

    service.register({ email: 'a@test.com', name: 'Ana', lastName: 'Lopez', password: 'clave-segura-1' }).subscribe();
    http.expectOne(`${API_URL}/api/auth/register`).flush({ token: fakeToken(['ROLE_CUSTOMER']) });

    expect(service.isLoggedIn()).toBe(true);
    expect(service.hasRole('ROLE_CUSTOMER')).toBe(true);
  });

  it('logs out and clears everything', () => {
    localStorage.setItem('token', fakeToken(['ROLE_CUSTOMER']));
    const service = create();
    expect(service.isLoggedIn()).toBe(true);

    service.logout();

    expect(service.isLoggedIn()).toBe(false);
    expect(service.getToken()).toBeNull();
    expect(service.hasRole('ROLE_CUSTOMER')).toBe(false);
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('discards an expired token instead of treating the user as logged in', () => {
    localStorage.setItem('token', fakeToken(['ROLE_ADMIN'], -60));
    const service = create();

    expect(service.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('discards a token that cannot be read', () => {
    localStorage.setItem('token', 'basura');
    const service = create();

    expect(service.getToken()).toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
  });
});
