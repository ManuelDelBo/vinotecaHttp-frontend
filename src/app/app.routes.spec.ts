import { routes } from './app.routes';

const paths = (list: typeof routes, prefix = ''): string[] =>
  list.flatMap(route => {
    const full = [prefix, route.path].filter(Boolean).join('/');

    return [full, ...paths(route.children ?? [], full)];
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
