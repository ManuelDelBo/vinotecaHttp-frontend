import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AddressService } from '../../services/address.service';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import { User } from '../../models/user';
import { Profile } from './profile';
import { hasDuplicates, liveRegions, liveTexts, nestedLiveRegions, refresh } from '../../testing/live-regions';

const customer: User = {
  id: 'user-1',
  email: 'ana@test.com',
  name: 'Ana',
  lastName: 'Pérez',
  roles: ['ROLE_CUSTOMER'],
  active: true,
  birthDate: '1990-05-20'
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
      email: 'ana@test.com',
      birthDate: '1990-05-20'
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
      email: 'nueva@test.com',
      birthDate: '1990-05-20'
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

  // ---------- Fecha de nacimiento ----------

  describe('birth date', () => {
    const toDisplay = (iso: string) => iso.split('-').reverse().join('/');
    const daysFromToday = (years: number, days = 0) => {
      const now = new Date();
      const d = new Date(now.getFullYear() - years, now.getMonth(), now.getDate() + days);
      return `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    it('shows the birth date as DD/MM/AAAA next to the personal data', async () => {
      await configure(customer);

      const value = fixture.nativeElement.querySelector('[data-testid="profile-birth-date"]');
      expect(value.textContent.trim()).toBe('20/05/1990');
      expect(fixture.nativeElement.querySelector('.profile-data').textContent).toContain('Fecha de nacimiento');
    });

    it('is also shown to staff accounts, and hidden when the backend does not send it', async () => {
      await configure(employee);
      expect(fixture.nativeElement.querySelector('[data-testid="profile-birth-date"]').textContent.trim()).toBe('20/05/1990');

      TestBed.resetTestingModule();
      await configure({ ...customer, birthDate: undefined });
      expect(fixture.nativeElement.querySelector('[data-testid="profile-birth-date"]')).toBeNull();
    });

    it('loads the current value in the edit form and shows it in the picker', async () => {
      await configure(customer);
      component.startProfileEdit();
      fixture.detectChanges();

      expect(component.profileForm.get('birthDate')?.value).toBe('1990-05-20');
      expect(fixture.nativeElement.querySelector('#profileBirthDate').textContent).toContain('20/05/1990');
    });

    it('sends the new date to the backend, shows the saved value and keeps the form valid', async () => {
      await configure(customer);
      component.startProfileEdit();
      component.profileForm.patchValue({ birthDate: '1985-11-30' });

      component.saveProfile();
      fixture.detectChanges();

      expect(userService.updateMyProfile).toHaveBeenCalledWith({
        name: 'Ana', lastName: 'Pérez', email: 'ana@test.com', birthDate: '1985-11-30'
      });
      expect(component.profileSuccess()).toContain('Perfil actualizado correctamente');
      expect(fixture.nativeElement.querySelector('[data-testid="profile-birth-date"]').textContent.trim())
        .toBe(toDisplay('1985-11-30'));
    });

    it('accepts exactly 18 years and rejects someone who turns 18 tomorrow', async () => {
      await configure(customer);
      component.startProfileEdit();

      component.profileForm.patchValue({ birthDate: daysFromToday(18) });
      expect(component.profileForm.valid).toBe(true);

      component.profileForm.patchValue({ birthDate: daysFromToday(18, 1) });
      component.saveProfile();

      expect(component.profileForm.invalid).toBe(true);
      expect(component.birthDateMessage).toBe('Debés tener al menos 18 años para crear una cuenta');
      expect(userService.updateMyProfile).not.toHaveBeenCalled();
    });

    it('rejects a minor, a future date, an empty date and an impossible date, with a clear message each', async () => {
      await configure(customer);
      component.startProfileEdit();

      const attempt = (value: string, message: string) => {
        component.profileForm.patchValue({ birthDate: value });
        component.profileForm.get('birthDate')?.markAsTouched();
        // La pantalla se actualiza con OnPush: sin un evento del usuario hay que avisarle que cambió.
        fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
        fixture.detectChanges();

        expect(component.profileForm.get('birthDate')?.invalid).toBe(true);
        expect(fixture.nativeElement.querySelector('[data-testid="birth-date-error"]').textContent.trim()).toBe(message);
      };

      attempt(daysFromToday(10), 'Debés tener al menos 18 años para crear una cuenta');
      attempt(daysFromToday(-1), 'La fecha de nacimiento no puede ser futura.');
      attempt('', 'La fecha de nacimiento es obligatoria.');
      attempt('2001-02-30', 'Ingresá una fecha de nacimiento válida.');

      component.saveProfile();
      expect(userService.updateMyProfile).not.toHaveBeenCalled();
    });

    it('shows a readable message when the backend rejects the date', async () => {
      await configure(customer);
      userService.updateMyProfile.mockReturnValue(
        throwError(() => ({ status: 400, error: { birthDate: 'You must be at least 18 years old to create an account' } }))
      );
      component.startProfileEdit();

      component.saveProfile();

      expect(component.profileFormError()).toContain('fecha de nacimiento');
    });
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

  describe('accessible notices', () => {
    const root = () => fixture.nativeElement as HTMLElement;

    it('announces the errors as alerts and the confirmations as polite statuses, without repeating', async () => {
      await configure(customer);

      component.profileSuccess.set('Perfil actualizado.');
      component.passwordSuccess.set('Contraseña actualizada.');
      component.addressSuccess.set('Dirección guardada.');
      component.addressError.set('No se pudo guardar la dirección.');
      refresh(fixture);

      root().querySelectorAll('.alert-success').forEach(note => expect(note.getAttribute('role')).toBe('status'));
      root().querySelectorAll('.alert-error').forEach(note => expect(note.getAttribute('role')).toBe('alert'));
      expect(root().querySelectorAll('.alert-error').length).toBeGreaterThan(0);
      expect(nestedLiveRegions(root())).toHaveLength(0);
      expect(hasDuplicates(liveTexts(root()))).toBe(false);
    });

    it('identifies the loading of the data and of the addresses as polite statuses', async () => {
      await configure(customer);

      component.loadingAddresses.set(true);
      refresh(fixture);
      expect(root().querySelector('.state')?.getAttribute('role')).toBe('status');

      component.loadingProfile.set(true);
      refresh(fixture);
      expect(root().querySelector('.state')?.getAttribute('role')).toBe('status');
      expect(root().querySelector('.state')?.textContent).toContain('Cargando tus datos');
    });

    it('announces the error of a failed load as an alert, with its retry button', async () => {
      await configure(customer);

      component.profileError.set('No pudimos cargar tus datos.');
      refresh(fixture);

      expect(root().querySelector('.alert-error')?.getAttribute('role')).toBe('alert');
      expect(root().querySelector('button.btn-primary')?.textContent).toContain('Reintentar');
    });
  });

});
