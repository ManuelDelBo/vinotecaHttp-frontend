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
    password: 'clave12345'
  };

  const createdUser = () => ({
    externalId: 'user-1',
    email: validForm.email,
    name: validForm.name,
    lastName: validForm.lastName,
    roles: ['ROLE_CUSTOMER'],
    active: true,
    emailVerificationRequired: true
  });

  const configure = async (url = '/register') => {
    localStorage.clear();
    modal = { success: vi.fn().mockResolvedValue(undefined), error: vi.fn() };

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'register', component: Register },
          { path: 'login', component: BlankPage },
          { path: 'check-email', component: BlankPage },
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
    ['a password shorter than 8 characters', { password: 'abcdef1' }],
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

  // ---------- verificación de correo: la cuenta queda pendiente ----------

  it('goes to the "check your email" screen without starting a session', async () => {
    await configure();
    component.registerForm.setValue(validForm);

    await component.onSubmit();
    http.expectOne(registerUrl).flush(createdUser());
    await settle();

    // Sin token: el backend deja la cuenta pendiente hasta confirmar el correo.
    expect(authService.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('token')).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(
      ['/check-email'],
      { state: { email: validForm.email, justSent: true, sentAt: expect.any(Number) } }
    );
    // La dirección no viaja en la URL.
    expect(router.url).not.toContain('ana.lopez');
    http.expectNone('http://localhost:8081/api/auth/login');
  });

  it('does not show a welcome message nor go to the home page after registering', async () => {
    await configure('/register?returnUrl=%2Fcheckout');
    component.registerForm.setValue(validForm);

    await component.onSubmit();
    http.expectOne(registerUrl).flush(createdUser());
    await settle();

    expect(modal.success).not.toHaveBeenCalled();
    // Un solo cambio de pantalla: el de "revisá tu correo".
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('keeps the return url in the link to the login page', async () => {
    await configure('/register?returnUrl=%2Fcheckout');

    const link = Array.from(element.querySelectorAll('a'))
      .find(anchor => anchor.textContent?.includes('Iniciá sesión')) as HTMLAnchorElement;

    expect(link.getAttribute('href')).toBe('/login?returnUrl=%2Fcheckout');
  });

  it('shows the limit message when the registration is rate limited (429)', async () => {
    await configure();
    component.registerForm.setValue(validForm);

    await component.onSubmit();
    http.expectOne(registerUrl).flush(
      'Se hicieron demasiados registros desde tu red. Probá de nuevo en 60 minuto(s).',
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '3600' } }
    );
    await settle();

    expect(authService.isLoggedIn()).toBe(false);
    expect(modal.error).toHaveBeenCalledWith(
      'Demasiados intentos',
      'Se hicieron demasiados registros desde tu red. Probá de nuevo en 60 minuto(s).'
    );
    expect(router.navigate).not.toHaveBeenCalledWith(['/check-email'], expect.anything());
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
