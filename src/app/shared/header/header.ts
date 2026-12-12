import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  HostListener,
  ViewChild,
  inject,
  signal
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { OffersService } from '../../services/offers.service';
import { AuthService } from '../../services/auth.service';
import { CartService } from '../../services/cart.service';
import { ThemeService } from '../../services/theme.service';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { CatalogOriginService } from '../navigation/catalog-origin';
import { GlobalSearch } from './global-search';
import { PaymentBell } from './payment-bell';
import { CustomerBell } from './customer-bell';


@Component({
  imports: [CommonModule, RouterLink, RouterLinkActive, ConfirmDialog, GlobalSearch, PaymentBell, CustomerBell],
  selector: 'app-header',
  styleUrl: './header.css',
  templateUrl: './header.html',
})
export class Header {

  /** Ofertas vigentes: la misma carga compartida que usan el home y la página de ofertas (no se piden por separado). */
  private readonly offers = inject(OffersService);

  private readonly origins = inject(CatalogOriginService);

  /**
   * En el detalle de un producto, la sección resaltada es la de donde se entró: con un producto abierto desde Ofertas o desde una
   * campaña se marca «Ofertas»; en cualquier otro caso, «Productos».
   */
  private readonly inProductDetail = computed(() => /^\/products\/[^/?#]+/.test(this.origins.url()));
  readonly offersFromDetail = computed(() => {
    const kind = this.origins.origin()?.kind;

    return this.inProductDetail() && (kind === 'offers' || kind === 'campaign');
  });
  readonly offersActive = computed(() => /^\/offers(\/|\?|#|$)/.test(this.origins.url()) || this.offersFromDetail());
  readonly productsActive = computed(() => /^\/products(\/|\?|#|$)/.test(this.origins.url()) && !this.offersFromDetail());

  readonly themeService: ThemeService = inject(ThemeService);
  private readonly cartService = inject(CartService);

  /** Total de unidades del carrito (todos los productos, estén o no disponibles). */
  readonly cartCount = this.cartService.unitCount;

  /** Lo que se ve en el contador: «99+» desde 100 unidades. */
  readonly cartCountLabel = computed(() => (this.cartCount() > 99 ? '99+' : String(this.cartCount())));

  /** Lo que lee el lector de pantalla en el enlace del carrito. */
  readonly cartLinkLabel = computed(() => {
    const count = this.cartCount();

    return count === 0
      ? 'Mi carrito'
      : `Mi carrito, ${count} ${count === 1 ? 'unidad' : 'unidades'}`;
  });

  @ViewChild('profileMenu')
  private profileMenu?: ElementRef<HTMLElement>;

  /** Hasta tres campañas vigentes para el menú de «Ofertas» (ya vienen de la carga compartida). */
  readonly offerCampaigns = this.offers.headerCampaigns;

  @ViewChild('offersMenu')
  private offersMenu?: ElementRef<HTMLElement>;

  offersMenuOpen = signal(false);
  /** Se abrió solo por pasar el mouse: un clic en el botón lo deja fijo en lugar de cerrarlo. */
  private openedByHover = false;
  private hoverCloseTimer: ReturnType<typeof setTimeout> | null = null;

  profileMenuOpen = signal(false);
  /** Menú hamburguesa y menú de acceso del invitado: solo existen visualmente en celular. */
  mobileMenuOpen = signal(false);
  guestMenuOpen = signal(false);
  showLogoutDialog = signal(false);

  constructor(
    private authService: AuthService,
    private router: Router
  ) {
    // Sin bloquear el header: si falla, «Ofertas» sigue llevando a /offers y el menú muestra solo «Ver todas las ofertas».
    this.offers.load().subscribe({ error: () => undefined });
  }

  get loggedIn$() {
    return this.authService.loggedIn$;
  }

  get isLoggedIn(): boolean {
    return this.authService.isLoggedIn();
  }

  get isCustomer(): boolean {
    return this.authService.hasRole('ROLE_CUSTOMER');
  }

  /** El carrito se muestra a los clientes y también a los invitados (sin sesión); no al personal. */
  get showCart(): boolean {
    return !this.authService.isLoggedIn() || this.isCustomer;
  }

  get isAdminOrEmployee(): boolean {
    return this.authService.hasRole('ROLE_ADMIN') ||
      this.authService.hasRole('ROLE_EMPLOYEE');
  }

  /** La campanita es del personal que confirma pagos. */
  get canReviewPayments(): boolean {
    return this.isAdminOrEmployee && !!this.authService.hasPermission?.('PAYMENT_CONFIRM');
  }

  toggleMobileMenu(): void {
    this.closeProfileMenu();
    this.guestMenuOpen.set(false);
    this.closeOffersMenu();
    this.mobileMenuOpen.update(open => !open);
  }

  toggleGuestMenu(): void {
    this.mobileMenuOpen.set(false);
    this.closeOffersMenu();
    this.guestMenuOpen.update(open => !open);
  }

  /** Al elegir un enlace, el menú hamburguesa se cierra. */
  onNavClick(event: Event): void {
    if ((event.target as Element).closest('a')) {
      this.mobileMenuOpen.set(false);
    }
  }

  toggleProfileMenu(): void {
    this.mobileMenuOpen.set(false);
    this.closeOffersMenu();
    this.profileMenuOpen.update(open => !open);
  }

  // ---------------------------------------------------------------- menú de Ofertas

  /** El botón (táctil, teclado o clic) abre y cierra. Es la forma principal: el hover es solo un atajo en escritorio. */
  toggleOffersMenu(): void {
    this.cancelHoverClose();

    if (this.offersMenuOpen() && this.openedByHover) {
      this.openedByHover = false;
      return;
    }

    if (this.offersMenuOpen()) {
      this.closeOffersMenu();
    } else {
      this.openOffersMenu(false);
    }
  }

  closeOffersMenu(restoreFocus = false): void {
    this.cancelHoverClose();
    this.openedByHover = false;

    if (this.offersMenuOpen()) {
      this.offersMenuOpen.set(false);

      if (restoreFocus) {
        this.offersMenu?.nativeElement.querySelector<HTMLElement>('.offers-toggle')?.focus();
      }
    }
  }

  onOffersMouseEnter(): void {
    if (!this.canHover()) {
      return;
    }

    this.cancelHoverClose();

    if (!this.offersMenuOpen()) {
      this.openOffersMenu(true);
    }
  }

  onOffersMouseLeave(): void {
    if (!this.canHover() || !this.offersMenuOpen() || !this.openedByHover) {
      return;
    }

    this.cancelHoverClose();
    this.hoverCloseTimer = setTimeout(() => this.closeOffersMenu(), 180);
  }

  onOffersKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.offersMenuOpen()) {
      event.stopPropagation();
      this.closeOffersMenu(true);
    }
  }

  /** Si el foco sale del menú (Tab hacia otro lado), se cierra: no queda abierto tapando la página. */
  onOffersFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    const menu = this.offersMenu?.nativeElement;

    if (this.offersMenuOpen() && menu && next && !menu.contains(next)) {
      this.closeOffersMenu();
    }
  }

  private openOffersMenu(byHover: boolean): void {
    this.closeProfileMenu();
    this.openedByHover = byHover;
    this.offersMenuOpen.set(true);
    // Si la carga compartida es reciente no consulta nada; si no, actualiza las campañas mientras se ve el menú.
    this.offers.load().subscribe({ error: () => undefined });
  }

  /** ¿Hay un puntero que puede pasar por encima? En pantallas táctiles no se usa el hover: solo el botón. */
  private canHover(): boolean {
    return typeof matchMedia === 'function' ? matchMedia('(hover: hover) and (pointer: fine)').matches : true;
  }

  private cancelHoverClose(): void {
    if (this.hoverCloseTimer !== null) {
      clearTimeout(this.hoverCloseTimer);
      this.hoverCloseTimer = null;
    }
  }

  closeProfileMenu(): void {
    if (this.profileMenuOpen()) {
      this.profileMenuOpen.set(false);
    }
  }

  onProfileMenuKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.closeProfileMenu();
    }
  }

  requestLogout(): void {
    this.closeProfileMenu();
    this.showLogoutDialog.set(true);
  }

  cancelLogout(): void {
    this.showLogoutDialog.set(false);
  }

  confirmLogout(): void {
    this.showLogoutDialog.set(false);
    this.authService.logout();
    this.router.navigate(['/']);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node | null;
    const element = target instanceof Element ? target : null;

    if (element && !element.closest('.menu-toggle, .nav')) {
      this.mobileMenuOpen.set(false);
    }
    if (element && !element.closest('.guest-toggle')) {
      this.guestMenuOpen.set(false);
    }

    const offers = this.offersMenu?.nativeElement;

    if (this.offersMenuOpen() && offers && target && !offers.contains(target)) {
      this.closeOffersMenu();
    }

    if (!this.profileMenuOpen()) {
      return;
    }

    const menu = this.profileMenu?.nativeElement;

    if (menu && target && !menu.contains(target)) {
      this.closeProfileMenu();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.mobileMenuOpen.set(false);
    this.guestMenuOpen.set(false);
    this.closeOffersMenu();
    this.closeProfileMenu();
  }
}
