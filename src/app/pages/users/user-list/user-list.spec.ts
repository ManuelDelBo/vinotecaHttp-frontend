import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { User } from '../../../models/user';
import { UserService } from '../../../services/user.service';
import { UserList } from './user-list';

const user = (id: string, roles: User['roles']): User => ({
  id, email: id + '@test.com', name: 'N', lastName: 'L', roles, active: true
});

describe('UserList', () => {
  let fixture: ComponentFixture<UserList>;
  let component: UserList;

  const configure = async (users: User[]) => {
    await TestBed.configureTestingModule({
      imports: [UserList],
      providers: [provideRouter([]), { provide: UserService, useValue: { getUsers: () => of(users) } }]
    }).compileComponents();

    fixture = TestBed.createComponent(UserList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  };

  it('counts users by role', async () => {
    await configure([
      user('a', ['ROLE_ADMIN']),
      user('e1', ['ROLE_EMPLOYEE']),
      user('e2', ['ROLE_EMPLOYEE']),
      user('c1', ['ROLE_CUSTOMER']),
      user('c2', ['ROLE_CUSTOMER']),
      user('c3', ['ROLE_CUSTOMER'])
    ]);

    expect(component.adminCount()).toBe(1);
    expect(component.employeeCount()).toBe(2);
    expect(component.customerCount()).toBe(3);
  });

  it('counts a user without roles in no section instead of failing', async () => {
    await configure([user('x', [])]);

    expect(component.users().length).toBe(1);
    expect(component.adminCount() + component.employeeCount() + component.customerCount()).toBe(0);
  });
});
