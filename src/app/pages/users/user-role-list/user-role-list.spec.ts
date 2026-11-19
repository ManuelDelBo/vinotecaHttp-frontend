import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { User } from '../../../models/user';
import { UserService } from '../../../services/user.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { UserRoleList } from './user-role-list';

const admin: User = {
  id: 'user-1',
  email: 'admin@test.com',
  name: 'Ana',
  lastName: 'Lopez',
  roles: ['ROLE_ADMIN'],
  active: true
};

describe('UserRoleList', () => {
  let component: UserRoleList;
  let fixture: ComponentFixture<UserRoleList>;
  let userService: {
    getUsers: ReturnType<typeof vi.fn>;
    getInactiveUsers: ReturnType<typeof vi.fn>;
    deleteUser: ReturnType<typeof vi.fn>;
  };
  let modal: { confirm: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    userService = {
      getUsers: vi.fn().mockReturnValue(of([admin])),
      getInactiveUsers: vi.fn().mockReturnValue(of([])),
      deleteUser: vi.fn().mockReturnValue(of(void 0))
    };
    modal = { confirm: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [UserRoleList],
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: userService },
        { provide: ModalService, useValue: modal },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { role: 'ROLE_ADMIN' } } } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(UserRoleList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
    expect(component.users()).toEqual([admin]);
  });

  it('disables a user after the confirmation', async () => {
    await component.deleteUser(admin);

    expect(userService.deleteUser).toHaveBeenCalledWith('user-1');
    // Vuelve a cargar la lista para reflejar la baja.
    expect(userService.getUsers).toHaveBeenCalledTimes(2);
  });

  // ---------- USR-04 ----------

  it.each([
    'No podés deshabilitar tu propia cuenta.',
    'No se puede deshabilitar al último administrador activo.'
  ])('shows the reason given by the backend: %s', async reason => {
    userService.deleteUser.mockReturnValue(throwError(() => ({ status: 409, error: reason })));

    await component.deleteUser(admin);
    fixture.detectChanges();

    expect(component.mensaje()).toBe(reason);
    expect(fixture.nativeElement.querySelector('#mensaje')?.textContent).toContain(reason);
  });

  it('falls back to a generic message when the backend gives no reason', async () => {
    userService.deleteUser.mockReturnValue(throwError(() => ({ status: 500, error: null })));

    await component.deleteUser(admin);

    expect(component.mensaje()).toBe('No se pudo deshabilitar el usuario.');
  });

  it('does not call the backend when the confirmation is cancelled', async () => {
    modal.confirm.mockResolvedValue(false);

    await component.deleteUser(admin);

    expect(userService.deleteUser).not.toHaveBeenCalled();
  });

  // ---------- INT-04 / USR-01 ----------

  it('keeps the success message after reloading the list', async () => {
    await component.deleteUser(admin);
    fixture.detectChanges();

    expect(component.mensaje()).toBe('Usuario deshabilitado correctamente.');
  });

  it('offers an edit link for every listed user', () => {
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a[href="/management/users/user-1/edit"]');
    expect(link).not.toBeNull();
  });
});
