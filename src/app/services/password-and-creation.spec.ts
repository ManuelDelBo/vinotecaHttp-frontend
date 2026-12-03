import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_URL } from '../config/api';
import { AuthService } from './auth.service';
import { ProductService } from './product.service';
import { UserService } from './user.service';

describe('Servicios de la etapa 5', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();

    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('takes the backend URL from one place', () => {
    expect(API_URL).toMatch(/^https?:\/\//);
  });

  it('asks for the recovery link and reads the neutral answer', () => {
    let answer = '';

    TestBed.inject(AuthService).forgotPassword('ana@test.com').subscribe(text => (answer = text));

    const request = http.expectOne(`${API_URL}/api/auth/forgot-password`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'ana@test.com' });
    request.flush('Si el email está registrado, te enviamos un enlace.');

    expect(answer).toContain('Si el email está registrado');
  });

  it('resets the password with the token and gets the session token of the account (without starting the session)', () => {
    // El backend responde con un AuthResponse (el token de sesión de la cuenta), no con un cuerpo vacío.
    const sessionToken = `header.${btoa(JSON.stringify({ sub: 'ana@test.com', exp: Math.floor(Date.now() / 1000) + 3600, roles: ['ROLE_CUSTOMER'] }))}.signature`;
    const auth = TestBed.inject(AuthService);
    let response: { token: string } | undefined;

    auth.resetPassword('tok', 'clave-segura-1').subscribe(value => (response = value));

    const request = http.expectOne(`${API_URL}/api/auth/reset-password`);
    expect(request.request.body).toEqual({ token: 'tok', newPassword: 'clave-segura-1' });
    request.flush({ token: sessionToken });

    expect(response?.token).toBe(sessionToken);
    // La sesión la inicia la pantalla al presionar «Continuar» (beginSession), no el servicio.
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('changes the password of the signed-in user', () => {
    TestBed.inject(UserService)
      .changeMyPassword({ currentPassword: 'vieja-clave-1', newPassword: 'clave-segura-1' })
      .subscribe();

    const request = http.expectOne(`${API_URL}/api/users/me/password`);
    expect(request.request.method).toBe('PUT');
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('updates a user without sending a password', () => {
    TestBed.inject(UserService)
      .updateUser('u1', { name: 'Ana', lastName: 'Lopez', email: 'ana@test.com', role: 'ROLE_ADMIN' })
      .subscribe();

    const request = http.expectOne(`${API_URL}/api/users/u1`);
    expect(request.request.method).toBe('PUT');
    expect('password' in request.request.body).toBe(false);
    request.flush({ externalId: 'u1' });
  });

  it('creates the product and its variants in a single request', () => {
    TestBed.inject(ProductService)
      .createProductWithVariants(
        { name: 'Malbec', supplierId: 's', categoryId: 'c', brandId: 'b' },
        [{ attribute: '750 ml', price: 100, stock: 5, wholesalePrice: null, wholesaleMinQty: null }]
      )
      .subscribe();

    const request = http.expectOne(`${API_URL}/api/products/with-variants`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.product.name).toBe('Malbec');
    expect(request.request.body.variants.length).toBe(1);
    request.flush({ externalId: 'p1', name: 'Malbec', images: [] });
  });
});
