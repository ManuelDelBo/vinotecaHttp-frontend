import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AuthService } from '../../../services/auth.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { Register } from './register';

@Component({ template: '' })
class BlankPage {}

/** Token con el formato que lee AuthService (payload en base64, sin firma real). */
const fakeToken = (roles: string[]) => {
  const payload = { exp: Math.floor(Date.now() / 1000) + 3600, roles };

  return `header.${btoa(JSON.stringify(payload))}.signature`;
};

describe('Register', () => {
  const registerUrl = 'http://localhost:8081/api/auth/register';

  let component: Register;
  let element: HTMLElement;
  let http: HttpTestingController;
  let router: Router;
  let authService: AuthService;
  let modal: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  const validForm = {
    name: 'Ana',
    lastName: 'Lopez',
    email: 'ana.lopez@gmail.com',
    password: '12345678'
  };

  const createdUser = (token: string | null) => ({
    externalId: 'user-1',
    email: validForm.email,
    name: validForm.name,
    lastName: validForm.lastName,
    roles: ['ROLE_CUSTOMER'],
    active: true,
    token
  });

  const configure = async (url = '/register') => {
    localStorage.clear();
    modal = { success: vi.fn().mockResolvedValue(undefined), error: vi.fn() };

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'register', component: Register },
          { path: 'login', component: BlankPage },
          { path: 'checkout', component: BlankPage },
          { path: '', component: BlankPage }
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ModalService, useValue: modal }
      ]
    }).compileComponents();

    const harness = await RouterTestingHarness.create(url);
    component = harness.routeDebugElement!.componentInstance as Register;
    element = harness.routeNativeElement as HTMLElement;
    harness.detectChanges();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    authService = TestBed.inject(AuthService);
    vi.spyOn(router, 'navigateByUrl');
    vi.spyOn(router, 'navigate');
  };

  /** Deja correr las promesas pendientes (el cartel de bienvenida es asíncrono). */
  const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('should create', async () => {
    await configure();

    expect(component).toBeTruthy();
  });

  it('sends the registration without a role when the form is valid', async () => {
    await configure();
    component.registerForm.setValue({ ...validForm, name: '  Ana ' });

    await component.onSubmit();

    const request = http.expectOne(registerUrl);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(validForm);
    expect('role' in request.request.body).toBe(false);
  });

  it.each([
    ['a password shorter than 8 characters', { password: '1234567' }],
    ['a blank password', { password: '        ' }],
    ['an invalid email', { email: 'ana.test.com' }],
    ['a blank name', { name: '   ' }],
    ['a one-letter last name', { lastName: 'L' }]
  ])('does not call the backend with %s', async (_description, changes) => {
    await configure();
    component.registerForm.setValue({ ...validForm, ...changes });

    await component.onSubmit();

    http.expectNone(registerUrl);
    expect(component.registerForm.invalid).toBe(true);
  });

  // ---------- AUT-01: sesión automática ----------

  it('starts the session with the token returned by the registration', async () => {
    await configure();
    const token = fakeToken(['ROLE_CUSTOMER', 'CART_CREATE_OR_UPDATE']);
    component.registerForm.setValue(validForm);

    expect(authService.isLoggedIn()).toBe(false);

    await component.onSubmit();
    http.expectOne(registerUrl).flush(createdUser(token));
    await settle();

    expect(localStorage.getItem('token')).toBe(token);
    expect(authService.isLoggedIn()).toBe(true);
    expect(authService.hasRole('ROLE_CUSTOMER')).toBe(true);
    expect(authService.hasPermission('CART_CREATE_OR_UPDATE')).toBe(true);
    expect(modal.success).toHaveBeenCalled();
    // Un solo pedido al backend: no hace un login aparte.
    http.expectNone('http://localhost:8081/api/auth/login');
  });

  it('goes to the home page when there was no page to go back to', async () => {
    await configure();
    component.registerForm.setValue(validForm);

    await component.onSubmit();
    http.expectOne(registerUrl).flush(createdUser(fakeToken(['ROLE_CUSTOMER'])));
    await settle();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('goes back to the page the user wanted to visit before registering', async () => {
    await configure('/register?returnUrl=%2Fcheckout');
    component.registerForm.setValue(validForm);

    await component.onSubmit();
    http.expectOne(registerUrl).flush(createdUser(fakeToken(['ROLE_CUSTOMER'])));
    await settle();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/checkout');
  });

  it('ignores a return url that points outside the application', async () => {
    await configure('/register?returnUrl=%2F%2Fevil.example.com');
    component.registerForm.setValue(validForm);

    await component.onSubmit();
    http.expectOne(registerUrl).flush(createdUser(fakeToken(['ROLE_CUSTOMER'])));
    await settle();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('keeps the return url in the link to the login page', async () => {
    await configure('/register?returnUrl=%2Fcheckout');

    const link = Array.from(element.querySelectorAll('a'))
      .find(anchor => anchor.textContent?.includes('Iniciá sesión')) as HTMLAnchorElement;

    expect(link.getAttribute('href')).toBe('/login?returnUrl=%2Fcheckout');
  });

  it('asks to log in if the backend did not return a token', async () => {
    await configure('/register?returnUrl=%2Fcheckout');
    component.registerForm.setValue(validForm);

    await component.onSubmit();
    http.expectOne(registerUrl).flush(createdUser(null));
    await settle();

    expect(authService.isLoggedIn()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/checkout' } });
  });

  it('does not start a session when the registration fails', async () => {
    await configure();
    component.registerForm.setValue(validForm);

    await component.onSubmit();
    http.expectOne(registerUrl).flush('El email ya está registrado', { status: 409, statusText: 'Conflict' });
    await settle();

    expect(authService.isLoggedIn()).toBe(false);
    expect(modal.error).toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
