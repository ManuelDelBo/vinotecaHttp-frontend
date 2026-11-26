import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { AuthService } from '../../../services/auth.service';
import { GUEST_CART_KEY } from '../../../services/guest-cart.store';
import { announceEmailVerified, EMAIL_VERIFIED_KEY, readEmailVerified } from '../../../shared/verification/email-verified-signal';
import { CheckEmail, RESEND_INTERVAL_SECONDS } from './check-email';

describe('CheckEmail', () => {
  const resendUrl = 'http://localhost:8081/api/auth/resend-verification';

  let fixture: ComponentFixture<CheckEmail>;
  let component: CheckEmail;
  let http: HttpTestingController;
  let router: Router;

  const configure = async (state: unknown, clearStorage = true) => {
    history.replaceState(state, '');
    if (clearStorage) {
      localStorage.clear();
    }

    await TestBed.configureTestingModule({
      imports: [CheckEmail],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fixture = TestBed.createComponent(CheckEmail);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    history.replaceState(null, '');
  });

  it('shows the address that received the email and starts the resend countdown after registering', async () => {
    await configure({ email: 'ana@test.com', justSent: true });

    expect(fixture.nativeElement.textContent).toContain('ana@test.com');
    expect(component.remaining()).toBe(RESEND_INTERVAL_SECONDS);
    expect(component.canResend).toBe(false);
    // La dirección ya se conoce: no se vuelve a pedir.
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
  });

  it('does not allow resending before the countdown ends and enables it afterwards', async () => {
    await configure({ email: 'ana@test.com', justSent: true });

    component.resend();
    http.expectNone(resendUrl);

    vi.advanceTimersByTime(RESEND_INTERVAL_SECONDS * 1000);
    fixture.detectChanges();

    expect(component.remaining()).toBe(0);
    expect(component.canResend).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('¿No te llegó el correo? Reenviar');
  });

  it('resends the link, shows the generic answer and restarts the countdown', async () => {
    await configure({ email: 'ana@test.com' });
    expect(component.canResend).toBe(true);

    component.resend();
    const request = http.expectOne(resendUrl);
    expect(request.request.body).toEqual({ email: 'ana@test.com' });
    request.flush('Si el correo corresponde a una cuenta pendiente de verificación, te enviamos un nuevo enlace.');
    fixture.detectChanges();

    expect(component.message()).toContain('te enviamos un nuevo enlace');
    expect(component.remaining()).toBe(RESEND_INTERVAL_SECONDS);
  });

  it('uses the Retry-After of a 429 as the countdown and shows the backend message', async () => {
    await configure({ email: 'ana@test.com' });

    component.resend();
    http.expectOne(resendUrl).flush(
      'Ya te enviamos un enlace hace instantes. Esperá 20 segundo(s) para pedir otro.',
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '20' } }
    );

    expect(component.remaining()).toBe(20);
    expect(component.errorMessage()).toContain('Esperá 20 segundo(s)');
  });

  it('asks for the email when the address is unknown (page reloaded) and validates it', async () => {
    await configure(null);

    expect(fixture.nativeElement.querySelector('input[type="email"]')).not.toBeNull();

    component.resend();
    http.expectNone(resendUrl);
    expect(component.form.invalid).toBe(true);

    component.form.controls.email.setValue('ana@test.com');
    component.resend();
    http.expectOne(resendUrl).flush('ok');
  });

  // ---------- la cuenta se confirma en otra pestaña ----------

  const sentAt = () => Date.now() - 1000;

  const fakeSession = () => {
    const payload = { sub: 'ana@test.com', exp: Math.floor(Date.now() / 1000) + 3600, roles: ['ROLE_CUSTOMER'] };

    return `header.${btoa(JSON.stringify(payload))}.signature`;
  };

  it('shows "tu correo ya está confirmado" by itself when the other tab confirms the same account (focus)', async () => {
    await configure({ email: 'ana@test.com', justSent: true, sentAt: sentAt() });
    expect(component.emailConfirmed()).toBe(false);

    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    const notice = fixture.nativeElement.querySelector('[data-testid="email-confirmed"]');
    expect(notice?.textContent).toContain('¡Tu correo ya está confirmado!');
    expect(notice?.textContent).toContain('Tu cuenta está activa y ya podés iniciar sesión.');
    // Ya no se ofrece reenviar ni esperar.
    expect(fixture.nativeElement.textContent).not.toContain('Reenviar');
    expect(component.canResend).toBe(false);
    expect(component.remaining()).toBe(0);
  });

  it('reacts to the storage event of the tab that confirmed (no focus or click needed)', async () => {
    await configure({ email: 'ana@test.com', justSent: true, sentAt: sentAt() });

    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new StorageEvent('storage', { key: EMAIL_VERIFIED_KEY }));

    expect(component.emailConfirmed()).toBe(true);
  });

  it('reacts when the tab becomes visible again', async () => {
    await configure({ email: 'ana@test.com', justSent: true, sentAt: sentAt() });

    announceEmailVerified('ana@test.com');
    document.dispatchEvent(new Event('visibilitychange'));

    expect(component.emailConfirmed()).toBe(true);
  });

  it('does not log in nor call the backend when the other tab confirms', async () => {
    await configure({ email: 'ana@test.com', justSent: true, sentAt: sentAt() });

    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new Event('focus'));

    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    http.expectNone(resendUrl);
    http.expectNone('http://localhost:8081/api/auth/login');
  });

  it('ignores the confirmation of another account, other storage keys and older confirmations', async () => {
    await configure({ email: 'ana@test.com', justSent: true, sentAt: sentAt() });

    announceEmailVerified('otra@test.com');
    window.dispatchEvent(new Event('focus'));
    expect(component.emailConfirmed()).toBe(false);

    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new StorageEvent('storage', { key: 'cualquier-otra-clave' }));
    expect(component.emailConfirmed()).toBe(false);

    // Una confirmación anterior al registro (de una cuenta borrada y creada de nuevo) no cuenta.
    const mark = readEmailVerified()!;
    localStorage.setItem(EMAIL_VERIFIED_KEY, JSON.stringify({ ...mark, at: mark.at - 60_000 }));
    window.dispatchEvent(new Event('focus'));
    expect(component.emailConfirmed()).toBe(false);
  });

  it('keeps showing the confirmation after reloading the page (the registration time travels in the navigation state)', async () => {
    announceEmailVerified('ana@test.com');
    // La otra pestaña también dejó su sesión: aun así esta pantalla muestra el aviso en vez de saltar al inicio.
    localStorage.setItem('token', fakeSession());

    await configure({ email: 'ana@test.com', justSent: true, sentAt: Date.now() - 5000 }, false);

    expect(component.emailConfirmed()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="email-confirmed"]')).not.toBeNull();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    // Sigue sin iniciar sesión desde esta pestaña: nada la actualizó.
    http.expectNone(resendUrl);
  });

  it('goes to the home page when there is a session and nothing to confirm', async () => {
    localStorage.setItem('token', fakeSession());

    await configure({ email: 'ana@test.com', justSent: true, sentAt: sentAt() }, false);

    expect(component.emailConfirmed()).toBe(false);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('also detects the confirmation of the address typed by the user when it is not known', async () => {
    await configure(null);
    component.form.controls.email.setValue('ana@test.com');

    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new Event('focus'));

    expect(component.emailConfirmed()).toBe(true);
  });

  it('still resends the link while the account is not confirmed, and not after it is', async () => {
    await configure({ email: 'ana@test.com' });
    announceEmailVerified('otra@test.com');
    window.dispatchEvent(new Event('focus'));
    expect(component.canResend).toBe(true);

    component.resend();
    http.expectOne(resendUrl).flush('ok');
    expect(component.remaining()).toBe(RESEND_INTERVAL_SECONDS);

    vi.advanceTimersByTime(RESEND_INTERVAL_SECONDS * 1000);
    announceEmailVerified('ana@test.com');
    window.dispatchEvent(new Event('focus'));

    component.resend();
    http.expectNone(resendUrl);
    expect(component.emailConfirmed()).toBe(true);
  });

  it('never makes periodic requests while waiting', async () => {
    await configure({ email: 'ana@test.com', justSent: true, sentAt: sentAt() });

    vi.advanceTimersByTime(10 * 60 * 1000);

    http.expectNone(() => true);
  });
  describe('guest cart (VHT-46)', () => {
    it('tells the person the cart is recovered by confirming the email in this same browser', async () => {
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify([{ productVariantId: 'v1', quantity: 2 }]));
      await configure({ email: 'ana@test.com', justSent: true }, false);

      const notice = fixture.nativeElement.querySelector('[data-testid="guest-cart-notice"]') as HTMLElement;

      expect(notice).not.toBeNull();
      expect(notice.textContent).toContain('confirmar tu correo');
      expect(notice.textContent).toContain('desde este mismo navegador');
      // Sigue guardado: verificar en otro momento (en este navegador) todavía lo recupera.
      expect(localStorage.getItem(GUEST_CART_KEY)).not.toBeNull();
    });

    it('shows no notice without a guest cart', async () => {
      await configure({ email: 'ana@test.com', justSent: true });

      expect(fixture.nativeElement.querySelector('[data-testid="guest-cart-notice"]')).toBeNull();
    });
  });
});
