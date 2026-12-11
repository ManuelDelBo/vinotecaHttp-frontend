import { By } from '@angular/platform-browser';
import { DatePicker } from '../../../shared/date-picker/date-picker';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AuthService } from '../../../services/auth.service';
import { GuestCartStore } from '../../../services/guest-cart.store';
import { ModalService } from '../../../shared/modal/modal.service';
import { todayIso } from '../../../shared/validation/user-rules';
import { Register } from './register';

@Component({ template: '' })
class BlankPage {}

describe('Register', () => {
  const registerUrl = 'http://localhost:8081/api/auth/register';

  let harness: RouterTestingHarness;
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
    birthDate: '1990-05-20',
    password: 'clave12345',
    confirmPassword: 'clave12345'
  };

  /** Lo que viaja al backend: la repetición de la contraseña NO se envía. */
  const expectedRequest = {
    name: 'Ana',
    lastName: 'Lopez',
    email: 'ana.lopez@gmail.com',
    password: 'clave12345',
    birthDate: '1990-05-20'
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

    harness = await RouterTestingHarness.create(url);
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
    expect(request.request.body).toEqual(expectedRequest);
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

  // ---------- confirmación de contraseña ----------

  it('does not send the form while the two passwords differ, and says so', async () => {
    await configure();
    component.registerForm.setValue({ ...validForm, confirmPassword: 'otra-clave-99' });
    component.registerForm.get('confirmPassword')!.markAsTouched();

    await component.onSubmit();

    http.expectNone(registerUrl);
    expect(component.registerForm.hasError('mismatch')).toBe(true);
    expect(component.passwordsMismatch).toBe(true);
  });

  it('shows the mismatch message on screen', async () => {
    await configure();
    component.registerForm.setValue({ ...validForm, confirmPassword: 'otra-clave-99' });
    component.registerForm.markAllAsTouched();
    harness.detectChanges();

    expect(element.querySelector('[data-testid="password-mismatch"]')?.textContent).toContain('Las contraseñas no coinciden');
  });

  it('does not send an empty repetition and asks for it', async () => {
    await configure();
    component.registerForm.setValue({ ...validForm, confirmPassword: '' });
    component.registerForm.markAllAsTouched();
    harness.detectChanges();

    await component.onSubmit();

    http.expectNone(registerUrl);
    expect(element.textContent).toContain('Repetí la contraseña');
    // Con la repetición vacía no se muestra «no coinciden»: se pide la repetición.
    expect(element.querySelector('[data-testid="password-mismatch"]')).toBeNull();
  });

  it('sends the registration once both passwords match, without the repetition', async () => {
    await configure();
    component.registerForm.setValue(validForm);

    await component.onSubmit();

    const request = http.expectOne(registerUrl);
    expect(request.request.body).toEqual(expectedRequest);
    expect('confirmPassword' in request.request.body).toBe(false);
  });

  it('keeps every password rule on the first field (length, letter, number and the byte limit)', async () => {
    await configure();

    for (const password of ['abcdef1', 'sololetrasaqui', '1234567890', 'ñ'.repeat(40) + '1']) {
      component.registerForm.setValue({ ...validForm, password, confirmPassword: password });
      await component.onSubmit();
    }

    http.expectNone(registerUrl);
  });

  it('has two independent eye buttons, one per password field', async () => {
    await configure();

    const buttons = element.querySelectorAll('app-password-toggle button');
    expect(buttons.length).toBe(2);

    (buttons[0] as HTMLButtonElement).click();
    expect((element.querySelector('#password') as HTMLInputElement).type).toBe('text');
    expect((element.querySelector('#confirmPassword') as HTMLInputElement).type).toBe('password');
  });

  // ---------- fecha de nacimiento ----------

  it('requires the birth date', async () => {
    await configure();
    component.registerForm.setValue({ ...validForm, birthDate: '' });
    component.registerForm.markAllAsTouched();
    harness.detectChanges();

    await component.onSubmit();

    http.expectNone(registerUrl);
    expect(element.querySelector('[data-testid="birth-date-error"]')?.textContent).toContain('obligatoria');
  });

  it('rejects under 18 with the clear message and does not send', async () => {
    await configure();
    const seventeen = todayIso(new Date(new Date().getFullYear() - 17, new Date().getMonth(), 1));
    component.registerForm.setValue({ ...validForm, birthDate: seventeen });
    component.registerForm.markAllAsTouched();
    harness.detectChanges();

    await component.onSubmit();

    http.expectNone(registerUrl);
    expect(element.querySelector('[data-testid="birth-date-error"]')?.textContent?.trim())
      .toBe('Debés tener al menos 18 años para crear una cuenta');
  });

  it('rejects a future date', async () => {
    await configure();
    component.registerForm.setValue({ ...validForm, birthDate: '2999-01-01' });
    component.registerForm.markAllAsTouched();
    harness.detectChanges();

    await component.onSubmit();

    http.expectNone(registerUrl);
    expect(element.querySelector('[data-testid="birth-date-error"]')?.textContent).toContain('no puede ser futura');
  });

  it('lets a person who turns exactly 18 today continue, and a person who turns 18 tomorrow not', async () => {
    await configure();
    const now = new Date();

    component.registerForm.setValue({ ...validForm, birthDate: todayIso(new Date(now.getFullYear() - 18, now.getMonth(), now.getDate())) });
    expect(component.registerForm.get('birthDate')!.valid).toBe(true);

    const tomorrow18 = new Date(now.getFullYear() - 18, now.getMonth(), now.getDate() + 1);
    component.registerForm.setValue({ ...validForm, birthDate: todayIso(tomorrow18) });
    expect(component.registerForm.get('birthDate')!.hasError('birthDate_underage')).toBe(true);
  });

  it('lets an adult continue and sends the birth date', async () => {
    await configure();
    component.registerForm.setValue({ ...validForm, birthDate: '1985-11-30' });

    await component.onSubmit();

    expect(http.expectOne(registerUrl).request.body.birthDate).toBe('1985-11-30');
  });

  it('offers a date picker that blocks future days and years before 1900', async () => {
    await configure();
    const picker = harness.routeDebugElement!.query(By.directive(DatePicker)).componentInstance as DatePicker;

    expect(element.querySelector('input[type="date"]')).toBeNull();
    expect(element.querySelector('#birthDate')!.classList).toContain('dp-trigger');
    expect(picker.min()).toBe('1900-01-01');
    expect(picker.maxDate()).toBe(todayIso());
  });

  it('shows the backend message when it rejects the data (400)', async () => {
    await configure();
    component.registerForm.setValue(validForm);

    await component.onSubmit();
    http.expectOne(registerUrl).flush(
      { birthDate: 'You must be at least 18 years old to create an account' },
      { status: 400, statusText: 'Bad Request' }
    );
    await settle();

    expect(modal.error).toHaveBeenCalledWith('Datos inválidos', expect.stringContaining('fecha de nacimiento'));
  });
  describe('guest cart (VHT-46)', () => {
    it('warns that the cart is recovered by confirming the email in this same browser', async () => {
      await configure();
      TestBed.inject(GuestCartStore).replaceAll([{ productVariantId: 'v1', quantity: 2 }]);
      harness.detectChanges();

      const notice = element.querySelector('[data-testid="guest-cart-notice"]') as HTMLElement;

      expect(notice).not.toBeNull();
      expect(notice.textContent).toContain('desde este mismo navegador');
    });

    it('shows no notice when there is no guest cart', async () => {
      await configure();

      expect(element.querySelector('[data-testid="guest-cart-notice"]')).toBeNull();
    });
  });
});
