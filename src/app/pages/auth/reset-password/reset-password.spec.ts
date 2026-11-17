import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { ResetPassword } from './reset-password';

describe('ResetPassword', () => {
  let fixture: ComponentFixture<ResetPassword>;
  let component: ResetPassword;
  let auth: { resetPassword: ReturnType<typeof vi.fn> };
  let modal: { success: ReturnType<typeof vi.fn> };
  let router: Router;

  const configure = async (token: string | null) => {
    auth = { resetPassword: vi.fn().mockReturnValue(of(void 0)) };
    modal = { success: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [ResetPassword],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: ModalService, useValue: modal },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(token ? { token } : {}) }
          }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(ResetPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  it('asks for a new link when the URL has no token', async () => {
    await configure(null);

    component.form.setValue({ newPassword: 'clave-segura-1', confirmPassword: 'clave-segura-1' });
    component.submit();

    expect(auth.resetPassword).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('El enlace no es válido');
  });

  it('does not send a short password or one that does not match', async () => {
    await configure('tok');

    component.form.setValue({ newPassword: 'corta', confirmPassword: 'corta' });
    component.submit();
    component.form.setValue({ newPassword: 'clave-segura-1', confirmPassword: 'otra-clave-2' });
    component.submit();

    expect(auth.resetPassword).not.toHaveBeenCalled();
  });

  it('changes the password with the token from the link and goes to login', async () => {
    await configure('tok');

    component.form.setValue({ newPassword: 'clave-segura-1', confirmPassword: 'clave-segura-1' });
    component.submit();
    await fixture.whenStable();

    expect(auth.resetPassword).toHaveBeenCalledWith('tok', 'clave-segura-1');
    expect(modal.success).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('shows the generic error for an expired or used link', async () => {
    await configure('tok');
    auth.resetPassword.mockReturnValue(
      throwError(() => ({ status: 400, error: 'El enlace no es válido o ya venció. Pedí uno nuevo.' }))
    );

    component.form.setValue({ newPassword: 'clave-segura-1', confirmPassword: 'clave-segura-1' });
    component.submit();
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('El enlace no es válido o ya venció. Pedí uno nuevo.');
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
