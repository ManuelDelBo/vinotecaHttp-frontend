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

  it('does not start a session on registration: the account stays pending until the email is confirmed', () => {
    const service = create();

    service.register({ email: 'a@test.com', name: 'Ana', lastName: 'Lopez', password: 'clave-segura-1', birthDate: '1990-05-20' }).subscribe();
    http.expectOne(`${API_URL}/api/auth/register`).flush({ email: 'a@test.com', emailVerificationRequired: true });

    expect(service.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('starts the session with the token returned when the email is verified', () => {
    const service = create();

    service.verifyEmail('token-del-correo').subscribe();
    const request = http.expectOne(`${API_URL}/api/auth/verify-email`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ token: 'token-del-correo' });
    request.flush({ token: fakeToken(['ROLE_CUSTOMER']) });

    expect(service.isLoggedIn()).toBe(true);
    expect(service.hasRole('ROLE_CUSTOMER')).toBe(true);
  });

  it('keeps the session closed when the verification token is rejected', () => {
    const service = create();

    service.verifyEmail('vencido').subscribe({ error: () => undefined });
    http.expectOne(`${API_URL}/api/auth/verify-email`)
      .flush('El enlace no es válido o ya venció. Pedí uno nuevo.', { status: 400, statusText: 'Bad Request' });

    expect(service.isLoggedIn()).toBe(false);
  });

  it('asks for a new verification link with only the email and reads the plain-text answer', () => {
    const service = create();
    let answer = '';

    service.resendVerification('a@test.com').subscribe(message => (answer = message));
    const request = http.expectOne(`${API_URL}/api/auth/resend-verification`);
    expect(request.request.body).toEqual({ email: 'a@test.com' });
    request.flush('Si el correo corresponde a una cuenta pendiente de verificación, te enviamos un nuevo enlace.');

    expect(answer).toContain('te enviamos un nuevo enlace');
    expect(service.isLoggedIn()).toBe(false);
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

  it('asks the backend only once whether the password recovery is enabled and keeps the answer', () => {
    const service = create();
    const answers: boolean[] = [];

    service.isPasswordRecoveryEnabled().subscribe(enabled => answers.push(enabled));
    http.expectOne(`${API_URL}/api/auth/password-recovery`).flush({ enabled: true });
    service.isPasswordRecoveryEnabled().subscribe(enabled => answers.push(enabled));
    service.isPasswordRecoveryEnabled().subscribe(enabled => answers.push(enabled));

    // Sin más pedidos: http.verify() (afterEach) falla si hubiera otro pendiente.
    expect(answers).toEqual([true, true, true]);
  });

  it('treats the recovery as disabled when the status cannot be loaded or is not exactly true', () => {
    const service = create();
    let answer: boolean | null = null;

    service.isPasswordRecoveryEnabled().subscribe(enabled => (answer = enabled));
    http.expectOne(`${API_URL}/api/auth/password-recovery`).flush('error', { status: 503, statusText: 'Unavailable' });

    expect(answer).toBe(false);
  });

  it('resets the password without starting a session and warns other tabs; the session starts only with beginSession', () => {
    const service = create();
    const token = fakeToken(['ROLE_CUSTOMER']);

    service.resetPassword('enlace', 'clave-nueva-1').subscribe(response => expect(response.token).toBe(token));
    const request = http.expectOne(`${API_URL}/api/auth/reset-password`);
    expect(request.request.body).toEqual({ token: 'enlace', newPassword: 'clave-nueva-1' });
    request.flush({ token });

    // Todavía no hay sesión: el token solo se devuelve a quien llama.
    expect(service.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('token')).toBeNull();

    service.beginSession(token);

    expect(service.isLoggedIn()).toBe(true);
    expect(service.hasRole('ROLE_CUSTOMER')).toBe(true);
  });

  it('does not start a session when the reset is rejected', () => {
    const service = create();

    service.resetPassword('enlace', 'clave-nueva-1').subscribe({ error: () => undefined });
    http.expectOne(`${API_URL}/api/auth/reset-password`)
      .flush('La nueva contraseña debe ser diferente de la actual.', { status: 409, statusText: 'Conflict' });

    expect(service.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('vinoteca.passwordReset')).toBeNull();
  });

  it('leaves a mark for other tabs (address and time only) once the password was reset', () => {
    const service = create();
    const payload = { sub: 'ana@test.com', exp: Math.floor(Date.now() / 1000) + 3600, roles: ['ROLE_CUSTOMER'] };
    const token = `header.${btoa(JSON.stringify(payload))}.signature`;

    service.resetPassword('enlace', 'clave-nueva-1').subscribe();
    http.expectOne(`${API_URL}/api/auth/reset-password`).flush({ token });

    const mark = localStorage.getItem('vinoteca.passwordReset') ?? '';
    expect(Object.keys(JSON.parse(mark)).sort()).toEqual(['at', 'email']);
    expect(JSON.parse(mark).email).toBe('ana@test.com');
    expect(mark).not.toContain(token);
  });
});
