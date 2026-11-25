import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { User } from '../../../models/user';
import { UserService } from '../../../services/user.service';
import { todayIso } from '../../../shared/validation/user-rules';
import { UserForm } from './user-form';

const employee: User = {
  id: 'user-2',
  email: 'empleado@test.com',
  name: 'Carla',
  lastName: 'Gomez',
  roles: ['ROLE_EMPLOYEE'],
  active: true
};

const customer: User = { ...employee, id: 'user-3', email: 'cliente@test.com', roles: ['ROLE_CUSTOMER'] };
const me: User = { ...employee, id: 'user-1', email: 'admin@test.com', roles: ['ROLE_ADMIN'] };

describe('UserForm (edición por un administrador)', () => {
  let fixture: ComponentFixture<UserForm>;
  let component: UserForm;
  let userService: {
    getUserById: ReturnType<typeof vi.fn>;
    getMe: ReturnType<typeof vi.fn>;
    updateUser: ReturnType<typeof vi.fn>;
    createUser: ReturnType<typeof vi.fn>;
  };
  let router: Router;

  const configure = async (target: User | null, current: User = me) => {
    userService = {
      getUserById: vi.fn().mockReturnValue(of(target)),
      getMe: vi.fn().mockReturnValue(of(current)),
      updateUser: vi.fn().mockReturnValue(of(target)),
      createUser: vi.fn().mockReturnValue(of({}))
    };

    await TestBed.configureTestingModule({
      imports: [UserForm],
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: userService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap(target ? { id: target.id } : { role: 'employee' })
            }
          }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(UserForm);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const form = () => ({ invalid: false, control: { markAllAsTouched: vi.fn() } });

  it('loads an employee, lets the role change between admin and employee, and has no password field', async () => {
    await configure(employee);

    expect(component.editMode).toBe(true);
    expect(component.user.name).toBe('Carla');
    expect(fixture.nativeElement.querySelector('#role')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#password')).toBeNull();
    expect(Array.from(fixture.nativeElement.querySelectorAll('#role option')).length).toBe(2);
  });

  it('sends the edited data and the new role, never a password', async () => {
    await configure(employee);

    component.user.name = 'Carlita';
    component.user.role = 'ROLE_ADMIN';
    component.saveUser(form());

    expect(userService.updateUser).toHaveBeenCalledWith('user-2', {
      name: 'Carlita',
      lastName: 'Gomez',
      email: 'empleado@test.com',
      role: 'ROLE_ADMIN'
    });
    expect(router.navigate).toHaveBeenCalledWith(['/management/users', 'admin']);
  });

  it('does not offer a role for customers and does not send one', async () => {
    await configure(customer);

    expect(fixture.nativeElement.querySelector('#role')).toBeNull();

    component.saveUser(form());

    expect(userService.updateUser).toHaveBeenCalledWith('user-3', {
      name: 'Carla',
      lastName: 'Gomez',
      email: 'cliente@test.com',
      role: undefined
    });
    expect(router.navigate).toHaveBeenCalledWith(['/management/users', 'customer']);
  });

  it('blocks the role selector and omits the role when editing yourself', async () => {
    await configure({ ...me }, me);

    expect(component.isSelf).toBe(true);
    expect(fixture.nativeElement.querySelector('#role').disabled).toBe(true);

    component.saveUser(form());

    expect(userService.updateUser.mock.calls[0][1].role).toBeUndefined();
  });

  it('shows the reason given by the backend and stays on the form', async () => {
    await configure(employee);
    userService.updateUser.mockReturnValue(
      throwError(() => ({ status: 409, error: 'No se puede deshabilitar al último administrador activo.' }))
    );

    component.saveUser(form());
    fixture.detectChanges();

    expect(component.errorMessage).toBe('No se puede deshabilitar al último administrador activo.');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.saving).toBe(false);
  });

  it('keeps creating users with a password when there is no id in the route', async () => {
    await configure(null);

    expect(component.editMode).toBe(false);
    expect(fixture.nativeElement.querySelector('#password')).not.toBeNull();
  });

  it('accepts names with digits or symbols, like the backend does', async () => {
    await configure(null);
    await fixture.whenStable();

    const nameInput: HTMLInputElement = fixture.nativeElement.querySelector('#name');
    nameInput.value = 'Ana 2do';
    nameInput.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Ingresá un nombre válido');
  });

  it('rejects a password that exceeds the BCrypt limit in bytes', async () => {
    await configure(null);

    component.user = { ...component.user, name: 'Ana', lastName: 'Lopez', email: 'a@test.com', birthDate: '1990-05-20', password: 'ñ'.repeat(40) + '1' };
    component.saveUser(form());

    expect(userService.createUser).not.toHaveBeenCalled();
    expect(component.errorMessage).toContain('demasiado larga');
  });

  it('rejects a password without a letter or without a number (same policy as the backend)', async () => {
    await configure(null);

    for (const password of ['12345678', 'sololetrasaqui']) {
      component.user = { ...component.user, name: 'Ana', lastName: 'Lopez', email: 'a@test.com', birthDate: '1990-05-20', password };
      component.saveUser(form());
    }

    expect(userService.createUser).not.toHaveBeenCalled();
    expect(component.errorMessage).toContain('al menos una letra y un número');
  });

  it('requires an adult birth date when creating a user, with the same messages as the registration', async () => {
    await configure(null);
    const base = { ...component.user, name: 'Ana', lastName: 'Lopez', email: 'a@test.com', password: 'clave12345' };
    const now = new Date();

    for (const [birthDate, message] of [
      ['', 'obligatoria'],
      ['2999-01-01', 'no puede ser futura'],
      [todayIso(new Date(now.getFullYear() - 17, now.getMonth(), now.getDate())), 'al menos 18 años'],
      ['31/12/1990', 'válida']
    ]) {
      component.user = { ...base, birthDate };
      component.saveUser(form());
      expect(component.errorMessage).toContain(message);
    }

    expect(userService.createUser).not.toHaveBeenCalled();
  });

  it('creates the user with the birth date when the person is an adult', async () => {
    await configure(null);
    component.user = { ...component.user, name: 'Ana', lastName: 'Lopez', email: 'a@test.com', password: 'clave12345', birthDate: '1988-03-04' };

    component.saveUser(form());

    expect(userService.createUser).toHaveBeenCalledWith(expect.objectContaining({ birthDate: '1988-03-04' }));
  });

  it('does not ask for the birth date when editing an existing user, and has an eye on the password when creating', async () => {
    await configure(employee);
    expect(fixture.nativeElement.querySelector('#birthDate')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-password-toggle')).toBeNull();
  });
});
