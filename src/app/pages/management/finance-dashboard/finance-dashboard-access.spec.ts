import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { routes } from '../../../app.routes';
import { ManagementHome } from '../management-home/management-home';

const token = (roles: string[]) =>
  `x.${btoa(JSON.stringify({ sub: 'u', exp: Math.floor(Date.now() / 1000) + 600, roles }))}.y`;

const ADMIN = ['ROLE_ADMIN', 'STATS_READ', 'PROFITABILITY_READ'];
const EMPLOYEE = ['ROLE_EMPLOYEE', 'STATS_READ', 'COST_READ'];

describe('Finance dashboard access', () => {
  const setUp = (roles: string[] | null) => {
    localStorage.clear();
    if (roles) {
      localStorage.setItem('token', token(roles));
    }
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()]
    });
  };

  const visit = async (roles: string[] | null) => {
    setUp(roles);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/management/finance-panel');

    return router.url;
  };

  afterEach(() => localStorage.clear());

  // La primera carga diferida del panel puede pasar los 5 s con toda la suite en paralelo.
  it('opens for an administrator', async () => {
    expect(await visit(ADMIN)).toBe('/management/finance-panel');
  }, 15_000);

  it('rejects an employee', async () => {
    expect(await visit(EMPLOYEE)).toBe('/management');
  });

  it('sends a customer home, even with the permission', async () => {
    expect(await visit(['ROLE_CUSTOMER', 'PROFITABILITY_READ'])).toBe('/');
  });

  it('asks for a session first', async () => {
    expect(await visit(null)).toContain('/login');
  });

  it.each([
    ['administrator', ADMIN, true],
    ['employee', EMPLOYEE, false]
  ])('offers the cards that fit an %s', async (_name, roles, finance) => {
    setUp(roles);
    const fixture = TestBed.createComponent(ManagementHome);
    fixture.detectChanges();
    await fixture.whenStable();
    const content = fixture.nativeElement.textContent as string;

    expect(content).toContain('Panel del empleado');
    expect(content.includes('Panel administrador')).toBe(finance);
  });
});
