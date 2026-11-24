import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AddressService } from '../../services/address.service';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import { User } from '../../models/user';
import { Profile } from './profile';

const customer: User = {
  id: 'user-1',
  email: 'ana@test.com',
  name: 'Ana',
  lastName: 'Pérez',
  roles: ['ROLE_CUSTOMER'],
  active: true
};

const employee: User = {
  ...customer,
  id: 'user-2',
  email: 'empleado@test.com',
  roles: ['ROLE_EMPLOYEE']
};

describe('Profile (CUSTOMER self edition)', () => {
  let fixture: ComponentFixture<Profile>;
  let component: Profile;
  let userService: {
    getMe: ReturnType<typeof vi.fn>;
    updateMyProfile: ReturnType<typeof vi.fn>;
    resendEmailChangeVerification: ReturnType<typeof vi.fn>;
  };
  let authService: { logout: ReturnType<typeof vi.fn>; isPasswordRecoveryEnabled: ReturnType<typeof vi.fn> };
  let router: { navigate: ReturnType<typeof vi.fn> };

  const configure = async (
    user: User,
    queryParams: Record<string, string> = {},
    recoveryEnabled = false
  ) => {
    userService = {
      resendEmailChangeVerification: vi.fn().mockReturnValue(of(undefined)),
      getMe: vi.fn().mockReturnValue(of(user)),
      updateMyProfile: vi.fn().mockImplementation((payload: any) =>
        of({ ...user, ...payload })
      )
    };

    authService = { logout: vi.fn(), isPasswordRecoveryEnabled: vi.fn().mockReturnValue(of(recoveryEnabled)) };
    router = { navigate: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [Profile],
      providers: [
        { provide: UserService, useValue: userService },
        {
          provide: AddressService,
          useValue: {
            getAddressesByUser: () => of([]),
            createAddress: () => of({}),
            updateAddress: () => of({}),
            deleteAddress: () => of(void 0)
          }
        },
        { provide: AuthService, useValue: authService },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(queryParams) },
            queryParamMap: of(convertToParamMap(queryParams))
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Profile);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('should show the edit action only for customers', async () => {
    await configure(customer);

    const editButton = fixture.nativeElement.querySelector('.profile-edit-btn');
    expect(editButton).not.toBeNull();
    expect(editButton.textContent).toContain('Editar perfil');
  });

  it('should not allow employees to edit their profile', async () => {
    await configure(employee);

    expect(fixture.nativeElement.querySelector('.profile-edit-btn')).toBeNull();

    component.startProfileEdit();
    fixture.detectChanges();

    expect(component.editingProfile()).toBe(false);
  });

  it('should open the edit form directly when ?edit=1 is present', async () => {
    await configure(customer, { edit: '1' });

    expect(component.editingProfile()).toBe(true);
    expect(fixture.nativeElement.querySelector('.profile-form')).not.toBeNull();
  });

  it('should update name, lastName and email through the self profile endpoint', async () => {
    await configure(customer);
    component.startProfileEdit();

    component.profileForm.patchValue({
      name: 'Ana María',
      lastName: 'Pérez',
      email: 'ana@test.com'
    });

    component.saveProfile();

    expect(userService.updateMyProfile).toHaveBeenCalledWith({
      name: 'Ana María',
      lastName: 'Pérez',
      email: 'ana@test.com'
    });
    expect(component.profileSuccess()).toContain('Perfil actualizado correctamente');
    expect(authService.logout).not.toHaveBeenCalled();
  });

  it('should force a re-login when the email changes', async () => {
    await configure(customer);
    component.startProfileEdit();

    component.profileForm.patchValue({
      name: 'Ana',
      lastName: 'Pérez',
      email: 'nueva@test.com'
    });

    component.saveProfile();

    expect(userService.updateMyProfile).toHaveBeenCalledWith({
      name: 'Ana',
      lastName: 'Pérez',
      email: 'nueva@test.com'
    });
    expect(authService.logout).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(
      ['/login'],
      expect.objectContaining({ queryParams: { emailChanged: '1' } })
    );
  });

  it('keeps the session and shows the pending address when the backend asks to confirm the new email', async () => {
    await configure(customer);
    userService.updateMyProfile.mockReturnValue(
      of({ ...customer, name: 'Ana', pendingEmail: 'nueva@test.com' })
    );
    component.startProfileEdit();

    component.profileForm.patchValue({ name: 'Ana', lastName: 'Pérez', email: 'nueva@test.com' });
    component.saveProfile();
    fixture.detectChanges();

    // El correo actual sigue vigente: no se cierra la sesión.
    expect(authService.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.profileSuccess()).toContain('nueva@test.com');
    expect(component.profileSuccess()).toContain('ana@test.com');
    expect(fixture.nativeElement.querySelector('[data-testid="pending-email"]')).not.toBeNull();
  });

  it('does not show the pending notice when there is no pending email change', async () => {
    await configure(customer);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="pending-email"]')).toBeNull();
  });

  it('resends the confirmation link of the pending email change', async () => {
    await configure({ ...customer, pendingEmail: 'nueva@test.com' });

    component.resendEmailChange();

    expect(userService.resendEmailChangeVerification).toHaveBeenCalled();
    expect(component.emailChangeMessage()).toContain('nueva@test.com');
    expect(component.emailChangeError()).toBe('');
  });

  it('shows the backend message when the resend is rate limited', async () => {
    await configure({ ...customer, pendingEmail: 'nueva@test.com' });
    userService.resendEmailChangeVerification.mockReturnValue(
      throwError(() => ({ status: 429, error: 'Ya te enviamos un enlace hace instantes. Esperá 30 segundo(s) para pedir otro.' }))
    );

    component.resendEmailChange();

    expect(component.emailChangeError()).toContain('Esperá 30 segundo(s)');
  });

  it('should reject invalid fields before calling the API', async () => {
    await configure(customer);
    component.startProfileEdit();

    component.profileForm.patchValue({
      name: '   ',
      lastName: 'Pérez',
      email: 'no-es-email'
    });

    component.saveProfile();

    expect(userService.updateMyProfile).not.toHaveBeenCalled();
    expect(component.profileFormError()).toContain('Revisá los datos');
  });

  // ---------- USR-03 ----------

  describe('password change', () => {
    const fill = (current: string, next: string, confirm: string) => {
      component.passwordForm.setValue({
        currentPassword: current,
        newPassword: next,
        confirmPassword: confirm
      });
    };

    it('is available to employees too', async () => {
      await configure(employee);

      expect(fixture.nativeElement.querySelector('.password-card')).not.toBeNull();
    });

    it('does not send mismatching or short passwords', async () => {
      await configure(customer);
      (userService as any).changeMyPassword = vi.fn().mockReturnValue(of(void 0));
      component.startPasswordChange();

      fill('vieja-clave-1', 'clave-segura-1', 'otra-clave-2');
      component.savePassword();
      fill('vieja-clave-1', 'corta', 'corta');
      component.savePassword();

      expect((userService as any).changeMyPassword).not.toHaveBeenCalled();
    });

    it('changes the password and confirms it', async () => {
      await configure(customer);
      (userService as any).changeMyPassword = vi.fn().mockReturnValue(of(void 0));
      component.startPasswordChange();

      fill('vieja-clave-1', 'clave-segura-1', 'clave-segura-1');
      component.savePassword();

      expect((userService as any).changeMyPassword).toHaveBeenCalledWith({
        currentPassword: 'vieja-clave-1',
        newPassword: 'clave-segura-1'
      });
      expect(component.passwordSuccess()).toBe('Contraseña actualizada correctamente.');
      expect(component.showPasswordForm()).toBe(false);
    });

    it('shows the backend reason when the current password is wrong', async () => {
      await configure(customer);
      (userService as any).changeMyPassword = vi.fn().mockReturnValue(
        throwError(() => ({ status: 409, error: 'La contraseña actual no es correcta.' }))
      );
      component.startPasswordChange();

      fill('mala', 'clave-segura-1', 'clave-segura-1');
      component.savePassword();

      expect(component.passwordError()).toBe('La contraseña actual no es correcta.');
      expect(component.showPasswordForm()).toBe(true);
    });
  });

  it('does not offer the password recovery when the backend has it disabled', async () => {
    await configure(customer);
    fixture.detectChanges();

    expect(component.passwordRecoveryEnabled()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="profile-recovery-link"]')).toBeNull();
  });

  it('offers the password recovery from the profile without closing the session, when the backend enables it', async () => {
    await configure(customer, {}, true);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('[data-testid="profile-recovery-link"]') as HTMLAnchorElement;
    expect(link).not.toBeNull();

    link.click();

    expect(router.navigate).toHaveBeenCalledWith(['/forgot-password']);
    expect(authService.logout).not.toHaveBeenCalled();
  });
});
