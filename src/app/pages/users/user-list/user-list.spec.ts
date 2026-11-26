import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { UserSummary } from '../../../models/user';
import { UserService } from '../../../services/user.service';
import { UserList } from './user-list';

describe('UserList', () => {
  let fixture: ComponentFixture<UserList>;
  let component: UserList;
  let userService: { getSummary: ReturnType<typeof vi.fn>; getUsers: ReturnType<typeof vi.fn> };

  const configure = async (summary: UserSummary | Error) => {
    userService = {
      getSummary: vi.fn().mockReturnValue(summary instanceof Error ? throwError(() => summary) : of(summary)),
      getUsers: vi.fn()
    };

    await TestBed.configureTestingModule({
      imports: [UserList],
      providers: [provideRouter([]), { provide: UserService, useValue: userService }]
    }).compileComponents();

    fixture = TestBed.createComponent(UserList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const summary = (overrides: Partial<UserSummary> = {}): UserSummary => ({
    administrators: 1,
    employees: 2,
    verifiedCustomers: 3,
    pendingCustomers: 0,
    expiredCustomers: 0,
    ...overrides
  });

  it('shows the totals calculated by the backend', async () => {
    await configure(summary());

    expect(component.adminCount()).toBe(1);
    expect(component.employeeCount()).toBe(2);
    expect(component.customerCount()).toBe(3);
  });

  it('does not derive anything from the user list: the totals come only from the summary endpoint', async () => {
    await configure(summary());

    expect(userService.getSummary).toHaveBeenCalledTimes(1);
    expect(userService.getUsers).not.toHaveBeenCalled();
  });

  it('the Customers card shows only the verified customers; pending and expired are NOT added to it', async () => {
    await configure(summary({ verifiedCustomers: 3, pendingCustomers: 4, expiredCustomers: 5 }));

    expect(component.customerCount()).toBe(3);
    expect(fixture.nativeElement.querySelector('[data-testid="clientes-verificados"]').textContent.trim()).toBe('3');
    expect(fixture.nativeElement.textContent).toContain('Clientes verificados');
  });

  it('reports the unconfirmed customers apart from the total', async () => {
    await configure(summary({ verifiedCustomers: 3, pendingCustomers: 4, expiredCustomers: 5 }));

    const detail = fixture.nativeElement.querySelector('[data-testid="clientes-sin-verificar"]').textContent;
    expect(detail).toContain('4 pendientes');
    expect(detail).toContain('5 con enlace vencido');
    expect(detail).toContain('no incluidos');
  });

  it('does not show the unconfirmed detail when there are none', async () => {
    await configure(summary());

    expect(fixture.nativeElement.querySelector('[data-testid="clientes-sin-verificar"]')).toBeNull();
  });

  it('keeps showing the administrator and employee totals as before', async () => {
    await configure(summary({ administrators: 7, employees: 9, pendingCustomers: 2 }));

    const counts = Array.from(fixture.nativeElement.querySelectorAll('.cantidad'))
      .map(element => (element as HTMLElement).textContent?.trim());
    expect(counts).toEqual(['7', '9', '3']);
  });

  it('tells the user when the totals cannot be loaded', async () => {
    await configure(new Error('boom'));

    expect(component.loadFailed()).toBe(true);
    expect(fixture.nativeElement.querySelector('#error-resumen')).not.toBeNull();
  });
});
