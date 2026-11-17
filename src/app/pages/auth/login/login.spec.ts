import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AuthService } from '../../../services/auth.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { Login } from './login';

@Component({ template: '' })
class BlankPage {}

const fakeToken = (roles: string[]) => {
  const payload = { exp: Math.floor(Date.now() / 1000) + 3600, roles };

  return `header.${btoa(JSON.stringify(payload))}.signature`;
};

describe('Login', () => {
  const loginUrl = 'http://localhost:8081/api/auth/login';

  let component: Login;
  let element: HTMLElement;
  let http: HttpTestingController;
  let router: Router;
  let modal: { error: ReturnType<typeof vi.fn> };

  const configure = async (url = '/login') => {
    localStorage.clear();
    modal = { error: vi.fn() };

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: Login },
          { path: 'register', component: BlankPage },
          { path: 'checkout', component: BlankPage },
          { path: '', component: BlankPage }
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ModalService, useValue: modal }
      ]
    }).compileComponents();

    const harness = await RouterTestingHarness.create(url);
    component = harness.routeDebugElement!.componentInstance as Login;
    element = harness.routeNativeElement as HTMLElement;
    harness.detectChanges();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl');
  };

  const submit = (token: string) => {
    component.loginForm.setValue({ username: 'ana@test.com', password: '12345678' });
    component.onSubmit();
    http.expectOne(loginUrl).flush({ token });
  };

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('should create', async () => {
    await configure();

    expect(component).toBeTruthy();
  });

  it('does not call the backend with a blank username', async () => {
    await configure();
    component.loginForm.setValue({ username: '   ', password: '12345678' });

    component.onSubmit();

    http.expectNone(loginUrl);
  });

  it('starts the session and goes to the home page by default', async () => {
    await configure();

    submit(fakeToken(['ROLE_CUSTOMER']));

    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(true);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('goes back to the page the user wanted to visit', async () => {
    await configure('/login?returnUrl=%2Fcheckout');

    submit(fakeToken(['ROLE_CUSTOMER']));

    expect(router.navigateByUrl).toHaveBeenCalledWith('/checkout');
  });

  it('ignores a return url that points outside the application', async () => {
    await configure('/login?returnUrl=https:%2F%2Fevil.example.com');

    submit(fakeToken(['ROLE_CUSTOMER']));

    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('keeps the return url in the link to the registration page', async () => {
    await configure('/login?returnUrl=%2Fcheckout');

    const link = Array.from(element.querySelectorAll('a'))
      .find(anchor => anchor.textContent?.includes('Registrate')) as HTMLAnchorElement;

    expect(link.getAttribute('href')).toBe('/register?returnUrl=%2Fcheckout');
  });

  it('tells the user when the previous session ended', async () => {
    await configure('/login?returnUrl=%2Forders&sessionExpired=1');

    expect(component.sessionExpired).toBe(true);
    expect(element.querySelector('.session-notice')?.textContent).toContain('Tu sesión terminó');

    // Después de ingresar vuelve a la página en la que estaba.
    submit(fakeToken(['ROLE_CUSTOMER']));

    expect(router.navigateByUrl).toHaveBeenCalledWith('/orders');
  });

  it('does not show the session notice on a normal visit', async () => {
    await configure();

    expect(element.querySelector('.session-notice')).toBeNull();
  });

  it('shows the waiting time when the login is blocked by too many attempts', async () => {
    await configure();
    component.loginForm.setValue({ username: 'ana@test.com', password: '12345678' });

    component.onSubmit();
    http.expectOne(loginUrl).flush(
      'Demasiados intentos fallidos. Probá de nuevo en 15 minuto(s).',
      { status: 429, statusText: 'Too Many Requests' }
    );

    expect(modal.error).toHaveBeenCalledWith(
      'Demasiados intentos',
      'Demasiados intentos fallidos. Probá de nuevo en 15 minuto(s).'
    );
    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
  });

  it('explains a 400 from the backend without blaming the server', async () => {
    await configure();
    component.loginForm.setValue({ username: 'ana@test.com', password: '12345678' });

    component.onSubmit();
    http.expectOne(loginUrl).flush({ username: 'Username is required' }, { status: 400, statusText: 'Bad Request' });

    expect(modal.error).toHaveBeenCalledWith(
      'No pudimos iniciar sesión',
      expect.stringContaining('Completá tu usuario y tu contraseña')
    );
  });

  it('hides the password recovery link until emails can really be sent', async () => {
    await configure();

    expect(component.passwordRecoveryEnabled).toBe(false);
    expect(element.querySelector('a[href="/forgot-password"]')).toBeNull();
    expect(element.textContent).not.toContain('Olvidaste tu contraseña');
  });
});
