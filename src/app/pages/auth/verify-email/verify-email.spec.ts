import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AuthService } from '../../../services/auth.service';
import { VerifyEmail, REDIRECT_DELAY_MS } from './verify-email';

@Component({ template: '' })
class BlankPage {}

const fakeToken = (roles: string[]) => {
  const payload = { exp: Math.floor(Date.now() / 1000) + 3600, roles };

  return `header.${btoa(JSON.stringify(payload))}.signature`;
};

describe('VerifyEmail', () => {
  const verifyUrl = 'http://localhost:8081/api/auth/verify-email';

  let component: VerifyEmail;
  let element: HTMLElement;
  let http: HttpTestingController;
  let router: Router;
  let auth: AuthService;

  const configure = async (url: string) => {
    localStorage.clear();

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'verify-email', component: VerifyEmail },
          { path: 'check-email', component: BlankPage },
          { path: '', component: BlankPage }
        ]),
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();

    const harness = await RouterTestingHarness.create(url);
    component = harness.routeDebugElement!.componentInstance as VerifyEmail;
    element = harness.routeNativeElement as HTMLElement;
    harness.detectChanges();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    auth = TestBed.inject(AuthService);
    vi.spyOn(router, 'navigateByUrl');

    return harness;
  };

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('does not consume the token just by opening the page: it waits for the button', async () => {
    await configure('/verify-email?token=abc');

    http.expectNone(verifyUrl);
    expect(element.textContent).toContain('Confirmar mi dirección de correo');
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('confirms with the token, starts the session and shows the success message', async () => {
    await configure('/verify-email?token=abc');

    component.confirm();
    const request = http.expectOne(verifyUrl);
    expect(request.request.body).toEqual({ token: 'abc' });
    request.flush({ token: fakeToken(['ROLE_CUSTOMER']) });

    expect(auth.isLoggedIn()).toBe(true);
    expect(component.confirmed()).toBe(true);
    expect(component.confirming()).toBe(false);
  });

  it('redirects to the home page after the success message', async () => {
    await configure('/verify-email?token=abc');
    vi.useFakeTimers();

    component.confirm();
    http.expectOne(verifyUrl).flush({ token: fakeToken(['ROLE_CUSTOMER']) });

    expect(router.navigateByUrl).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REDIRECT_DELAY_MS);

    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('ignores a second click while confirming or after being confirmed', async () => {
    await configure('/verify-email?token=abc');

    component.confirm();
    component.confirm();
    http.expectOne(verifyUrl).flush({ token: fakeToken(['ROLE_CUSTOMER']) });
    component.confirm();

    http.expectNone(verifyUrl);
  });

  it('shows the backend message for an invalid, expired or used link and offers a new one', async () => {
    await configure('/verify-email?token=viejo');

    component.confirm();
    http.expectOne(verifyUrl)
      .flush('El enlace no es válido o ya venció. Pedí uno nuevo.', { status: 400, statusText: 'Bad Request' });

    expect(auth.isLoggedIn()).toBe(false);
    expect(component.confirmed()).toBe(false);
    expect(component.errorMessage()).toBe('El enlace no es válido o ya venció. Pedí uno nuevo.');
  });

  it('shows the rate limit message (429) and the address-taken conflict (409)', async () => {
    await configure('/verify-email?token=abc');

    component.confirm();
    http.expectOne(verifyUrl).flush('Demasiados intentos de verificación. Probá de nuevo en 15 minuto(s).',
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '900' } });
    expect(component.errorMessage()).toContain('Demasiados intentos');

    component.confirm();
    http.expectOne(verifyUrl).flush('Ese correo ya está en uso.', { status: 409, statusText: 'Conflict' });
    expect(component.errorMessage()).toBe('Ese correo ya está en uso.');
  });

  it('asks for a new link when the URL has no token and never calls the backend', async () => {
    await configure('/verify-email');

    component.confirm();

    http.expectNone(verifyUrl);
    expect(element.textContent).toContain('El enlace no es válido');
  });

  // ---------- enlace de una cuenta que ya confirmó su correo ----------

  it('says the account is already confirmed (409 EMAIL_ALREADY_VERIFIED) without logging in or showing an error', async () => {
    await configure('/verify-email?token=ya-usado');

    component.confirm();
    http.expectOne(verifyUrl).flush(
      { code: 'EMAIL_ALREADY_VERIFIED', message: 'Tu cuenta ya está confirmada.' },
      { status: 409, statusText: 'Conflict' }
    );

    expect(component.alreadyConfirmed()).toBe(true);
    expect(component.confirmed()).toBe(false);
    expect(component.errorMessage()).toBe('');
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('token')).toBeNull();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('shows the "ya está confirmada" message with a link to the login, and no confirm button', async () => {
    const harness = await configure('/verify-email?token=ya-usado');

    component.confirm();
    http.expectOne(verifyUrl).flush(
      { code: 'EMAIL_ALREADY_VERIFIED', message: 'Tu cuenta ya está confirmada.' },
      { status: 409, statusText: 'Conflict' }
    );
    harness.detectChanges();

    expect(element.querySelector('[data-testid="already-confirmed"]')?.textContent)
      .toContain('Tu cuenta ya está confirmada');
    expect(element.querySelector('a[href="/login"]')).not.toBeNull();
    expect(element.textContent).not.toContain('Confirmar mi dirección de correo');
    expect(element.textContent).not.toContain('no es válido');
  });

  it('does not ask again once the account is known to be confirmed', async () => {
    await configure('/verify-email?token=ya-usado');

    component.confirm();
    http.expectOne(verifyUrl).flush(
      { code: 'EMAIL_ALREADY_VERIFIED', message: 'x' }, { status: 409, statusText: 'Conflict' });
    component.confirm();

    http.expectNone(verifyUrl);
  });

  it('keeps showing the backend message for a 409 that is NOT "already confirmed" (address taken)', async () => {
    await configure('/verify-email?token=abc');

    component.confirm();
    http.expectOne(verifyUrl).flush('Ese correo ya está en uso.', { status: 409, statusText: 'Conflict' });

    expect(component.alreadyConfirmed()).toBe(false);
    expect(component.errorMessage()).toBe('Ese correo ya está en uso.');
  });

  it('leaves a mark for other tabs when the email is confirmed (no token inside it)', async () => {
    await configure('/verify-email?token=abc');
    const payload = { sub: 'ana@test.com', exp: Math.floor(Date.now() / 1000) + 3600, roles: ['ROLE_CUSTOMER'] };
    const sessionToken = `header.${btoa(JSON.stringify(payload))}.signature`;

    component.confirm();
    http.expectOne(verifyUrl).flush({ token: sessionToken });

    const mark = localStorage.getItem('vinoteca.emailVerified') ?? '';
    expect(JSON.parse(mark).email).toBe('ana@test.com');
    expect(mark).not.toContain(sessionToken);
  });
});
