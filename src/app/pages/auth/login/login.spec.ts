import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AuthService } from '../../../services/auth.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { announceEmailVerified, EMAIL_VERIFIED_KEY } from '../../../shared/verification/email-verified-signal';
import { Login } from './login';

@Component({ template: '' })
class BlankPage {}

const fakeToken = (roles: string[]) => {
  const payload = { exp: Math.floor(Date.now() / 1000) + 3600, roles };

  return `header.${btoa(JSON.stringify(payload))}.signature`;
};

describe('Login', () => {
  const loginUrl = 'http://localhost:8081/api/auth/login';

  let harness: RouterTestingHarness;
  let component: Login;
  let element: HTMLElement;
  let http: HttpTestingController;
  let router: Router;
  let modal: { error: ReturnType<typeof vi.fn> };

  const configure = async (url = '/login', recoveryEnabled: boolean | 'error' = false) => {
    localStorage.clear();
    modal = { error: vi.fn() };

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: Login },
          { path: 'register', component: BlankPage },
          { path: 'checkout', component: BlankPage },
          { path: '', component: BlankPage }
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ModalService, useValue: modal }
      ]
    }).compileComponents();

    harness = await RouterTestingHarness.create(url);
    component = harness.routeDebugElement!.componentInstance as Login;
    element = harness.routeNativeElement as HTMLElement;
    harness.detectChanges();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl');

    // El login consulta una sola vez si el backend tiene la recuperación habilitada.
    const status = http.expectOne('http://localhost:8081/api/auth/password-recovery');
    if (recoveryEnabled === 'error') {
      status.flush('error', { status: 500, statusText: 'Server Error' });
    } else {
      status.flush({ enabled: recoveryEnabled });
    }
    harness.detectChanges();
  };

  const submit = (token: string) => {
    component.loginForm.setValue({ username: 'ana@test.com', password: '12345678' });
    component.onSubmit();
    http.expectOne(loginUrl).flush({ token });
  };

  afterEach(() => {
    vi.restoreAllMocks();
    http.verify();
    localStorage.clear();
  });

  it('should create', async () => {
    await configure();

    expect(component).toBeTruthy();
  });

  it('does not call the backend with a blank username', async () => {
    await configure();
    component.loginForm.setValue({ username: '   ', password: '12345678' });

    component.onSubmit();

    http.expectNone(loginUrl);
  });

  it('starts the session and goes to the home page by default', async () => {
    await configure();

    submit(fakeToken(['ROLE_CUSTOMER']));

    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(true);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('goes back to the page the user wanted to visit', async () => {
    await configure('/login?returnUrl=%2Fcheckout');

    submit(fakeToken(['ROLE_CUSTOMER']));

    expect(router.navigateByUrl).toHaveBeenCalledWith('/checkout');
  });

  it('ignores a return url that points outside the application', async () => {
    await configure('/login?returnUrl=https:%2F%2Fevil.example.com');

    submit(fakeToken(['ROLE_CUSTOMER']));

    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('keeps the return url in the link to the registration page', async () => {
    await configure('/login?returnUrl=%2Fcheckout');

    const link = Array.from(element.querySelectorAll('a'))
      .find(anchor => anchor.textContent?.includes('Registrate')) as HTMLAnchorElement;

    expect(link.getAttribute('href')).toBe('/register?returnUrl=%2Fcheckout');
  });

  it('tells the user when the previous session ended', async () => {
    await configure('/login?returnUrl=%2Forders&sessionExpired=1');

    expect(component.sessionExpired).toBe(true);
    expect(element.querySelector('.session-notice')?.textContent).toContain('Tu sesión terminó');

    // Después de ingresar vuelve a la página en la que estaba.
    submit(fakeToken(['ROLE_CUSTOMER']));

    expect(router.navigateByUrl).toHaveBeenCalledWith('/orders');
  });

  it('does not show the session notice on a normal visit', async () => {
    await configure();

    expect(element.querySelector('.session-notice')).toBeNull();
  });

  it('shows the waiting time when the login is blocked by too many attempts', async () => {
    await configure();
    component.loginForm.setValue({ username: 'ana@test.com', password: '12345678' });

    component.onSubmit();
    http.expectOne(loginUrl).flush(
      'Demasiados intentos fallidos. Probá de nuevo en 15 minuto(s).',
      { status: 429, statusText: 'Too Many Requests' }
    );

    expect(modal.error).toHaveBeenCalledWith(
      'Demasiados intentos',
      'Demasiados intentos fallidos. Probá de nuevo en 15 minuto(s).'
    );
    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
  });

  it('explains a 400 from the backend without blaming the server', async () => {
    await configure();
    component.loginForm.setValue({ username: 'ana@test.com', password: '12345678' });

    component.onSubmit();
    http.expectOne(loginUrl).flush({ username: 'Username is required' }, { status: 400, statusText: 'Bad Request' });

    expect(modal.error).toHaveBeenCalledWith(
      'No pudimos iniciar sesión',
      expect.stringContaining('Completá tu usuario y tu contraseña')
    );
  });

  it('hides the password recovery link when the backend has it disabled', async () => {
    await configure('/login', false);

    expect(component.passwordRecoveryEnabled()).toBe(false);
    expect(element.querySelector('a[href="/forgot-password"]')).toBeNull();
    expect(element.textContent).not.toContain('Olvidaste tu contraseña');
  });

  it('shows the password recovery link when the backend has it enabled', async () => {
    await configure('/login', true);

    expect(component.passwordRecoveryEnabled()).toBe(true);
    expect(element.querySelector('a[href="/forgot-password"]')?.textContent).toContain('¿Olvidaste tu contraseña?');
  });

  it('hides the link when the status cannot be loaded', async () => {
    await configure('/login', 'error');

    expect(component.passwordRecoveryEnabled()).toBe(false);
    expect(element.querySelector('a[href="/forgot-password"]')).toBeNull();
  });

  // ---------- verificación de correo ----------

  const notVerified = () => {
    component.loginForm.setValue({ username: 'ana@test.com', password: '12345678' });
    component.onSubmit();
    http.expectOne(loginUrl).flush(
      { code: 'EMAIL_NOT_VERIFIED', message: 'Confirmá tu correo electrónico para ingresar.' },
      { status: 403, statusText: 'Forbidden' }
    );
  };

  it('explains that the email must be confirmed and offers to resend it (403 EMAIL_NOT_VERIFIED)', async () => {
    await configure();

    notVerified();

    harness.detectChanges();
    const notice = element.querySelector('[data-testid="email-not-verified"]');
    expect(component.unverifiedEmail()).toBe('ana@test.com');
    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
    // No se muestra el error genérico de credenciales ni de servidor.
    expect(modal.error).not.toHaveBeenCalled();

    expect(notice?.textContent).toContain('Falta confirmar tu correo electrónico');
    expect(notice?.textContent).toContain('¿No te llegó el correo? Reenviar');
  });

  it('resends the verification email for the account that tried to log in', async () => {
    await configure();
    notVerified();

    component.resendVerification();
    const request = http.expectOne('http://localhost:8081/api/auth/resend-verification');
    expect(request.request.body).toEqual({ email: 'ana@test.com' });
    request.flush('Si el correo corresponde a una cuenta pendiente de verificación, te enviamos un nuevo enlace.');

    expect(component.resendMessage()).toContain('te enviamos un nuevo enlace');
    expect(component.resending()).toBe(false);
  });

  it('shows the backend wait message when the resend is rate limited', async () => {
    await configure();
    notVerified();

    component.resendVerification();
    http.expectOne('http://localhost:8081/api/auth/resend-verification').flush(
      'Ya te enviamos un enlace hace instantes. Esperá 40 segundo(s) para pedir otro.',
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '40' } }
    );

    expect(component.resendError()).toContain('Esperá 40 segundo(s)');
  });

  it('keeps showing the normal error for a 403 without the verification code', async () => {
    await configure();
    component.loginForm.setValue({ username: 'ana@test.com', password: '12345678' });

    component.onSubmit();
    http.expectOne(loginUrl).flush('Forbidden', { status: 403, statusText: 'Forbidden' });

    expect(component.unverifiedEmail()).toBe('');
    expect(modal.error).toHaveBeenCalled();
  });

  it('clears the verification notice on the next attempt', async () => {
    await configure();
    notVerified();
    expect(component.unverifiedEmail()).toBe('ana@test.com');

    component.onSubmit();
    http.expectOne(loginUrl).flush({ token: fakeToken(['ROLE_CUSTOMER']) });

    expect(component.unverifiedEmail()).toBe('');
  });

  // ---------- se confirma el correo en otra pestaña con el login abierto ----------

  const tabIsVisible = (visible: boolean) =>
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visible ? 'visible' : 'hidden');

  it('shows the confirmation notice when the user comes back to the tab after confirming the email elsewhere', async () => {
    await configure();
    notVerified();
    harness.detectChanges();
    expect(element.querySelector('[data-testid="email-not-verified"]')).not.toBeNull();

    // En otra pestaña (mismo navegador) se confirma el correo de esa cuenta.
    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new Event('focus'));
    harness.detectChanges();

    expect(component.emailConfirmed()).toBe(true);
    expect(element.querySelector('[data-testid="email-confirmed"]')?.textContent)
      .toContain('¡Tu correo ya está confirmado!');
    expect(element.querySelector('[data-testid="email-confirmed"]')?.textContent)
      .toContain('Tu cuenta está activa y ya podés iniciar sesión.');
    // El aviso de cuenta pendiente deja de mostrarse.
    expect(element.querySelector('[data-testid="email-not-verified"]')).toBeNull();
  });

  it('reacts to the storage event of the other tab without any request to the backend', async () => {
    await configure();
    notVerified();

    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new StorageEvent('storage', { key: EMAIL_VERIFIED_KEY }));

    expect(component.emailConfirmed()).toBe(true);
    // Ni polling ni consultas: lo unico que hubo es el login del intento.
    http.expectNone(loginUrl);
    http.expectNone('http://localhost:8081/api/auth/resend-verification');
  });

  it('reacts when the tab becomes visible again', async () => {
    await configure();
    notVerified();

    announceEmailVerified('ana@test.com');
    tabIsVisible(true);
    document.dispatchEvent(new Event('visibilitychange'));

    expect(component.emailConfirmed()).toBe(true);
  });

  it('does not start the session automatically when the email was confirmed in another tab', async () => {
    await configure();
    notVerified();

    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new Event('focus'));

    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    http.expectNone(loginUrl);
  });

  it('ignores the confirmation of a different account', async () => {
    await configure();
    notVerified();

    announceEmailVerified('otra@test.com');
    window.dispatchEvent(new Event('focus'));

    expect(component.emailConfirmed()).toBe(false);
    expect(component.unverifiedEmail()).toBe('ana@test.com');
  });

  it('ignores a confirmation that happened before the notice appeared', async () => {
    await configure();
    announceEmailVerified('ana@test.com');
    // Atrasa la marca para que sea anterior al aviso.
    const stale = JSON.parse(localStorage.getItem(EMAIL_VERIFIED_KEY)!);
    localStorage.setItem(EMAIL_VERIFIED_KEY, JSON.stringify({ ...stale, at: stale.at - 60_000 }));

    notVerified();
    window.dispatchEvent(new Event('focus'));

    expect(component.emailConfirmed()).toBe(false);
  });

  it('does nothing on focus when there is no pending-account notice', async () => {
    await configure();
    announceEmailVerified('ana@test.com');

    window.dispatchEvent(new Event('focus'));

    expect(component.emailConfirmed()).toBe(false);
    expect(element.querySelector('[data-testid="email-confirmed"]')).toBeNull();
  });

  it('ignores storage events of other keys', async () => {
    await configure();
    notVerified();
    announceEmailVerified('ana@test.com');

    window.dispatchEvent(new StorageEvent('storage', { key: 'cualquier-otra-clave' }));

    expect(component.emailConfirmed()).toBe(false);
  });

  it('hides the confirmation notice on the next login attempt, and the user can log in normally', async () => {
    await configure();
    notVerified();
    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new Event('focus'));
    expect(component.emailConfirmed()).toBe(true);

    component.onSubmit();
    http.expectOne(loginUrl).flush({ token: fakeToken(['ROLE_CUSTOMER']) });

    expect(component.emailConfirmed()).toBe(false);
    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(true);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('does not use the verification style classes of the session notice (own visual style)', async () => {
    await configure();
    notVerified();
    harness.detectChanges();

    const notice = element.querySelector('[data-testid="email-not-verified"]')!;
    expect(notice.classList.contains('verification-notice')).toBe(true);
    expect(notice.classList.contains('session-notice')).toBe(false);
    expect(notice.querySelector('button.verification-notice__action')).not.toBeNull();
  });
});
