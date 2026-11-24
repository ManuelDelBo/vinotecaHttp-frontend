import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { CheckEmail, RESEND_INTERVAL_SECONDS } from './check-email';

describe('CheckEmail', () => {
  const resendUrl = 'http://localhost:8081/api/auth/resend-verification';

  let fixture: ComponentFixture<CheckEmail>;
  let component: CheckEmail;
  let http: HttpTestingController;

  const configure = async (state: unknown) => {
    history.replaceState(state, '');
    localStorage.clear();

    await TestBed.configureTestingModule({
      imports: [CheckEmail],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(CheckEmail);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  };

  beforeEach(() => vi.useFakeTimers());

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
});
