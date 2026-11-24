import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { CartService } from '../../../services/cart.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { ResetPassword } from './reset-password';

describe('ResetPassword', () => {
  const SESSION = 'header.payload.signature';

  let fixture: ComponentFixture<ResetPassword>;
  let component: ResetPassword;
  let auth: {
    resetPassword: ReturnType<typeof vi.fn>;
    isPasswordRecoveryEnabled: ReturnType<typeof vi.fn>;
    beginSession: ReturnType<typeof vi.fn>;
    isLoggedIn: ReturnType<typeof vi.fn>;
  };
  let modal: { alert: ReturnType<typeof vi.fn> };
  let cart: { clearLocalState: ReturnType<typeof vi.fn> };
  let router: Router;

  const configure = async (token: string | null, recoveryEnabled = true) => {
    auth = {
      resetPassword: vi.fn().mockReturnValue(of({ token: SESSION })),
      isPasswordRecoveryEnabled: vi.fn().mockReturnValue(of(recoveryEnabled)),
      beginSession: vi.fn(),
      isLoggedIn: vi.fn().mockReturnValue(false)
    };
    modal = { alert: vi.fn().mockResolvedValue(true) };
    cart = { clearLocalState: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [ResetPassword],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: ModalService, useValue: modal },
        { provide: CartService, useValue: cart },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(token ? { token } : {}) }
          }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fixture = TestBed.createComponent(ResetPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const fill = (password: string, confirmation = password) => {
    component.form.setValue({ newPassword: password, confirmPassword: confirmation });
  };

  const typePassword = (value: string) => {
    const input = fixture.nativeElement.querySelector('#newPassword') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  const requirement = (id: string) =>
    fixture.nativeElement.querySelector(`[data-requirement="${id}"]`) as HTMLElement;

  it('asks for a new link when the URL has no token', async () => {
    await configure(null);

    fill('clave-segura-1');
    component.submit();

    expect(auth.resetPassword).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('El enlace no es válido');
  });

  // ---------- requisitos de la contraseña ----------

  it('shows the three requirements before the person types anything, all pending', async () => {
    await configure('tok');

    const items = fixture.nativeElement.querySelectorAll('[data-testid="password-requirements"] li');
    expect(Array.from(items).map(item => (item as HTMLElement).textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      expect.stringContaining('Mínimo 8 caracteres'),
      expect.stringContaining('Al menos una letra'),
      expect.stringContaining('Al menos un número')
    ]);
    expect(fixture.nativeElement.querySelectorAll('li.met').length).toBe(0);
  });

  it('marks each requirement as it is met while typing', async () => {
    await configure('tok');

    typePassword('abc');
    expect(requirement('letter').classList.contains('met')).toBe(true);
    expect(requirement('number').classList.contains('met')).toBe(false);
    expect(requirement('length').classList.contains('met')).toBe(false);

    typePassword('abc1');
    expect(requirement('number').classList.contains('met')).toBe(true);
    expect(requirement('length').classList.contains('met')).toBe(false);

    typePassword('abcdefg1');
    expect(requirement('length').classList.contains('met')).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('li.met').length).toBe(3);

    // Si se borra algo, vuelve a pendiente.
    typePassword('abcdefg');
    expect(requirement('number').classList.contains('met')).toBe(false);
  });

  it.each([
    ['7 characters', 'abcdef1'],
    ['without numbers', 'sololetrasaqui'],
    ['without letters', '1234567890']
  ])('does not send a password %s', async (_description, password) => {
    await configure('tok');

    fill(password);
    component.submit();

    expect(auth.resetPassword).not.toHaveBeenCalled();
    expect(component.form.controls.newPassword.invalid).toBe(true);
  });

  it('accepts 8 characters with letters and numbers, without uppercase or symbols', async () => {
    await configure('tok');

    fill('abcdefg1');

    expect(component.form.controls.newPassword.valid).toBe(true);
  });

  it('does not send a password that does not match its confirmation', async () => {
    await configure('tok');

    fill('clave-segura-1', 'otra-clave-2');
    component.submit();

    expect(auth.resetPassword).not.toHaveBeenCalled();
  });

  // ---------- cambio y sesion automatica ----------

  it('keeps the session closed until "Continuar" is pressed, and then logs in and goes to the home page', async () => {
    await configure('tok');
    let pressContinue: (value: boolean) => void = () => undefined;
    modal.alert.mockReturnValue(new Promise<boolean>(resolve => (pressContinue = resolve)));

    fill('clave-segura-1');
    component.submit();
    await fixture.whenStable();

    expect(auth.resetPassword).toHaveBeenCalledWith('tok', 'clave-segura-1');
    const options = modal.alert.mock.calls[0][0];
    expect(options.title).toBe('¡Contraseña actualizada correctamente!');
    expect(options.confirmLabel).toBe('Continuar');
    // Con el mensaje en pantalla todavía no hay sesión.
    expect(auth.beginSession).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();

    pressContinue(true);
    await fixture.whenStable();
    await Promise.resolve();

    expect(auth.beginSession).toHaveBeenCalledWith(SESSION);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('starts only one session', async () => {
    await configure('tok');

    fill('clave-segura-1');
    component.submit();
    await fixture.whenStable();
    await Promise.resolve();

    expect(auth.beginSession).toHaveBeenCalledTimes(1);
  });

  it('replaces another open session and clears the local cart in that case', async () => {
    await configure('tok');
    auth.isLoggedIn.mockReturnValue(true);

    fill('clave-segura-1');
    component.submit();
    await fixture.whenStable();
    await Promise.resolve();

    expect(cart.clearLocalState).toHaveBeenCalled();
    expect(auth.beginSession).toHaveBeenCalledWith(SESSION);
  });

  it('does not touch the cart when there was no session', async () => {
    await configure('tok');

    fill('clave-segura-1');
    component.submit();
    await fixture.whenStable();
    await Promise.resolve();

    expect(cart.clearLocalState).not.toHaveBeenCalled();
  });

  // ---------- errores ----------

  it('shows the generic error for an expired or used link, with no session', async () => {
    await configure('tok');
    auth.resetPassword.mockReturnValue(
      throwError(() => ({ status: 400, error: 'El enlace no es válido o ya venció. Pedí uno nuevo.' }))
    );

    fill('clave-segura-1');
    component.submit();
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('El enlace no es válido o ya venció. Pedí uno nuevo.');
    expect(fixture.nativeElement.querySelector('[data-testid="reset-error"]')?.textContent)
      .toContain('El enlace no es válido o ya venció');
    expect(auth.beginSession).not.toHaveBeenCalled();
    expect(modal.alert).not.toHaveBeenCalled();
  });

  it('shows the backend message when the new password equals the current one, with no session', async () => {
    await configure('tok');
    auth.resetPassword.mockReturnValue(
      throwError(() => ({ status: 409, error: 'La nueva contraseña debe ser diferente de la actual.' }))
    );

    fill('clave-segura-1');
    component.submit();
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('La nueva contraseña debe ser diferente de la actual.');
    expect(auth.beginSession).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('explains the policy when the backend rejects the password even though the form accepted it', async () => {
    await configure('tok');
    auth.resetPassword.mockReturnValue(
      throwError(() => ({ status: 400, error: { newPassword: 'Password must contain at least one letter and one number' } }))
    );

    fill('abcdefg1');
    component.submit();

    expect(component.errorMessage()).toContain('mínimo 8 caracteres, al menos una letra y un número');
  });

  it('shows that the recovery is not available when the backend has it disabled', async () => {
    await configure('un-token', false);

    expect(fixture.nativeElement.querySelector('[data-testid="recovery-disabled"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
  });

  // ---------- estilo ----------

  it('uses the app notice style (not the beige session notice) for every message', async () => {
    await configure(null);
    expect(fixture.nativeElement.querySelector('.session-notice')).toBeNull();
    expect(fixture.nativeElement.querySelector('.verification-notice--error')).not.toBeNull();
  });
});
