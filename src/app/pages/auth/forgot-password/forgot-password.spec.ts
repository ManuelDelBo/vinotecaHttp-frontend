import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { announcePasswordReset, PASSWORD_RESET_KEY } from '../../../shared/verification/email-verified-signal';
import { ForgotPassword } from './forgot-password';

const CONFIRMATION = 'Si el email está registrado, te enviamos un enlace para restablecer la contraseña.';

describe('ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let component: ForgotPassword;
  let router: Router;
  let auth: {
    forgotPassword: ReturnType<typeof vi.fn>;
    isPasswordRecoveryEnabled: ReturnType<typeof vi.fn>;
    beginSession: ReturnType<typeof vi.fn>;
  };

  const create = async (savedState: unknown = null) => {
    history.replaceState(savedState, '');
    localStorage.clear();

    auth = {
      forgotPassword: vi.fn().mockReturnValue(of(CONFIRMATION)),
      isPasswordRecoveryEnabled: vi.fn().mockReturnValue(of(true)),
      beginSession: vi.fn()
    };

    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fixture = TestBed.createComponent(ForgotPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const requestLink = (email = 'ana@test.com') => {
    component.form.setValue({ email });
    component.submit();
    fixture.detectChanges();
  };

  afterEach(() => {
    history.replaceState(null, '');
    localStorage.clear();
  });

  it('does not send an invalid email', async () => {
    await create();
    component.form.setValue({ email: 'no-es-un-email' });
    component.submit();

    expect(auth.forgotPassword).not.toHaveBeenCalled();
    expect(component.sent()).toBe(false);
  });

  it('shows the neutral confirmation returned by the backend, in the app notice style', async () => {
    await create();
    requestLink(' ana@test.com ');

    expect(auth.forgotPassword).toHaveBeenCalledWith('ana@test.com');
    expect(component.sent()).toBe(true);
    const notice = fixture.nativeElement.querySelector('[data-testid="recovery-sent"]') as HTMLElement;
    expect(notice.textContent).toContain(CONFIRMATION);
    expect(notice.classList.contains('verification-notice')).toBe(true);
    // Ya no usa el aviso beige de la sesión.
    expect(fixture.nativeElement.querySelector('.session-notice')).toBeNull();
  });

  it('shows the rate limit message as an error notice', async () => {
    await create();
    auth.forgotPassword.mockReturnValue(
      throwError(() => ({ status: 429, error: 'Demasiados intentos. Esperá unos minutos.' }))
    );

    requestLink();

    expect(component.sent()).toBe(false);
    expect(component.errorMessage()).toBe('Demasiados intentos. Esperá unos minutos.');
    expect(fixture.nativeElement.querySelector('[data-testid="forgot-error"]')?.classList
      .contains('verification-notice--error')).toBe(true);
  });

  it('shows that the recovery is not available when the backend has it disabled, without a form', async () => {
    await create();
    auth.isPasswordRecoveryEnabled.mockReturnValue(of(false));
    fixture = TestBed.createComponent(ForgotPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="recovery-disabled"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
  });

  it('shows the form while the backend still has to answer', async () => {
    await create();

    expect(fixture.nativeElement.querySelector('input')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="recovery-disabled"]')).toBeNull();
  });

  // ---------- la contraseña se cambia en otra pestaña ----------

  it('updates by itself when the password of that account is reset in another tab (focus)', async () => {
    await create();
    requestLink();
    expect(fixture.nativeElement.querySelector('[data-testid="recovery-sent"]')).not.toBeNull();

    announcePasswordReset('ana@test.com');
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    const notice = fixture.nativeElement.querySelector('[data-testid="password-updated"]') as HTMLElement;
    expect(notice.textContent).toContain('¡Tu contraseña fue actualizada correctamente!');
    expect(notice.textContent).toContain('Ya podés ingresar a tu cuenta');
    // Ya no se muestra el aviso inicial de "te enviamos el correo".
    expect(fixture.nativeElement.querySelector('[data-testid="recovery-sent"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Continuar');
  });

  it('reacts to the storage event and to the tab becoming visible again', async () => {
    await create();
    requestLink();

    announcePasswordReset('ana@test.com');
    window.dispatchEvent(new StorageEvent('storage', { key: PASSWORD_RESET_KEY }));
    expect(component.passwordUpdated()).toBe(true);
  });

  it('reacts when the tab becomes visible again', async () => {
    await create();
    requestLink();

    announcePasswordReset('ana@test.com');
    document.dispatchEvent(new Event('visibilitychange'));

    expect(component.passwordUpdated()).toBe(true);
  });

  it('"Continuar" goes to the login and never starts a session from this tab', async () => {
    await create();
    requestLink();
    announcePasswordReset('ana@test.com');
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
    expect(auth.beginSession).not.toHaveBeenCalled();
  });

  it('ignores the reset of another account, other storage keys and resets from before the request', async () => {
    await create();
    requestLink();

    announcePasswordReset('otra@test.com');
    window.dispatchEvent(new Event('focus'));
    expect(component.passwordUpdated()).toBe(false);

    announcePasswordReset('ana@test.com');
    window.dispatchEvent(new StorageEvent('storage', { key: 'otra-clave' }));
    expect(component.passwordUpdated()).toBe(false);

    const mark = JSON.parse(localStorage.getItem(PASSWORD_RESET_KEY)!);
    localStorage.setItem(PASSWORD_RESET_KEY, JSON.stringify({ ...mark, at: mark.at - 60_000 }));
    window.dispatchEvent(new Event('focus'));
    expect(component.passwordUpdated()).toBe(false);
  });

  it('does nothing before a link was requested, and makes no backend request', async () => {
    await create();

    announcePasswordReset('ana@test.com');
    window.dispatchEvent(new Event('focus'));

    expect(component.passwordUpdated()).toBe(false);
    expect(auth.forgotPassword).not.toHaveBeenCalled();
  });

  it('keeps the "link sent" state after reloading the page, without showing the form again', async () => {
    await create();
    requestLink();
    const saved = history.state;
    TestBed.resetTestingModule();

    await create(saved);
    // create() limpia el almacenamiento: se simula que el cambio ya ocurrió después del pedido.
    expect(component.sent()).toBe(true);
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="recovery-sent"]')?.textContent).toContain(CONFIRMATION);
    expect(component.passwordUpdated()).toBe(false);
  });

  it('shows the success message after a reload when the password was already reset', async () => {
    history.replaceState({ passwordRecovery: { email: 'ana@test.com', sentAt: Date.now() - 5000, message: CONFIRMATION } }, '');
    localStorage.clear();
    announcePasswordReset('ana@test.com');

    auth = {
      forgotPassword: vi.fn(),
      isPasswordRecoveryEnabled: vi.fn().mockReturnValue(of(true)),
      beginSession: vi.fn()
    };
    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }]
    }).compileComponents();
    fixture = TestBed.createComponent(ForgotPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.passwordUpdated()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="password-updated"]')).not.toBeNull();
    // No vuelve a mostrar la solicitud inicial.
    expect(fixture.nativeElement.querySelector('[data-testid="recovery-sent"]')).toBeNull();
  });
});
