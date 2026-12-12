import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { signal } from '@angular/core';

import { AuthService } from '../../services/auth.service';
import { OffersService } from '../../services/offers.service';
import { CatalogSearchService } from '../../services/catalog-search.service';
import { PublicCampaign } from '../../models/offers';
import { CartService } from '../../services/cart.service';
import { ThemeService } from '../../services/theme.service';
import { PaymentManagementService } from '../../services/payment-management.service';
import { CustomerNotificationService } from '../../services/customer-notification.service';
import { Header } from './header';

describe('Header', () => {
  let fixture: ComponentFixture<Header>;
  let authService: {
    loggedIn$: Observable<boolean>;
    isLoggedIn: ReturnType<typeof vi.fn>;
    hasRole: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };
  let router: Router;
  let cartUnits: ReturnType<typeof signal<number>>;
  let campaigns: ReturnType<typeof signal<PublicCampaign[]>>;
  let offers: { load: ReturnType<typeof vi.fn>; headerCampaigns: ReturnType<typeof campaigns.asReadonly> };

  const configure = async (roles: string[], loggedIn: boolean, units = 0, permissions: string[] = []) => {
    cartUnits = signal(units);
    campaigns = signal<PublicCampaign[]>([]);
    offers = { load: vi.fn().mockReturnValue(of(undefined)), headerCampaigns: campaigns.asReadonly() };
    authService = {
      loggedIn$: of(loggedIn),
      isLoggedIn: vi.fn().mockReturnValue(loggedIn),
      hasRole: vi.fn().mockImplementation((role: string) => roles.includes(role)),
      hasPermission: vi.fn().mockImplementation((permission: string) => permissions.includes(permission)),
      logout: vi.fn()
    } as typeof authService;

    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        // Cualquier dirección existe: los enlaces del menú se pueden recorrer sin errores de ruta.
        provideRouter([{ path: '**', children: [] }]),
        { provide: AuthService, useValue: authService },
        { provide: CartService, useValue: { unitCount: cartUnits.asReadonly() } },
        { provide: OffersService, useValue: offers },
        { provide: PaymentManagementService, useValue: { bell: () => of(null), changed: of() } },
        { provide: CustomerNotificationService, useValue: { mine: () => of(null), changed: of() } },
        // La lupa se prueba en su propio spec: acá solo importa que esté.
        { provide: CatalogSearchService, useValue: { searchAll: () => of(null) } },
        {
          provide: ThemeService,
          useValue: {
            theme: signal('light'),
            toggleTheme: vi.fn()
          }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(Header);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('should show a visible login button and registration link for guests', async () => {
    await configure([], false);

    const element = fixture.nativeElement as HTMLElement;
    const loginLink = element.querySelector('.login-link') as HTMLAnchorElement;

    // El invitado también ve el carrito (carrito de invitado), con su contador.
    expect(element.querySelector('.cart-link')).not.toBeNull();
    expect(element.querySelector('.profile-toggle')).toBeNull();
    expect(loginLink).not.toBeNull();
    expect(loginLink.textContent).toContain('Iniciar sesión');
    expect(loginLink.getAttribute('href')).toBe('/login');
    expect(element.textContent).toContain('Registrarse');
  });

  it('should not show the guest login button when the session is active', async () => {
    await configure(['ROLE_CUSTOMER'], true);

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.login-link')).toBeNull();
    expect(element.querySelector('.profile-toggle')).not.toBeNull();
  });

  it('should show the cart icon for customers', async () => {
    await configure(['ROLE_CUSTOMER'], true);

    const element = fixture.nativeElement as HTMLElement;
    const cart = element.querySelector('.cart-link');

    expect(cart).not.toBeNull();
    expect(cart?.getAttribute('aria-label')).toBe('Mi carrito');
  });

  it('shows the notification bell only to staff who can confirm payments', async () => {
    const cases: [string[], boolean, string[], boolean][] = [
      [[], false, [], false],
      [['ROLE_CUSTOMER'], true, ['PAYMENT_CONFIRM'], false],
      [['ROLE_EMPLOYEE'], true, [], false],
      [['ROLE_EMPLOYEE'], true, ['PAYMENT_CONFIRM'], true],
      [['ROLE_ADMIN'], true, ['PAYMENT_CONFIRM'], true]
    ];

    for (const [roles, loggedIn, permissions, visible] of cases) {
      TestBed.resetTestingModule();
      await configure(roles, loggedIn, 0, permissions);
      expect(!!(fixture.nativeElement as HTMLElement).querySelector('app-payment-bell')).toBe(visible);
    }
  });

  it('shows the customer bell only to a signed-in customer, never next to the staff one', async () => {
    const cases: [string[], boolean, boolean][] = [
      [[], false, false],
      [['ROLE_CUSTOMER'], true, true],
      [['ROLE_EMPLOYEE'], true, false],
      [['ROLE_ADMIN'], true, false]
    ];

    for (const [roles, loggedIn, visible] of cases) {
      TestBed.resetTestingModule();
      await configure(roles, loggedIn);
      expect(!!(fixture.nativeElement as HTMLElement).querySelector('app-customer-bell')).toBe(visible);
    }
  });

  describe('cart counter', () => {
    const badge = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="cart-count"]');
    const link = () => (fixture.nativeElement as HTMLElement).querySelector('.cart-link') as HTMLElement;

    it('is hidden while the cart is empty', async () => {
      await configure(['ROLE_CUSTOMER'], true, 0);

      expect(badge()).toBeNull();
      expect(link().getAttribute('aria-label')).toBe('Mi carrito');
    });

    it('shows the total number of units, not the number of different products', async () => {
      await configure(['ROLE_CUSTOMER'], true, 7);

      expect(badge()?.textContent?.trim()).toBe('7');
      expect(link().getAttribute('aria-label')).toBe('Mi carrito, 7 unidades');
      expect(link().getAttribute('title')).toBe('Mi carrito, 7 unidades');
    });

    it('also shows the units of a guest cart (no session)', async () => {
      await configure([], false, 4);

      expect(badge()?.textContent?.trim()).toBe('4');
      expect(link().getAttribute('aria-label')).toBe('Mi carrito, 4 unidades');
    });

    it('uses the singular for a single unit', async () => {
      await configure(['ROLE_CUSTOMER'], true, 1);

      expect(link().getAttribute('aria-label')).toBe('Mi carrito, 1 unidad');
    });

    it('updates by itself when the cart changes (add, edit, remove, clear)', async () => {
      await configure(['ROLE_CUSTOMER'], true, 2);
      expect(badge()?.textContent?.trim()).toBe('2');

      cartUnits.set(5);
      fixture.detectChanges();
      expect(badge()?.textContent?.trim()).toBe('5');

      cartUnits.set(0);
      fixture.detectChanges();
      expect(badge()).toBeNull();
    });

    it('caps the visible number at 99+', async () => {
      await configure(['ROLE_CUSTOMER'], true, 100);

      expect(badge()?.textContent?.trim()).toBe('99+');
      expect(link().getAttribute('aria-label')).toBe('Mi carrito, 100 unidades');
    });

    it('is not drawn for staff, who do not buy', async () => {
      await configure(['ROLE_ADMIN'], true, 3);

      expect(badge()).toBeNull();
    });
  });

  it('should open the profile menu with the customer options', async () => {
    await configure(['ROLE_CUSTOMER'], true);

    const element = fixture.nativeElement as HTMLElement;
    const toggle = element.querySelector('.profile-toggle') as HTMLButtonElement;

    expect(toggle.getAttribute('aria-haspopup')).toBe('menu');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const dropdown = element.querySelector('.profile-dropdown');
    expect(dropdown).not.toBeNull();
    expect(dropdown?.textContent).toContain('Mi perfil');
    expect(dropdown?.textContent).toContain('Mis pedidos');
    expect(dropdown?.textContent).toContain('Editar perfil');
    expect(dropdown?.textContent).toContain('Salir');
  });

  it('should hide customer-only options for staff', async () => {
    await configure(['ROLE_ADMIN'], true);

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.cart-link')).toBeNull();

    (element.querySelector('.profile-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();

    const dropdown = element.querySelector('.profile-dropdown');
    expect(dropdown?.textContent).toContain('Mi perfil');
    expect(dropdown?.textContent).not.toContain('Mis pedidos');
    expect(dropdown?.textContent).not.toContain('Editar perfil');
    expect(element.textContent).toContain('Gestión interna');
  });

  it('should ask for confirmation before logging out', async () => {
    await configure(['ROLE_CUSTOMER'], true);

    const element = fixture.nativeElement as HTMLElement;
    (element.querySelector('.profile-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();

    const logout = Array.from(
      element.querySelectorAll<HTMLButtonElement>('.dropdown-logout')
    )[0];

    logout.click();
    fixture.detectChanges();

    expect(element.querySelector('app-confirm-dialog')).not.toBeNull();
    expect(authService.logout).not.toHaveBeenCalled();

    const confirmButton = element.querySelector(
      'app-confirm-dialog .btn-confirm'
    ) as HTMLButtonElement;

    confirmButton.click();
    fixture.detectChanges();

    expect(authService.logout).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  describe('Ofertas menu', () => {
    const campaign = (n: number, overrides: Partial<PublicCampaign> = {}): PublicCampaign => ({
      id: 'c' + n, name: 'Campaña ' + n, description: null, slug: 'campana-' + n,
      coverImageUrl: 'http://localhost:8080/uploads/campaigns/' + n + '.jpg',
      startAt: '2026-12-01T00:00:00', endAt: '2026-12-31T23:59:00', promotionCount: 1, promotions: [], ...overrides
    });

    const element = () => fixture.nativeElement as HTMLElement;
    const toggle = () => element().querySelector<HTMLButtonElement>('.offers-toggle')!;
    const dropdown = () => element().querySelector<HTMLElement>('#offers-dropdown');
    const menu = () => element().querySelector<HTMLElement>('.offers-menu')!;
    const links = () => Array.from(element().querySelectorAll<HTMLAnchorElement>('#offers-dropdown a'));
    const refresh = () => fixture.detectChanges();

    const open = () => {
      toggle().click();
      refresh();
    };

    /** Simula un puntero que puede pasar por encima (escritorio) o no (pantalla táctil). */
    const pointer = (hover: boolean) => {
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: hover }));
    };

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    describe('the access', () => {
      it.each([
        ['guests', [], false],
        ['customers', ['ROLE_CUSTOMER'], true],
        ['staff', ['ROLE_ADMIN'], true]
      ] as const)('shows «Ofertas» for %s, linking to /offers', async (_who, roles, loggedIn) => {
        await configure([...roles], loggedIn);

        const link = element().querySelector<HTMLAnchorElement>('a.offers-link')!;

        expect(link.textContent?.trim()).toBe('Ofertas');
        expect(link.getAttribute('href')).toBe('/offers');
      });

      it('sits between «Productos» and the rest of the menu, keeping the other accesses', async () => {
        await configure([], false);

        const labels = Array.from(element().querySelectorAll('nav > a, nav > .offers-menu > a')).map(anchor => anchor.textContent?.trim());

        expect(labels.slice(0, 3)).toEqual(['Home', 'Productos', 'Ofertas']);
        expect(element().querySelector('a[href="/products"]')).not.toBeNull();
        expect(element().querySelector('a[href="/cart"]')).not.toBeNull();
      });

      it('marks «Ofertas» as the active page when /offers is open', async () => {
        await configure([], false);

        await router.navigateByUrl('/offers');
        refresh();

        expect(element().querySelector('a.offers-link')?.classList.contains('active')).toBe(true);
      });

      describe('section highlighted in the detail of a product', () => {
        const active = () => ({
          products: element().querySelector('a[href="/products"]')?.classList.contains('active'),
          offers: element().querySelector('a.offers-link')?.classList.contains('active')
        });

        it('highlights «Ofertas», not «Productos», when the product was opened from the offers', async () => {
          await configure([], false);

          await router.navigateByUrl('/offers?type=2x1');
          await router.navigateByUrl('/products/p1');
          refresh();

          expect(active()).toEqual({ products: false, offers: true });
        });

        it('highlights «Ofertas» when the product was opened from a campaign', async () => {
          await configure([], false);

          await router.navigateByUrl('/campaigns/black-friday');
          await router.navigateByUrl('/products/p1');
          refresh();

          expect(active()).toEqual({ products: false, offers: true });
        });

        it('highlights «Productos» when it was opened from the catalog or directly', async () => {
          await configure([], false);

          await router.navigateByUrl('/products?name=a');
          await router.navigateByUrl('/products/p1');
          refresh();
          expect(active()).toEqual({ products: true, offers: false });

          await router.navigateByUrl('/');
          await router.navigateByUrl('/products/p2');
          refresh();
          expect(active()).toEqual({ products: true, offers: false });
        });

        it('goes back to normal when leaving the detail', async () => {
          await configure([], false);

          await router.navigateByUrl('/offers');
          await router.navigateByUrl('/products/p1');
          await router.navigateByUrl('/products');
          refresh();

          expect(active()).toEqual({ products: true, offers: false });
        });
      });

      it('is closed at first', async () => {
        await configure([], false);

        expect(toggle().getAttribute('aria-expanded')).toBe('false');
        expect(dropdown()).toBeNull();
      });
    });

    describe('opening and closing with the button', () => {
      it('opens and closes with a click, updating aria-expanded', async () => {
        await configure([], false);

        open();
        expect(toggle().getAttribute('aria-expanded')).toBe('true');
        expect(dropdown()).not.toBeNull();

        toggle().click();
        refresh();
        expect(toggle().getAttribute('aria-expanded')).toBe('false');
        expect(dropdown()).toBeNull();
      });

      it('is a real button wired to its panel, and not a menu role that would need arrow keys', async () => {
        await configure([], false);
        open();

        expect(toggle().tagName).toBe('BUTTON');
        expect(toggle().getAttribute('type')).toBe('button');
        expect(toggle().getAttribute('aria-controls')).toBe('offers-dropdown');
        expect(toggle().getAttribute('aria-label')).toBe('Mostrar campañas vigentes');
        expect(dropdown()?.getAttribute('role')).toBeNull();
        expect(element().querySelector('#offers-dropdown [role="menu"], #offers-dropdown [role="menuitem"]')).toBeNull();
        expect(links().every(anchor => anchor.tagName === 'A')).toBe(true);
      });

      it('keeps the link to /offers working: clicking it does not need the menu', async () => {
        await configure([], false);

        element().querySelector<HTMLAnchorElement>('a.offers-link')!.click();
        refresh();

        expect(dropdown()).toBeNull();
      });
    });

    describe('what it offers', () => {
      it('lists the campaigns with their name and cover, each linking to its public page', async () => {
        await configure([], false);
        campaigns.set([campaign(1), campaign(2), campaign(3)]);
        open();

        const items = links().filter(anchor => anchor.classList.contains('offers-campaign'));

        expect(items.map(anchor => anchor.textContent?.trim())).toEqual(['Campaña 1', 'Campaña 2', 'Campaña 3']);
        expect(items.map(anchor => anchor.getAttribute('href'))).toEqual(['/campaigns/campana-1', '/campaigns/campana-2', '/campaigns/campana-3']);
        expect(items[0].querySelector('img')?.getAttribute('src')).toBe('http://localhost:8080/uploads/campaigns/1.jpg');
        expect(items[0].querySelector('img')?.getAttribute('alt')).toBe('');
        expect(element().querySelector('.offers-heading')?.textContent).toBe('Campañas vigentes');
      });

      it('shows at most the campaigns the shared service gives for the header (three)', async () => {
        await configure([], false);
        campaigns.set([campaign(1), campaign(2), campaign(3)]);
        open();

        expect(element().querySelectorAll('.offers-campaign')).toHaveLength(3);
      });

      it('uses the initial of the campaign when it has no cover', async () => {
        await configure([], false);
        campaigns.set([campaign(1, { coverImageUrl: null, name: 'Navidad' })]);
        open();

        expect(element().querySelector('.offers-campaign img')).toBeNull();
        expect(element().querySelector('.offers-thumb-empty')?.textContent?.trim()).toBe('N');
        expect(element().querySelector('.offers-thumb-empty')?.getAttribute('aria-hidden')).toBe('true');
      });

      it('always ends with «Ver todas las ofertas», linking to /offers', async () => {
        await configure([], false);
        campaigns.set([campaign(1)]);
        open();

        const last = links()[links().length - 1];

        expect(last.textContent).toContain('Ver todas las ofertas');
        expect(last.getAttribute('href')).toBe('/offers');
      });

      it('offers only «Ver todas las ofertas» when there are no campaigns', async () => {
        await configure([], false);
        open();

        expect(links()).toHaveLength(1);
        expect(links()[0].textContent).toContain('Ver todas las ofertas');
        expect(element().querySelector('.offers-heading')).toBeNull();
        expect(element().querySelector('.offers-list')).toBeNull();
      });

      it('shows the campaigns that arrive after the menu was built', async () => {
        await configure([], false);
        open();
        expect(links()).toHaveLength(1);

        campaigns.set([campaign(1)]);
        refresh();

        expect(links()).toHaveLength(2);
      });

      it('names the list for assistive technology', async () => {
        await configure([], false);
        campaigns.set([campaign(1)]);
        open();

        const list = element().querySelector('.offers-list')!;

        expect(element().querySelector('#' + list.getAttribute('aria-labelledby'))?.textContent).toBe('Campañas vigentes');
      });
    });

    describe('loading', () => {
      it('asks for the offers once when the header starts, without waiting for them', async () => {
        await configure([], false);

        expect(offers.load).toHaveBeenCalledTimes(1);
        expect(element().querySelector('a.offers-link')).not.toBeNull();
      });

      it('uses the shared load when the menu opens (cached when recent), never one request per campaign', async () => {
        await configure([], false);
        campaigns.set([campaign(1), campaign(2), campaign(3)]);
        open();

        expect(offers.load).toHaveBeenCalledTimes(2);
        expect(offers.load).toHaveBeenCalledWith();
      });

      it('keeps «Ofertas» and the menu working when loading fails', async () => {
        offers = { load: vi.fn().mockReturnValue(throwError(() => new Error('sin conexión'))), headerCampaigns: signal<PublicCampaign[]>([]).asReadonly() };
        campaigns = signal<PublicCampaign[]>([]);
        await configure([], false);
        TestBed.resetTestingModule();

        // Se vuelve a armar con la carga fallando desde el principio
        cartUnits = signal(0);
        authService = { loggedIn$: of(false), isLoggedIn: vi.fn().mockReturnValue(false), hasRole: vi.fn().mockReturnValue(false), logout: vi.fn() };
        await TestBed.configureTestingModule({
          imports: [Header],
          providers: [
            provideRouter([{ path: '**', children: [] }]),
            { provide: AuthService, useValue: authService },
            { provide: CartService, useValue: { unitCount: cartUnits.asReadonly() } },
            { provide: OffersService, useValue: offers },
            { provide: ThemeService, useValue: { theme: signal('light'), toggleTheme: vi.fn() } }
          ]
        }).compileComponents();
        fixture = TestBed.createComponent(Header);
        fixture.detectChanges();

        expect(element().querySelector('a.offers-link')?.getAttribute('href')).toBe('/offers');

        open();

        expect(links()).toHaveLength(1);
        expect(links()[0].textContent).toContain('Ver todas las ofertas');
      });
    });

    describe('closing', () => {
      it('closes with Escape inside the menu and puts the focus back on the button', async () => {
        await configure([], false);
        open();
        links()[0].focus();

        links()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        refresh();

        expect(dropdown()).toBeNull();
        expect(toggle().getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(toggle());
      });

      it('closes with Escape anywhere on the page', async () => {
        await configure([], false);
        open();

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        refresh();

        expect(dropdown()).toBeNull();
      });

      it('closes when clicking outside, and not when clicking inside', async () => {
        await configure([], false);
        campaigns.set([campaign(1)]);
        open();

        element().querySelector<HTMLElement>('.offers-panel')!.click();
        refresh();
        expect(dropdown()).not.toBeNull();

        document.body.click();
        refresh();
        expect(dropdown()).toBeNull();
      });

      it('closes when a campaign or «Ver todas las ofertas» is chosen', async () => {
        await configure([], false);
        campaigns.set([campaign(1)]);
        open();
        links()[0].addEventListener('click', event => event.preventDefault());
        links()[0].click();
        refresh();
        expect(dropdown()).toBeNull();

        open();
        links()[links().length - 1].addEventListener('click', event => event.preventDefault());
        links()[links().length - 1].click();
        refresh();
        expect(dropdown()).toBeNull();
      });

      it('closes when the focus leaves the menu, so it never stays open covering the page', async () => {
        await configure([], false);
        open();
        const outside = document.createElement('button');
        document.body.appendChild(outside);

        menu().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }));
        refresh();

        expect(dropdown()).toBeNull();
        outside.remove();
      });

      it('stays open while the focus moves between its own controls', async () => {
        await configure([], false);
        open();

        menu().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: links()[0] }));
        refresh();

        expect(dropdown()).not.toBeNull();
      });
    });

    describe('with a mouse (desktop)', () => {
      beforeEach(() => pointer(true));

      it('opens on hover and keeps open while the pointer is over the menu', async () => {
        vi.useFakeTimers();
        await configure([], false);

        menu().dispatchEvent(new MouseEvent('mouseenter'));
        refresh();
        expect(dropdown()).not.toBeNull();
        expect(toggle().getAttribute('aria-expanded')).toBe('true');

        menu().dispatchEvent(new MouseEvent('mouseleave'));
        vi.advanceTimersByTime(100);
        menu().dispatchEvent(new MouseEvent('mouseenter'));
        vi.advanceTimersByTime(1000);
        refresh();

        expect(dropdown()).not.toBeNull();
      });

      it('closes a moment after the pointer leaves, so crossing to the panel does not flicker', async () => {
        vi.useFakeTimers();
        await configure([], false);
        menu().dispatchEvent(new MouseEvent('mouseenter'));
        refresh();

        menu().dispatchEvent(new MouseEvent('mouseleave'));
        refresh();
        expect(dropdown()).not.toBeNull();

        vi.advanceTimersByTime(300);
        refresh();
        expect(dropdown()).toBeNull();
      });

      it('a click on the button after opening by hover keeps it open (it does not close what the person just saw)', async () => {
        await configure([], false);
        menu().dispatchEvent(new MouseEvent('mouseenter'));
        refresh();

        toggle().click();
        refresh();
        expect(dropdown()).not.toBeNull();

        toggle().click();
        refresh();
        expect(dropdown()).toBeNull();
      });

      it('a menu opened with the button does not close when the pointer leaves', async () => {
        vi.useFakeTimers();
        await configure([], false);
        open();

        menu().dispatchEvent(new MouseEvent('mouseleave'));
        vi.advanceTimersByTime(1000);
        refresh();

        expect(dropdown()).not.toBeNull();
      });

      it('can also be opened with the keyboard (Tab to the button and Enter or Space)', async () => {
        await configure([], false);

        toggle().focus();
        expect(document.activeElement).toBe(toggle());

        toggle().click(); // Enter y Espacio sobre un botón nativo generan este clic
        refresh();

        expect(dropdown()).not.toBeNull();
        expect(links()[0].tabIndex).toBe(0);
      });
    });

    describe('on a touch screen', () => {
      beforeEach(() => pointer(false));

      it('does not depend on hover: mouseenter emulated by a tap does not open or flicker it', async () => {
        await configure([], false);

        menu().dispatchEvent(new MouseEvent('mouseenter'));
        refresh();

        expect(dropdown()).toBeNull();
      });

      it('opens and closes only with the button', async () => {
        await configure([], false);
        campaigns.set([campaign(1)]);

        open();
        expect(dropdown()).not.toBeNull();

        menu().dispatchEvent(new MouseEvent('mouseleave'));
        refresh();
        expect(dropdown()).not.toBeNull();

        toggle().click();
        refresh();
        expect(dropdown()).toBeNull();
      });

      it('keeps the touch targets comfortable: every control is a native link or button', async () => {
        await configure([], false);
        campaigns.set([campaign(1), campaign(2)]);
        open();

        const controls = Array.from(element().querySelectorAll('.offers-menu a, .offers-menu button'));

        expect(controls.length).toBe(5);
        expect(controls.every(control => control.getAttribute('tabindex') !== '-1')).toBe(true);
      });
    });

    describe('together with the profile menu', () => {
      it('opening the offers menu closes the profile menu, and the other way round', async () => {
        await configure(['ROLE_CUSTOMER'], true);

        element().querySelector<HTMLButtonElement>('.profile-toggle')!.click();
        refresh();
        expect(element().querySelector('#profile-dropdown')).not.toBeNull();

        open();
        expect(dropdown()).not.toBeNull();
        expect(element().querySelector('#profile-dropdown')).toBeNull();

        element().querySelector<HTMLButtonElement>('.profile-toggle')!.click();
        refresh();
        expect(dropdown()).toBeNull();
        expect(element().querySelector('#profile-dropdown')).not.toBeNull();
      });

      it('does not change the existing accesses', async () => {
        await configure(['ROLE_ADMIN'], true);

        expect(element().querySelector('.management-link')).not.toBeNull();
        expect(element().querySelector('.profile-toggle')).not.toBeNull();
      });
    });
  });

  describe('global search', () => {
    const cases: [string, string[], boolean][] = [
      ['a guest', [], false],
      ['a customer', ['ROLE_CUSTOMER'], true],
      ['staff', ['ROLE_ADMIN'], true]
    ];

    for (const [who, roles, loggedIn] of cases) {
      it(`shows the magnifier to ${who}`, async () => {
        await configure(roles, loggedIn);

        const button = (fixture.nativeElement as HTMLElement).querySelector('app-global-search .search-toggle');

        expect(button).not.toBeNull();
        expect(button?.getAttribute('aria-label')).toBe('Buscar');
      });
    }

    it('goes on the left with the theme, with the brand and links in the middle and the account on the right', async () => {
      await configure(['ROLE_CUSTOMER'], true);

      const header = (fixture.nativeElement as HTMLElement).querySelector('header')!;
      const zones = Array.from(header.children).map(child => child.className.split(' ')[0]);

      expect(zones.slice(0, 4)).toEqual(['header-left', 'brand', 'nav', 'header-right']);
      expect(header.querySelector('.header-left app-global-search')).not.toBeNull();
      expect(header.querySelector('.header-left .theme-toggle')).not.toBeNull();
      expect(header.querySelector('.header-right .cart-link')).not.toBeNull();
      expect(header.querySelector('.header-right .profile-toggle')).not.toBeNull();
      expect(header.querySelectorAll('.cart-link, .theme-toggle, app-global-search')).toHaveLength(3);
    });
  });

  describe('mobile menus', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const click = (selector: string) => {
      root().querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
    };

    it('opens the hamburger with the links and the theme, and closes it after choosing', async () => {
      await configure([], false);

      click('.menu-toggle');
      expect(root().querySelector('.nav')?.classList).toContain('is-open');
      expect(root().querySelector('.nav .menu-theme')?.textContent).toMatch(/Modo (claro|oscuro)/);
      expect(root().querySelector('.nav .menu-management')).toBeNull();

      click('.nav a[href="/products"]');
      expect(root().querySelector('.nav')?.classList).not.toContain('is-open');
    });

    it('offers the internal management inside the menu to the staff', async () => {
      await configure(['ROLE_ADMIN'], true);

      expect(root().querySelector('.nav .menu-management')?.getAttribute('href')).toBe('/management');
    });

    it('unfolds sign in and sign up from the person icon for guests', async () => {
      await configure([], false);

      click('.guest-toggle');
      expect(root().querySelector('.guest-links')?.classList).toContain('is-open');
      expect(root().querySelector('.guest-links a[href="/login"]')).not.toBeNull();
      expect(root().querySelector('.guest-links a[href="/register"]')).not.toBeNull();

      click('.brand');
      expect(root().querySelector('.guest-links')?.classList).not.toContain('is-open');
    });
  });
});
