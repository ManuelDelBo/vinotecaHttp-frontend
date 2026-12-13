import { Routes } from '@angular/router';

import { adminGuard } from './guards/admin-guard';
import { managementGuard, managementMatchGuard } from './guards/management-guard';
import { permissionGuard } from './guards/permission-guard';
import { routes } from './app.routes';
import { MANAGEMENT_ROUTES } from './management.routes';

/** Las rutas de gestión viven en `management.routes.ts` (se cargan bajo demanda): para el recorrido se las cuelga de «management». */
const childrenOf = (route: Routes[number]): Routes =>
  route.children ?? (route.path === 'management' ? MANAGEMENT_ROUTES : []);

const paths = (list: Routes, prefix = ''): string[] =>
  list.flatMap(route => {
    const full = [prefix, route.path].filter(Boolean).join('/');

    return [full, ...paths(childrenOf(route), full)];
  });

describe('app routes', () => {
  const all = paths(routes);

  it.each([
    'management/stock-movements/new',
    'management/users/:id/orders',
    'management/notifications'
  ])('no longer exposes the empty screen %s', path => {
    expect(all).not.toContain(path);
  });

  it('exposes password recovery and user edition', () => {
    expect(all).toContain('forgot-password');
    expect(all).toContain('reset-password');
    expect(all).toContain('management/users/:id/edit');
  });

  it('lets signed-in users use the password recovery (no guest-only guard): from the profile and from the emailed link', () => {
    for (const path of ['forgot-password', 'reset-password']) {
      const route = routes.find(candidate => candidate.path === path);

      expect(route).toBeDefined();
      expect(route?.canActivate ?? []).toHaveLength(0);
    }
  });

  it('keeps login and registration for visitors only', () => {
    for (const path of ['login', 'register']) {
      const route = routes.find(candidate => candidate.path === path);

      expect(route?.canActivate?.length).toBeGreaterThan(0);
    }
  });
});

