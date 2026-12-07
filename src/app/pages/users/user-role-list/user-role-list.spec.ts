import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { User } from '../../../models/user';
import { UserService } from '../../../services/user.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { UserRoleList } from './user-role-list';
import { paginate } from '../../../shared/pagination/page-utils';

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
    purgeUser: ReturnType<typeof vi.fn>;
  };
  let modal: { confirm: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    userService = {
      getUsers: vi.fn().mockReturnValue(of(paginate([admin]))),
      getInactiveUsers: vi.fn().mockReturnValue(of(paginate([]))),
      deleteUser: vi.fn().mockReturnValue(of(void 0)),
      purgeUser: vi.fn().mockReturnValue(of({ outcome: 'DELETED', message: 'La cuenta se eliminó definitivamente y su correo quedó disponible.' }))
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

  // ---------- paginación ----------

  it('asks the backend for its role, page by page', () => {
    expect(userService.getUsers).toHaveBeenCalledWith('ROLE_ADMIN', { page: 0, size: 20 });

    component.goToPage(1);
    expect(userService.getUsers).toHaveBeenLastCalledWith('ROLE_ADMIN', { page: 1, size: 20 });

    component.changeSize(50);
    expect(userService.getUsers).toHaveBeenLastCalledWith('ROLE_ADMIN', { page: 0, size: 50 });
  });

  it('goes back to the first page when switching to the disabled users', () => {
    component.page.set(3);

    component.toggleInactive();

    expect(userService.getInactiveUsers).toHaveBeenLastCalledWith('ROLE_ADMIN', { page: 0, size: 20 });
  });

  it('steps back when the page it was on no longer exists', () => {
    userService.getUsers.mockImplementation((_role: string, request: { page: number; size: number }) =>
      of(request.page > 0 ? { items: [], page: request.page, size: 20, totalElements: 20, totalPages: 1 } : paginate([admin])));

    component.goToPage(1);

    expect(component.page()).toBe(0);
    expect(component.users()).toEqual([admin]);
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

  it('does not offer the permanent deletion for administrators or in the active list', () => {
    expect(component.canPurge).toBe(false);
    expect(fixture.nativeElement.querySelector('.btn-eliminar-definitivo')).toBeNull();

    component.showingInactive.set(true);

    // En la lista de administradores deshabilitados tampoco: solo se eliminan clientes.
    expect(component.canPurge).toBe(false);
  });
});

describe('UserRoleList (permanent deletion of disabled customers)', () => {
  let component: UserRoleList;
  let fixture: ComponentFixture<UserRoleList>;
  let userService: {
    getUsers: ReturnType<typeof vi.fn>;
    getInactiveUsers: ReturnType<typeof vi.fn>;
    purgeUser: ReturnType<typeof vi.fn>;
    activateUser: ReturnType<typeof vi.fn>;
  };
  let modal: { confirm: ReturnType<typeof vi.fn> };

  const disabledCustomer: User = {
    id: 'cliente-1',
    email: 'cliente@test.com',
    name: 'Luis',
    lastName: 'Gómez',
    roles: ['ROLE_CUSTOMER'],
    active: false
  };

  const create = async () => {
    userService = {
      getUsers: vi.fn().mockReturnValue(of(paginate([]))),
      getInactiveUsers: vi.fn().mockReturnValue(of(paginate([disabledCustomer]))),
      purgeUser: vi.fn().mockReturnValue(of({ outcome: 'DELETED', message: 'La cuenta se eliminó definitivamente y su correo quedó disponible.' })),
      activateUser: vi.fn().mockReturnValue(of(void 0))
    };
    modal = { confirm: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [UserRoleList],
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: userService },
        { provide: ModalService, useValue: modal },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { role: 'ROLE_CUSTOMER' } } } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(UserRoleList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  };

  const showDisabled = async () => {
    component.toggleInactive();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('shows the permanent deletion only for disabled customers', async () => {
    await create();
    expect(fixture.nativeElement.querySelector('.btn-eliminar-definitivo')).toBeNull();

    await showDisabled();

    expect(fixture.nativeElement.querySelector('.btn-eliminar-definitivo')?.textContent)
      .toContain('Eliminar definitivamente');
    expect(fixture.nativeElement.querySelector('#btn-reactivar')).not.toBeNull();
  });

  it('asks for the exact email before deleting and explains what happens', async () => {
    await create();
    await showDisabled();

    await component.purgeUser(disabledCustomer);

    const options = modal.confirm.mock.calls[0][0];
    expect(options.requiredText).toBe('cliente@test.com');
    expect(options.variant).toBe('danger');
    expect(options.warning).toContain('anonimiza');
    expect(options.warning).toContain('No se puede deshacer');
  });

  it('calls the backend with the account email after the confirmation and reloads the list', async () => {
    await create();
    await showDisabled();

    await component.purgeUser(disabledCustomer);

    expect(userService.purgeUser).toHaveBeenCalledWith('cliente-1', 'cliente@test.com');
    expect(component.mensaje()).toBe('La cuenta se eliminó definitivamente y su correo quedó disponible.');
    expect(userService.getInactiveUsers).toHaveBeenCalledTimes(2);
  });

  it('shows the message of an anonymization (the customer had orders)', async () => {
    await create();
    await showDisabled();
    userService.purgeUser.mockReturnValue(of({ outcome: 'ANONYMIZED', message: 'La cuenta tiene pedidos: se anonimizó.' }));

    await component.purgeUser(disabledCustomer);

    expect(component.mensaje()).toBe('La cuenta tiene pedidos: se anonimizó.');
  });

  it('does nothing when the confirmation is cancelled', async () => {
    await create();
    await showDisabled();
    modal.confirm.mockResolvedValue(false);

    await component.purgeUser(disabledCustomer);

    expect(userService.purgeUser).not.toHaveBeenCalled();
  });

  it('shows the reason given by the backend when it rejects the deletion', async () => {
    await create();
    await showDisabled();
    userService.purgeUser.mockReturnValue(throwError(() => ({
      status: 409,
      error: 'La cuenta tiene pedidos o pagos pendientes de resolución. Resolvelos antes de eliminarla.'
    })));

    await component.purgeUser(disabledCustomer);

    expect(component.mensaje()).toContain('pendientes de resolución');
  });

  it('refuses to start the deletion from the active list', async () => {
    await create();

    await component.purgeUser(disabledCustomer);

    expect(modal.confirm).not.toHaveBeenCalled();
    expect(userService.purgeUser).not.toHaveBeenCalled();
  });
});

describe('UserRoleList (verification status of customers)', () => {
  let fixture: ComponentFixture<UserRoleList>;
  let component: UserRoleList;

  const customer = (id: string, verificationStatus: User['verificationStatus']): User => ({
    id,
    email: id + '@test.com',
    name: 'Cli',
    lastName: id,
    roles: ['ROLE_CUSTOMER'],
    active: true,
    verificationStatus
  });

  const create = async (users: User[], role: 'ROLE_CUSTOMER' | 'ROLE_ADMIN' = 'ROLE_CUSTOMER') => {
    await TestBed.configureTestingModule({
      imports: [UserRoleList],
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: { getUsers: () => of(paginate(users)), getInactiveUsers: () => of(paginate([])) } },
        { provide: ModalService, useValue: { confirm: vi.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { role } } } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(UserRoleList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const badges = () => Array.from(fixture.nativeElement.querySelectorAll('[data-testid="estado-verificacion"]'))
    .map(element => (element as HTMLElement).textContent?.trim());

  it('labels each customer as verified, pending or with an expired link', async () => {
    await create([customer('a', 'VERIFIED'), customer('b', 'PENDING'), customer('c', 'LINK_EXPIRED')]);

    expect(badges()).toEqual(['Verificado', 'Pendiente de verificación', 'Enlace vencido']);
  });

  it('uses a different style for each state so unconfirmed customers are not mistaken for verified ones', async () => {
    await create([customer('a', 'VERIFIED'), customer('b', 'PENDING'), customer('c', 'LINK_EXPIRED')]);

    const [verified, pending, expired] = Array.from(
      fixture.nativeElement.querySelectorAll('[data-testid="estado-verificacion"]')
    ) as HTMLElement[];

    expect(verified.classList.contains('estado-verificado')).toBe(true);
    expect(pending.classList.contains('estado-pendiente')).toBe(true);
    expect(expired.classList.contains('estado-vencido')).toBe(true);
    expect(pending.classList.contains('estado-verificado')).toBe(false);
    expect(expired.classList.contains('estado-verificado')).toBe(false);
  });

  it('explains the automatic deletion only for unconfirmed customers', async () => {
    await create([customer('a', 'VERIFIED'), customer('b', 'PENDING'), customer('c', 'LINK_EXPIRED')]);

    const warnings = fixture.nativeElement.querySelectorAll('.aviso-sin-verificar');
    expect(warnings.length).toBe(2);
    expect(warnings[0].textContent).toContain('7 días');
  });

  it('does not show the verification badge in the administrators section', async () => {
    await create([{ ...customer('x', 'VERIFIED'), roles: ['ROLE_ADMIN'] }], 'ROLE_ADMIN');

    expect(badges()).toEqual([]);
  });

  it('classifies unconfirmed customers for the buttons and labels', async () => {
    await create([]);

    expect(component.isUnverified(customer('a', 'PENDING'))).toBe(true);
    expect(component.isUnverified(customer('b', 'LINK_EXPIRED'))).toBe(true);
    expect(component.isUnverified(customer('c', 'VERIFIED'))).toBe(false);
    expect(component.statusLabel(customer('d', undefined))).toBe('');
  });
});
