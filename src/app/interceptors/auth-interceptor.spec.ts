import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { AuthService } from '../services/auth.service';
import { CartService } from '../services/cart.service';
import { ModalService } from '../shared/modal/modal.service';
import { SKIP_FORBIDDEN_NOTICE, authInterceptor } from './auth-interceptor';

@Component({ template: '' })
class BlankPage {}

const fakeToken = () => {
  const payload = { exp: Math.floor(Date.now() / 1000) + 3600, roles: ['ROLE_CUSTOMER'] };

  return `header.${btoa(JSON.stringify(payload))}.signature`;
};

describe('authInterceptor', () => {
  const api = 'http://localhost:8081/api';

  let http: HttpClient;
  let backend: HttpTestingController;
  let router: Router;
  let authService: AuthService;
  let cartService: CartService;
  let modal: { warning: ReturnType<typeof vi.fn> };
  let closeNotice: (value: boolean) => void;

  const configure = async (token: string | null) => {
    localStorage.clear();

    if (token) {
      localStorage.setItem('token', token);
    }

    // El aviso queda abierto hasta que el test lo cierra, como el modal real.
    modal = {
      warning: vi.fn().mockImplementation(() => new Promise<boolean>(resolve => closeNotice = resolve))
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'orders', component: BlankPage },
          { path: 'login', component: BlankPage },
          { path: '', component: BlankPage }
        ]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: ModalService, useValue: modal }
      ]
    });

    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    authService = TestBed.inject(AuthService);
    cartService = TestBed.inject(CartService);

    await router.navigateByUrl('/orders');
    vi.spyOn(router, 'navigate');
    vi.spyOn(cartService, 'clearLocalState');
  };

  const fail = (url: string, status: number) => {
    let received: any;

    http.get(url).subscribe({ error: error => received = error });
    backend.expectOne(url).flush('rechazado', { status, statusText: 'Error' });

    return received;
  };

  afterEach(() => {
    backend.verify();
    localStorage.clear();
  });

  describe('token', () => {
    it('adds the bearer token to API requests', async () => {
      const token = fakeToken();
      await configure(token);

      http.get(`${api}/orders`).subscribe();

      const request = backend.expectOne(`${api}/orders`);
      expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
      request.flush([]);
    });

    it('does not add it to login, registration, email verification or other hosts', async () => {
      await configure(fakeToken());

      http.post(`${api}/auth/login`, {}).subscribe();
      http.post(`${api}/auth/register`, {}).subscribe();
      http.post(`${api}/auth/verify-email`, {}).subscribe();
      http.post(`${api}/auth/resend-verification`, {}).subscribe();
      http.post(`${api}/auth/forgot-password`, {}).subscribe();
      http.post(`${api}/auth/reset-password`, {}).subscribe();
      http.get(`${api}/auth/password-recovery`).subscribe();
      http.get('https://otro-servicio.example.com/datos').subscribe();

      for (const url of [
        `${api}/auth/login`,
        `${api}/auth/register`,
        `${api}/auth/verify-email`,
        `${api}/auth/resend-verification`,
        `${api}/auth/forgot-password`,
        `${api}/auth/reset-password`,
        `${api}/auth/password-recovery`,
        'https://otro-servicio.example.com/datos'
      ]) {
        const request = backend.expectOne(url);
        expect(request.request.headers.has('Authorization')).toBe(false);
        request.flush({});
      }
    });
  });

  describe('destino del token', () => {
    const sentAuthorization = async (url: string) => {
      await configure(fakeToken());
      http.get(url).subscribe();

      const request = backend.expectOne(url);
      request.flush({});

      return request.request.headers.get('Authorization');
    };

    it('sends it to our API written as an absolute URL', async () => {
      expect(await sentAuthorization(`${api}/orders`)).toMatch(/^Bearer /);
    });

    // En las pruebas la API está en otro origen: una ruta relativa apunta a la propia página.
    for (const url of ['/api/orders', '//otro.example.com/api/orders', 'https://otro.example.com/api/orders',
      'http://localhost:8081.otro.com/api/orders', 'http://localhost:8081/otra']) {
      it(`does not send it to ${url}`, async () => {
        expect(await sentAuthorization(url)).toBeNull();
      });
    }
  });

  describe('401 (INT-02)', () => {
    it('ends the session, clears the cart and goes to the login remembering the page', async () => {
      await configure(fakeToken());
      expect(authService.isLoggedIn()).toBe(true);

      const error = fail(`${api}/orders`, 401);

      expect(localStorage.getItem('token')).toBeNull();
      expect(authService.isLoggedIn()).toBe(false);
      expect(cartService.clearLocalState).toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { returnUrl: '/orders', sessionExpired: '1' }
      });
      // La pantalla que hizo el pedido también recibe el error.
      expect(error.status).toBe(401);
    });

    it('redirects only once when several requests are rejected together', async () => {
      await configure(fakeToken());

      http.get(`${api}/orders`).subscribe({ error: () => {} });
      http.get(`${api}/carts`).subscribe({ error: () => {} });
      backend.expectOne(`${api}/orders`).flush('', { status: 401, statusText: 'Unauthorized' });
      backend.expectOne(`${api}/carts`).flush('', { status: 401, statusText: 'Unauthorized' });

      expect(router.navigate).toHaveBeenCalledTimes(1);
    });

    it('does not close a new session because of a late rejection of the old token', async () => {
      await configure(fakeToken());

      http.get(`${api}/orders`).subscribe({ error: () => {} });
      const pending = backend.expectOne(`${api}/orders`);

      // El usuario volvió a ingresar antes de que llegara la respuesta.
      const newToken = fakeToken() + 'x';
      localStorage.setItem('token', newToken);

      pending.flush('', { status: 401, statusText: 'Unauthorized' });

      expect(localStorage.getItem('token')).toBe(newToken);
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('does nothing special for a visitor without a session', async () => {
      await configure(null);

      const error = fail(`${api}/orders`, 401);

      expect(error.status).toBe(401);
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('403 (INT-02)', () => {
    it('shows a notice and keeps the session', async () => {
      const token = fakeToken();
      await configure(token);

      const error = fail(`${api}/users`, 403);

      expect(modal.warning).toHaveBeenCalledWith('Sin permisos', expect.stringContaining('No tenés permisos'));
      expect(localStorage.getItem('token')).toBe(token);
      expect(authService.isLoggedIn()).toBe(true);
      expect(router.navigate).not.toHaveBeenCalled();
      expect(error.status).toBe(403);

      closeNotice(true);
    });

    it('shows the notice once when several requests are forbidden together', async () => {
      await configure(fakeToken());

      fail(`${api}/users`, 403);
      fail(`${api}/payments/order/1`, 403);

      expect(modal.warning).toHaveBeenCalledTimes(1);

      // Una vez cerrado, un nuevo rechazo vuelve a avisar.
      closeNotice(true);
      await Promise.resolve();
      await Promise.resolve();

      fail(`${api}/users`, 403);

      expect(modal.warning).toHaveBeenCalledTimes(2);
      closeNotice(true);
    });

    it('can be skipped by a request that shows its own message', async () => {
      await configure(fakeToken());
      await Promise.resolve();

      http.get(`${api}/users`, { context: new HttpContext().set(SKIP_FORBIDDEN_NOTICE, true) })
        .subscribe({ error: () => {} });
      backend.expectOne(`${api}/users`).flush('', { status: 403, statusText: 'Forbidden' });

      expect(modal.warning).not.toHaveBeenCalled();
    });
  });

  it('leaves other errors to the screen that made the request', async () => {
    await configure(fakeToken());

    const error = fail(`${api}/orders`, 409);

    expect(error.status).toBe(409);
    expect(modal.warning).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(authService.isLoggedIn()).toBe(true);
  });
});
