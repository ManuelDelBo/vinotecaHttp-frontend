import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { ForgotPassword } from './forgot-password';

const CONFIRMATION = 'Si el email está registrado, te enviamos un enlace para restablecer la contraseña.';

describe('ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let component: ForgotPassword;
  let auth: { forgotPassword: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    auth = { forgotPassword: vi.fn().mockReturnValue(of(CONFIRMATION)) };

    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }]
    }).compileComponents();

    fixture = TestBed.createComponent(ForgotPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('does not send an invalid email', () => {
    component.form.setValue({ email: 'no-es-un-email' });
    component.submit();

    expect(auth.forgotPassword).not.toHaveBeenCalled();
    expect(component.sent()).toBe(false);
  });

  it('shows the neutral confirmation returned by the backend', () => {
    component.form.setValue({ email: ' ana@test.com ' });
    component.submit();
    fixture.detectChanges();

    expect(auth.forgotPassword).toHaveBeenCalledWith('ana@test.com');
    expect(component.sent()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(CONFIRMATION);
  });

  it('shows the rate limit message', () => {
    auth.forgotPassword.mockReturnValue(
      throwError(() => ({ status: 429, error: 'Demasiados intentos. Esperá unos minutos.' }))
    );

    component.form.setValue({ email: 'ana@test.com' });
    component.submit();
    fixture.detectChanges();

    expect(component.sent()).toBe(false);
    expect(component.errorMessage()).toBe('Demasiados intentos. Esperá unos minutos.');
  });
});
