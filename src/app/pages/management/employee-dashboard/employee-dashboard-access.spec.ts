import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { routes } from '../../../app.routes';
import { ManagementHome } from '../management-home/management-home';

const token = (roles: string[]) =>
  `x.${btoa(JSON.stringify({ sub: 'u', exp: Math.floor(Date.now() / 1000) + 600, roles }))}.y`;

describe('Employee dashboard access', () => {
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
    await router.navigateByUrl('/management/panel');

    return router.url;
  };

  afterEach(() => localStorage.clear());

  // La primera carga diferida del panel puede pasar los 5 s con toda la suite en paralelo.
  it.each([
    ['employee', ['ROLE_EMPLOYEE', 'STATS_READ']],
    ['administrator', ['ROLE_ADMIN', 'STATS_READ', 'PROFITABILITY_READ']]
  ])('opens for an %s', async (_name, roles) => {
    expect(await visit(roles)).toBe('/management/panel');
  }, 15_000);

  it('sends a customer home, even with the permission', async () => {
    expect(await visit(['ROLE_CUSTOMER', 'STATS_READ'])).toBe('/');
  });

  it('asks for a session first', async () => {
    expect(await visit(null)).toContain('/login');
  });

  it('keeps staff without STATS_READ in the management home', async () => {
    expect(await visit(['ROLE_EMPLOYEE'])).toBe('/management');
  });

  it.each([[true], [false]])('shows the card only with STATS_READ (%s)', async allowed => {
    setUp(['ROLE_EMPLOYEE', ...(allowed ? ['STATS_READ'] : [])]);
    const fixture = TestBed.createComponent(ManagementHome);
    fixture.detectChanges();
    await fixture.whenStable();

    expect((fixture.nativeElement.textContent as string).includes('Panel del empleado')).toBe(allowed);
  });
});