describe('management area (lazy loaded)', () => {
  const management = routes.find(route => route.path === 'management');
  const child = (path: string) => MANAGEMENT_ROUTES.find(candidate => candidate.path === path);

  /** Todas las rutas de gestión que existían antes de cargarlas bajo demanda, más las de campañas y promociones. */
  const EXPECTED_PATHS = [
    '', 'panel', 'finance-panel', 'payment-management', 'transfer-settings', 'products', 'products/new', 'products/:id', 'products/:id/edit',
    'categories', 'categories/new', 'categories/:id/edit',
    'brands', 'brands/new', 'brands/:id/edit',
    'suppliers', 'suppliers/new', 'suppliers/:id/edit',
    'stock-movements', 'stock-movements/receipt',
    'campaigns', 'campaigns/new', 'campaigns/:id/edit', 'campaigns/:id',
    'promotions', 'promotions/new', 'promotions/:id', 'promotions/:id/edit',
    'users', 'users/admin', 'users/employee', 'users/customer', 'users/:role/new', 'users/:id/edit',
    'orders', 'orders/:id',
    'payments', 'payments/:id'
  ];

  it('loads the whole area on demand, behind the management guards', () => {
    expect(management).toBeDefined();
    expect(management?.loadChildren).toBeTypeOf('function');
    expect(management?.children).toBeUndefined();
    // canMatch decide el acceso ANTES de descargar el área; canActivate conserva la regla de siempre.
    expect(management?.canMatch).toEqual([managementMatchGuard]);
    expect(management?.canActivate).toEqual([managementGuard]);
  });

  it('keeps every route that existed, in the same order', () => {
    expect(MANAGEMENT_ROUTES.map(route => route.path)).toEqual(EXPECTED_PATHS);
  });

  it.each(['payments', 'payments/:id'])('%s redirects to the payment management screen', path => {
    expect(child(path)?.redirectTo).toBe('/management/payment-management');
    expect(child(path)?.loadComponent).toBeUndefined();
  });

  it('loads each management-only screen on demand, and the ones shared with the store from the initial bundle', () => {
    const shared = ['products', 'products/:id', 'orders', 'orders/:id'];

    for (const route of MANAGEMENT_ROUTES.filter(candidate => !candidate.redirectTo)) {
      if (shared.includes(route.path ?? '')) {
        expect(route.component, route.path).toBeDefined();
        expect(route.loadComponent, route.path).toBeUndefined();
      } else {
        expect(route.loadComponent, route.path).toBeTypeOf('function');
        expect(route.component, route.path).toBeUndefined();
      }
    }
  });

  it.each([
    'users', 'users/admin', 'users/employee', 'users/customer', 'users/:role/new', 'users/:id/edit'
  ])('%s still requires the ADMIN role', path => {
    expect(child(path)?.canActivate).toEqual([adminGuard]);
  });

  it.each([
    ['users/admin', 'ROLE_ADMIN'],
    ['users/employee', 'ROLE_EMPLOYEE'],
    ['users/customer', 'ROLE_CUSTOMER']
  ])('%s still passes its role to the screen', (path, role) => {
    expect(child(path)?.data).toEqual({ role });
  });

  it.each([
    'products', 'products/new', 'products/:id', 'products/:id/edit', 'categories', 'brands', 'suppliers',
    'stock-movements', 'orders', 'orders/:id', ''
  ])('%s has no extra guard (management role only, as before)', path => {
    expect(child(path)?.canActivate ?? []).toHaveLength(0);
  });

  it.each(['stock-movements/receipt'])('%s is open to every member of the staff', path => {
    expect(child(path)?.canActivate).toBeUndefined();
  });

  it('keeps the root of the area as the management home', () => {
    expect(child('')?.pathMatch).toBe('full');
  });

  it('keeps the public routes outside the lazy area', () => {
    for (const path of ['', 'home', 'login', 'products', 'products/:id', 'cart', 'checkout', 'orders', 'orders/:id', 'profile']) {
      const route = routes.find(candidate => candidate.path === path);

      expect(route, path).toBeDefined();
      expect(route?.loadChildren, path).toBeUndefined();
    }
  });
});

describe('Mercado Pago return route', () => {
  it('is a single customer-only route', () => {
    const matches = routes.filter(route => route.path?.startsWith('pagos/mercadopago'));

    expect(matches.map(route => route.path)).toEqual(['pagos/mercadopago/retorno']);
    expect(matches[0].canActivate?.length).toBeGreaterThan(0);
  });
});

describe('campaign and promotion routes', () => {
  const child = (path: string) => MANAGEMENT_ROUTES.find(candidate => candidate.path === path);

  it.each([
    ['campaigns', 'CAMPAIGN_LIST'],
    ['campaigns/new', 'CAMPAIGN_CREATE'],
    ['campaigns/:id/edit', 'CAMPAIGN_UPDATE'],
    ['campaigns/:id', 'CAMPAIGN_READ'],
    ['promotions', 'PROMOTION_LIST'],
    ['promotions/new', 'PROMOTION_CREATE'],
    ['promotions/:id', 'PROMOTION_READ'],
    ['promotions/:id/edit', 'PROMOTION_UPDATE']
  ])('%s is opened by the permission %s, not by role', (path, permission) => {
    const route = child(path);

    expect(route).toBeDefined();
    expect(route?.canActivate).toContain(permissionGuard);
    expect(route?.data?.['permissions']).toEqual([permission]);
  });

  it('lists "new" before ":id" so that it is not taken for an id', () => {
    const order = MANAGEMENT_ROUTES.map(route => route.path);

    expect(order.indexOf('campaigns/new')).toBeLessThan(order.indexOf('campaigns/:id'));
    expect(order.indexOf('promotions/new')).toBeLessThan(order.indexOf('promotions/:id'));
    expect(order.indexOf('promotions/new')).toBeLessThan(order.indexOf('promotions/:id/edit'));
  });
});
