import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, effect, inject, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';

import { ConfirmDialog } from '../../../shared/confirm-dialog/confirm-dialog';

import { Product } from '../../../models/product';
import { CartItem } from '../../../models/cart';
import { ProductVariant, ProductVariantRequest } from '../../../models/product-variant';

import { ProductService } from '../../../services/product.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { CartService } from '../../../services/cart.service';
import { OffersService } from '../../../services/offers.service';
import { discountLabel } from '../../../shared/offers/discount-label';
import { VariantOffer, offersByVariant } from '../../../shared/offers/variant-offers';
import { CatalogOriginService } from '../../../shared/navigation/catalog-origin';
import { ToastService } from '../../../shared/toast/toast.service';
import { AuthService } from '../../../services/auth.service';
import { CatalogService } from '../../../services/catalog.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { MIN_ITEM_QUANTITY, validateItemQuantity } from '../../../shared/validation/quantity-rules';
import {
  VARIANT_ATTRIBUTE_MAX_LENGTH,
  VARIANT_FIELD_LABELS,
  validateVariantInput
} from '../../../shared/validation/variant-rules';
import { MoneyPipe } from '../../../shared/money/money';
import { ManagementListMemory } from '../../../shared/navigation/management-list-memory';
import { VariantCosts } from '../variant-costs/variant-costs';

interface VariantEditForm {
  attribute: string;
  price: number | null;
  stock: number | null;
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
}

type PendingConfirmation =
  | { type: 'delete-product' }
  | { type: 'activate-product' }
  | { type: 'delete-variant'; variant: ProductVariant }
  | { type: 'activate-variant'; variant: ProductVariant };

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [VariantCosts, MoneyPipe, CommonModule, FormsModule, ConfirmDialog, RouterLink],
  styleUrls: ['./product-detail.css', './product-detail-offers.css'],
  templateUrl: './product-detail.html',
})
export class ProductDetail implements OnInit, OnDestroy {

  readonly attributeMaxLength = VARIANT_ATTRIBUTE_MAX_LENGTH;
  readonly minQuantity = MIN_ITEM_QUANTITY;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private productService = inject(ProductService);
  private variantService = inject(ProductVariantService);
  private cartService = inject(CartService);
  private toast = inject(ToastService);
  private catalogService = inject(CatalogService);
  private modal = inject(ModalService);
  private authService = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);
  private offers = inject(OffersService);
  private origins = inject(CatalogOriginService);
  private listMemory = inject(ManagementListMemory);

  product: Product | null = null;
  activeVariants: ProductVariant[] = [];
  inactiveVariants: ProductVariant[] = [];

  selectedImageUrl: string | null = null;

  loading = false;
  variantsLoading = false;
  errorMessage = '';
  successMessage = '';

  selectedVariantId: string | null = null;
  // null mientras el campo está vacío o tiene un valor que no es un número.
  quantity: number | null = 1;
  addingToCart = false;
  cartError = '';

  editingVariant: ProductVariant | null = null;
  pendingConfirmation: PendingConfirmation | null = null;
  variantForm: VariantEditForm = this.emptyVariantForm();
  savingVariant = false;
  variantError = '';
  deletingVariantId: string | null = null;
  activatingVariantId: string | null = null;

  deletingProduct = false;
  activatingProduct = false;

  /** Oferta vigente de cada variante (por id), para el badge y la vigencia. Vacío si no hay o no se pudieron cargar. */
  private variantOffers = new Map<string, VariantOffer>();

  /**
   * Cotización de la variante y cantidad elegidas: el MISMO motor de precios del carrito y del checkout (vista previa del
   * backend). Acá no se calcula ningún importe: se muestra lo que responde.
   */
  quote: CartItem | null = null;
  quoteState: 'idle' | 'loading' | 'error' = 'idle';
  private quoteSubscription?: Subscription;

  /** Cotización de UNA unidad de cada variante con stock: el precio de las tarjetas. */
  private unitQuotes = new Map<string, CartItem>();
  private unitQuotesSubscription?: Subscription;

  /** Cotización de las unidades que activan la promoción por cantidad de la variante elegida (2 en un 2x1). */
  private bundleQuote: CartItem | null = null;
  private bundleSubscription?: Subscription;

  constructor() {
    // El nombre de la campaña de origen, para el texto del botón de volver (carga compartida y con caché).
    effect(() => {
      if (this.origins.origin()?.kind === 'campaign' && !this.isManagementRoute && untracked(() => this.offers.status()) !== 'ready') {
        this.offers.load().subscribe({ error: () => undefined });
      }
    });
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');

    if (!id) {
      this.errorMessage = 'No se encontró el producto solicitado.';
      return;
    }

    this.loadProduct(id);
  }


  ngOnDestroy(): void {
    this.quoteSubscription?.unsubscribe();
    this.unitQuotesSubscription?.unsubscribe();
    this.bundleSubscription?.unsubscribe();
  }

  // ---------------------------------------------------------------------------
  // Rol y permisos
  // ---------------------------------------------------------------------------

  get isStaff(): boolean {
    return this.authService.hasRole('ROLE_ADMIN') ||
      this.authService.hasRole('ROLE_EMPLOYEE');
  }

  /** La vista interna es solo la de gestión; desde la tienda el personal ve lo mismo que un cliente. */
  get isManagementView(): boolean {
    return this.isStaff && this.isManagementRoute;
  }

  get isCustomer(): boolean {
    return this.authService.hasRole('ROLE_CUSTOMER');
  }

  /** Un invitado (sin sesión) también puede armar su carrito; para finalizar la compra tiene que iniciar sesión. */
  get canBuy(): boolean {
    if (!this.authService.isLoggedIn()) {
      return true;
    }

    return this.isCustomer &&
      this.authService.hasPermission('CART_CREATE_OR_UPDATE');
  }

  get canEditProduct(): boolean {
    return this.authService.hasPermission('PRODUCT_UPDATE');
  }

  get canDeleteProduct(): boolean {
    return this.authService.hasPermission('PRODUCT_DELETE');
  }

  get canActivateProduct(): boolean {
    return this.authService.hasPermission('PRODUCT_ACTIVATE');
  }

  get canEditVariant(): boolean {
    return this.authService.hasPermission('PRODUCT_VARIANT_UPDATE');
  }

  get canDeleteVariant(): boolean {
    return this.authService.hasPermission('PRODUCT_VARIANT_DELETE');
  }

  get canActivateVariant(): boolean {
    return this.authService.hasPermission('PRODUCT_VARIANT_ACTIVATE');
  }

  get isManagementRoute(): boolean {
    return this.router.url.startsWith('/management');
  }

  /**
   * El listado público del que se entró (con su búsqueda, filtros, orden y página), ya validado. La gestión siempre vuelve a su
   * catálogo. Una campaña que ya no existe (se cargaron las campañas y no está) cae en Ofertas.
   */
  private get catalogOrigin() {
    if (this.isManagementRoute) {
      return null;
    }

    const origin = this.origins.origin();

    if (origin?.kind === 'campaign' && this.campaignName(origin.slug!) === undefined && this.campaignsLoaded) {
      return { kind: 'offers' as const, url: '/offers' };
    }

    return origin;
  }

  private get campaignsLoaded(): boolean {
    return this.offers.status() === 'ready' && !this.offers.campaignsFailed();
  }

  private campaignName(slug: string): string | undefined {
    return this.offers.campaigns().find(campaign => campaign.slug === slug)?.name;
  }

  get backRoute(): string {
    const origin = this.catalogOrigin;

    if (origin) {
      return origin.url;
    }

    return this.isManagementRoute
      ? this.listMemory.productsUrl
      : '/products';
  }

  get backLabel(): string {
    const origin = this.catalogOrigin;

    switch (origin?.kind) {
      case 'offers':
        return 'Volver a ofertas';
      case 'campaign':
        return this.campaignsLoaded ? `Volver a ${this.campaignName(origin.slug!)}` : 'Volver a la campaña';
      case 'catalog':
        return 'Volver al catálogo';
      default:
        return this.isManagementRoute ? 'Volver a gestión de productos' : 'Volver al catálogo';
    }
  }

  // ---------------------------------------------------------------------------
  // Carga de datos
  // ---------------------------------------------------------------------------

  private loadProduct(id: string): void {
    this.loading = true;
    this.errorMessage = '';
    this.successMessage = '';

    this.productService.getProductById(id).subscribe({
      next: product => {
        this.setProduct(product);
        this.loading = false;

        // Las variantes y sus precios se muestran a todos, también a
        // visitantes sin sesión.
        this.loadVariants(product.id);
        this.loadOffers();

        this.cdr.markForCheck();
      },
      error: error => {
        if (error?.status === 404 && this.isManagementView) {
          this.loadInactiveProduct(id);
          return;
        }

        this.errorMessage = 'No se pudo cargar el producto.';
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  /**
   * Ofertas vigentes de las variantes (carga compartida, sin bloquear la página). Solo para clientes y visitantes: la
   * gestión ve los precios internos. Si falla, simplemente no hay etiquetas.
   */
  private loadOffers(): void {
    if (this.isManagementView) {
      return;
    }

    this.offers.loadCatalogPromotions().subscribe({
      next: () => {
        this.variantOffers = offersByVariant(this.offers.catalogPromotions());
        this.requestBundleQuote();
        this.cdr.markForCheck();
      },
      error: () => undefined
    });
  }

  offerOf(variant: ProductVariant): VariantOffer | null {
    return this.variantOffers.get(variant.id) ?? null;
  }

  private loadInactiveProduct(id: string): void {
    this.productService.getInactiveProductById(id).subscribe({
      next: product => {
        this.setProduct(product);
        this.loading = false;

        // Las variantes y sus precios se muestran a todos, también a
        // visitantes sin sesión.
        this.loadVariants(product.id);

        this.cdr.markForCheck();
      },
      error: () => {
        this.errorMessage = 'No se pudo cargar el producto.';
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  private setProduct(product: Product): void {
    this.product = product;
    this.selectedImageUrl = this.resolveInitialImage(product);
    this.quantity = 1;
    this.selectedVariantId = null;
    this.cartError = '';
    this.unitQuotesSubscription?.unsubscribe();
    this.unitQuotes.clear();
    this.requestBundleQuote();
    this.requestQuote();
  }

  private loadVariants(productId: string): void {
    this.variantsLoading = true;

    // Visitantes y clientes leen las variantes del catálogo público. La
    // gestión usa los endpoints con permisos, que incluyen las inactivas.
    const activeRequest = this.isManagementView
      ? this.variantService.getVariantsByProduct(productId)
      : this.catalogService.getProductVariants(productId);

    if (this.isManagementView) {
      forkJoin({
        active: activeRequest,
        inactive: this.variantService.getInactiveVariantsByProduct(productId)
      }).subscribe({
        next: result => {
          this.activeVariants = result.active;
          this.inactiveVariants = result.inactive;
          this.variantsLoading = false;
          this.keepSelectionIfValid();
          this.cdr.markForCheck();
        },
        error: () => {
          this.activeVariants = [];
          this.inactiveVariants = [];
          this.variantsLoading = false;
          this.errorMessage = 'No se pudieron cargar las variantes del producto.';
          this.cdr.markForCheck();
        }
      });

      return;
    }

    activeRequest.subscribe({
      next: variants => {
        this.activeVariants = variants;
        this.inactiveVariants = [];
        this.requestUnitQuotes();
        this.variantsLoading = false;
        this.keepSelectionIfValid();
        this.cdr.markForCheck();
      },
      error: () => {
        this.activeVariants = [];
        this.inactiveVariants = [];
        this.variantsLoading = false;
        this.errorMessage = 'No se pudieron cargar las variantes del producto.';
        this.cdr.markForCheck();
      }
    });
  }

  private keepSelectionIfValid(): void {
    if (!this.selectedVariantId) {
      return;
    }

    const exists = this.activeVariants.some(
      variant => variant.id === this.selectedVariantId
    );

    if (!exists) {
      this.selectedVariantId = null;
      this.quantity = 1;
      this.requestBundleQuote();
      this.requestQuote();
    }
  }

  private resolveInitialImage(product: Product): string | null {
    const principal = product.images.find(image => image.principal);

    if (principal) {
      return principal.url;
    }

    if (product.principalImagePath) {
      return product.principalImagePath;
    }

    return product.images[0]?.url ?? null;
  }

  // ---------------------------------------------------------------------------
  // Galería
  // ---------------------------------------------------------------------------

  get galleryUrls(): string[] {
    if (!this.product) {
      return [];
    }

    const urls = this.product.images
      .map(image => image.url)
      .filter(url => !!url);

    if (urls.length === 0 && this.product.principalImagePath) {
      return [this.product.principalImagePath];
    }

    return urls;
  }

  selectImage(url: string): void {
    this.selectedImageUrl = url;
    this.cdr.markForCheck();
  }

  // ---------------------------------------------------------------------------
  // Variantes visibles
  // ---------------------------------------------------------------------------

  get allVariants(): ProductVariant[] {
    return [...this.activeVariants, ...this.inactiveVariants];
  }

  trackByVariantId(_index: number, variant: ProductVariant): string {
    return variant.id;
  }

  hasWholesalePrice(variant: ProductVariant): boolean {
    return variant.wholesalePrice != null && variant.wholesaleMinQty != null;
  }

  // ---------------------------------------------------------------------------
  // Compra
  // ---------------------------------------------------------------------------

  get selectedVariant(): ProductVariant | null {
    return this.activeVariants.find(
      variant => variant.id === this.selectedVariantId
    ) ?? null;
  }

  get selectedStock(): number {
    return this.selectedVariant?.stock ?? 0;
  }

  /** Beneficio de la línea cotizada: «Promoción 2x1», «Descuento aplicado» o «Precio mayorista» (sin nombres internos). */
  get quoteDiscountLabel(): string | null {
    return this.quote ? discountLabel(this.quote) : null;
  }

  // ---------------------------------------------------------------------------
  // Precios de las tarjetas y promociones por cantidad (todo cotizado por el backend)
  // ---------------------------------------------------------------------------

  /** Cotización de una unidad solo si el backend informa un descuento; si no, la tarjeta muestra el precio de lista. */
  discountedUnit(variant: ProductVariant): CartItem | null {
    const quote = this.unitQuotes.get(variant.id);

    return quote && (quote.discountAmount ?? 0) > 0 ? quote : null;
  }

  /** Promoción por cantidad de la variante elegida, o null. */
  get selectedBundle(): VariantOffer['bundle'] | null {
    return (this.selectedVariant && this.offerOf(this.selectedVariant)?.bundle) || null;
  }

  /** La cantidad actual todavía no llega a las unidades de la promoción. */
  get bundlePending(): boolean {
    return !!this.selectedBundle && !this.quantityError && Number(this.quantity) < this.selectedBundle.buy;
  }

  /** Lo que se pagaría llevando las unidades de la promoción, solo si el backend aplica esa promoción. */
  get bundlePreview(): CartItem | null {
    return this.appliesBundle(this.bundleQuote) ? this.bundleQuote : null;
  }

  /** La cotización actual, cuando ya está aprovechando la promoción por cantidad. */
  get bundleApplied(): CartItem | null {
    return !this.bundlePending && this.appliesBundle(this.quote) ? this.quote : null;
  }

  selectBundleQuantity(): void {
    if (this.selectedBundle) {
      this.quantity = this.selectedBundle.buy;
      this.onQuantityChange();
    }
  }

  private appliesBundle(quote: CartItem | null): boolean {
    return !!quote && !!this.selectedBundle && quote.productVariantId === this.selectedVariantId &&
      quote.priceSource === 'PROMOTION' && quote.promotionDetail === this.selectedBundle.detail;
  }

  private requestUnitQuotes(): void {
    this.unitQuotesSubscription?.unsubscribe();
    this.unitQuotes.clear();

    // La vista previa admite hasta 50 líneas.
    const lines = this.activeVariants.filter(variant => variant.stock > 0).slice(0, 50)
      .map(variant => ({ productVariantId: variant.id, quantity: 1 }));

    if (lines.length === 0) {
      return;
    }

    this.unitQuotesSubscription = this.cartService.previewGuest(lines).subscribe({
      next: cart => {
        this.unitQuotes = new Map(cart.cartItems.map(item => [item.productVariantId, item]));
        this.cdr.markForCheck();
      },
      // Sin cotización las tarjetas quedan con el precio de lista.
      error: () => undefined
    });
  }

  private requestBundleQuote(): void {
    this.bundleSubscription?.unsubscribe();
    this.bundleQuote = null;

    const variant = this.selectedVariant;
    const bundle = this.selectedBundle;

    if (!variant || !bundle || variant.stock < bundle.buy) {
      return;
    }

    this.bundleSubscription = this.cartService
      .previewGuest([{ productVariantId: variant.id, quantity: bundle.buy }])
      .subscribe({
        next: cart => {
          this.bundleQuote = cart.cartItems.find(item => item.productVariantId === variant.id) ?? null;
          this.cdr.markForCheck();
        },
        error: () => undefined
      });
  }

  /**
   * Pide al backend la cotización de la variante y cantidad actuales (misma vista previa pública que usa el carrito de
   * invitado, calculada por el motor de precios de siempre). Una consulta por vez; si la cantidad no es válida no hay
   * cotización. Si falla, no se muestra ningún total inventado.
   */
  private requestQuote(): void {
    this.quoteSubscription?.unsubscribe();

    const variant = this.selectedVariant;

    if (!variant || this.quantityError || this.quantity === null) {
      this.quote = null;
      this.quoteState = 'idle';
      return;
    }

    this.quoteState = 'loading';

    this.quoteSubscription = this.cartService
      .previewGuest([{ productVariantId: variant.id, quantity: Number(this.quantity) }])
      .subscribe({
        next: cart => {
          this.quote = cart.cartItems.find(item => item.productVariantId === variant.id) ?? null;
          this.quoteState = this.quote ? 'idle' : 'error';
          this.cdr.markForCheck();
        },
        error: () => {
          this.quote = null;
          this.quoteState = 'error';
          this.cdr.markForCheck();
        }
      });
  }

  /** Mensaje de validación de la cantidad ingresada, o vacío si es válida. */
  get quantityError(): string {
    if (!this.selectedVariant) {
      return '';
    }

    return validateItemQuantity(this.quantity, this.selectedStock);
  }

  get canAddToCart(): boolean {
    return !!this.selectedVariant &&
      this.selectedStock > 0 &&
      !this.quantityError &&
      !this.addingToCart;
  }

  /** Para que el enlace de inicio de sesión vuelva a este producto. */
  get loginQueryParams(): Record<string, string> {
    return { returnUrl: this.router.url };
  }

  selectVariant(variant: ProductVariant): void {
    if (variant.stock <= 0) {
      return;
    }

    this.selectedVariantId = variant.id;
    this.quantity = 1;
    this.cartError = '';
    this.requestBundleQuote();
    this.requestQuote();
    this.cdr.markForCheck();
  }

  onQuantityChange(): void {
    // El valor ingresado no se modifica: si es inválido se muestra el motivo
    // (quantityError) y no se permite agregar.
    this.cartError = '';
    this.requestQuote();
    this.cdr.markForCheck();
  }

  /** Producto y variante para el aviso: «Malbec Reserva · 750 ml». */
  private cartItemLabel(variant: ProductVariant): string {
    const name = this.product?.name?.trim();

    return name ? `${name} · ${variant.attribute}` : variant.attribute;
  }

  addToCart(): void {
    // Gestión y cuentas sin permiso de compra: no hay carrito, aunque se invoque por fuera del botón.
    if (!this.canBuy) {
      return;
    }

    this.cartError = '';

    const variant = this.selectedVariant;

    if (!variant) {
      this.cartError = 'Seleccioná una variante antes de agregar al carrito.';
      this.cdr.markForCheck();
      return;
    }

    if (variant.stock <= 0) {
      this.cartError = 'La variante seleccionada no tiene stock disponible.';
      this.cdr.markForCheck();
      return;
    }

    const quantityError = validateItemQuantity(this.quantity, variant.stock);

    if (quantityError) {
      this.cartError = quantityError;
      this.cdr.markForCheck();
      return;
    }

    const quantity = Number(this.quantity);

    this.addingToCart = true;
    this.cdr.markForCheck();

    // El backend agrega solo esta variante (sumando unidades si ya estaba) y
    // valida solo esta variante: un ítem del carrito que dejó de estar
    // disponible no impide agregar otros productos.
    this.cartService.addItem(variant.id, quantity).subscribe({
      next: () => {
        this.addingToCart = false;
        // Aviso no bloqueante con el botón «Ir al carrito»: no redirige, la persona sigue navegando.
        this.toast.show({
          key: 'cart-added',
          message: `Agregaste "${this.cartItemLabel(variant)}" al carrito`,
          detail: quantity === 1 ? '1 unidad' : `${quantity} unidades`,
          action: { label: 'Ir al carrito', routerLink: '/cart' }
        });
        this.cdr.markForCheck();
      },
      error: error => {
        this.addingToCart = false;
        this.cartError = apiErrorMessage(
          error,
          'No se pudo agregar el producto al carrito.',
          { quantity: 'cantidad', productVariantId: 'variante' }
        );
        this.cdr.markForCheck();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Acciones administrativas
  // ---------------------------------------------------------------------------

  goBack(): void {
    void this.router.navigateByUrl(this.backRoute);
  }

  editProduct(): void {
    if (!this.product || !this.product.active) {
      return;
    }

    this.router.navigate(['/management/products', this.product.id, 'edit']);
  }

  deleteProduct(): void {
    if (!this.product || !this.canDeleteProduct || this.deletingProduct) {
      return;
    }

    this.pendingConfirmation = { type: 'delete-product' };
    this.cdr.markForCheck();
  }

  private confirmDeleteProduct(): void {
    if (!this.product || !this.canDeleteProduct || this.deletingProduct) {
      return;
    }

    this.deletingProduct = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.cdr.markForCheck();

    this.productService.deleteProduct(this.product.id).subscribe({
      next: response => {
        const variantsCount = response.disabledVariants?.length ?? 0;

        if (this.product) {
          this.product.active = false;
        }

        this.deletingProduct = false;
        this.successMessage = variantsCount > 0
          ? `Producto deshabilitado. También se deshabilitaron ${variantsCount} variante(s).`
          : 'Producto deshabilitado correctamente.';

        this.loadVariants(this.product!.id);
        this.cdr.markForCheck();
      },
      error: error => {
        this.deletingProduct = false;
        this.errorMessage = this.resolveError(error, 'No se pudo deshabilitar el producto.');
        this.cdr.markForCheck();
      }
    });
  }

  activateProduct(): void {
    if (!this.product || this.product.active || this.activatingProduct) {
      return;
    }

    this.pendingConfirmation = { type: 'activate-product' };
    this.cdr.markForCheck();
  }

  private async confirmActivateProduct(): Promise<void> {
    if (!this.product || this.product.active || this.activatingProduct) {
      return;
    }

    // Las variantes no se reactivan solas: si hay inactivas, se pregunta
    // explícitamente, indicando cuántas son.
    const inactiveCount = this.inactiveVariants.length;
    const activateVariants = inactiveCount > 0 && await this.modal.confirm({
      title: 'Reactivar variantes',
      message: `Este producto tiene ${inactiveCount} variante(s) inactiva(s). ¿Querés reactivarlas también?`,
      detail: 'Si elegís "Solo el producto", no se podrá comprar hasta que reactives alguna variante.',
      confirmLabel: `Reactivar ${inactiveCount} variante(s)`,
      cancelLabel: 'Solo el producto',
      variant: 'confirm'
    });

    this.activatingProduct = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.cdr.markForCheck();

    this.productService.activateProduct(this.product.id, activateVariants).subscribe({
      next: () => {
        if (this.product) {
          this.product.active = true;
        }

        this.activatingProduct = false;
        this.successMessage = activateVariants
          ? 'Producto y variantes activados correctamente.'
          : 'Producto activado correctamente. Las variantes continúan inactivas hasta reactivarlas.';
        this.loadVariants(this.product!.id);
        this.cdr.markForCheck();
      },
      error: error => {
        this.activatingProduct = false;
        this.errorMessage = this.resolveError(
          error,
          'No se pudo activar el producto. Verificá que su proveedor, categoría y marca estén activos.'
        );
        this.cdr.markForCheck();
      }
    });
  }

  editVariant(variant: ProductVariant): void {
    if (!variant.active || !this.canEditVariant) {
      return;
    }

    this.editingVariant = variant;
    this.variantForm = {
      attribute: variant.attribute,
      price: Number(variant.price),
      stock: variant.stock,
      wholesalePrice: variant.wholesalePrice != null ? Number(variant.wholesalePrice) : null,
      wholesaleMinQty: variant.wholesaleMinQty
    };
    this.variantError = '';
    this.cdr.markForCheck();
  }

  cancelEditVariant(): void {
    if (this.savingVariant) {
      return;
    }

    this.editingVariant = null;
    this.variantError = '';
    this.cdr.markForCheck();
  }

  saveVariant(): void {
    const variant = this.editingVariant;

    if (!variant || !this.product || this.savingVariant) {
      return;
    }

    const error = this.validateVariantForm();

    if (error) {
      this.variantError = error;
      this.cdr.markForCheck();
      return;
    }

    const request: ProductVariantRequest = {
      attribute: this.variantForm.attribute.trim(),
      price: Number(this.variantForm.price),
      stock: Number(this.variantForm.stock),
      wholesalePrice: this.variantForm.wholesalePrice != null
        ? Number(this.variantForm.wholesalePrice)
        : null,
      wholesaleMinQty: this.variantForm.wholesaleMinQty,
      productId: this.product.id
    };

    this.savingVariant = true;
    this.variantError = '';
    this.cdr.markForCheck();

    this.variantService.updateVariant(variant.id, request).subscribe({
      next: () => {
        this.savingVariant = false;
        this.editingVariant = null;
        this.successMessage = 'Variante actualizada correctamente.';
        this.loadVariants(this.product!.id);
        this.cdr.markForCheck();
      },
      error: error => {
        this.savingVariant = false;
        this.variantError = this.resolveError(error, 'No se pudo actualizar la variante.');
        this.cdr.markForCheck();
      }
    });
  }

  private validateVariantForm(): string {
    // Mismas reglas que ProductVariantRequestDTO en el backend.
    return validateVariantInput(this.variantForm);
  }

  deleteVariant(variant: ProductVariant): void {
    if (!variant.active || !this.canDeleteVariant || this.deletingVariantId) {
      return;
    }

    this.pendingConfirmation = { type: 'delete-variant', variant };
    this.cdr.markForCheck();
  }

  private confirmDeleteVariant(variant: ProductVariant): void {
    this.deletingVariantId = variant.id;
    this.errorMessage = '';
    this.successMessage = '';
    this.cdr.markForCheck();

    this.variantService.deleteVariant(variant.id).subscribe({
      next: () => {
        this.deletingVariantId = null;
        this.successMessage = 'Variante deshabilitada correctamente.';
        this.loadVariants(this.product!.id);
        this.cdr.markForCheck();
      },
      error: error => {
        this.deletingVariantId = null;
        this.errorMessage = this.resolveError(error, 'No se pudo deshabilitar la variante.');
        this.cdr.markForCheck();
      }
    });
  }

  activateVariant(variant: ProductVariant): void {
    if (variant.active || !this.canActivateVariant || this.activatingVariantId) {
      return;
    }

    if (!this.product?.active) {
      this.errorMessage = 'Para reactivar una variante, primero reactivá el producto.';
      this.cdr.markForCheck();
      return;
    }

    this.pendingConfirmation = { type: 'activate-variant', variant };
    this.cdr.markForCheck();
  }

  private confirmActivateVariant(variant: ProductVariant): void {
    this.activatingVariantId = variant.id;
    this.errorMessage = '';
    this.successMessage = '';
    this.cdr.markForCheck();

    this.variantService.activateVariant(variant.id).subscribe({
      next: () => {
        this.activatingVariantId = null;
        this.successMessage = 'Variante reactivada correctamente.';
        this.loadVariants(this.product!.id);
        this.cdr.markForCheck();
      },
      error: error => {
        this.activatingVariantId = null;
        this.errorMessage = this.resolveError(error, 'No se pudo reactivar la variante.');
        this.cdr.markForCheck();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Confirmación (diálogo de acciones destructivas/reactivables)
  // ---------------------------------------------------------------------------

  cancelPendingConfirmation(): void {
    this.pendingConfirmation = null;
    this.cdr.markForCheck();
  }

  executePendingConfirmation(): void {
    const pending = this.pendingConfirmation;

    if (!pending) {
      return;
    }

    this.pendingConfirmation = null;

    switch (pending.type) {
      case 'delete-product':
        this.confirmDeleteProduct();
        break;
      case 'activate-product':
        this.confirmActivateProduct();
        break;
      case 'delete-variant':
        this.confirmDeleteVariant(pending.variant);
        break;
      case 'activate-variant':
        this.confirmActivateVariant(pending.variant);
        break;
    }
  }

  get confirmationBusy(): boolean {
    return this.deletingProduct || this.activatingProduct ||
      !!this.deletingVariantId || !!this.activatingVariantId;
  }

  get confirmationTitle(): string {
    switch (this.pendingConfirmation?.type) {
      case 'delete-product': return 'Eliminar producto';
      case 'activate-product': return 'Reactivar producto';
      case 'delete-variant': return 'Eliminar variante';
      case 'activate-variant': return 'Reactivar variante';
      default: return '';
    }
  }

  get confirmationMessage(): string {
    const pending = this.pendingConfirmation;

    if (!pending) {
      return '';
    }

    switch (pending.type) {
      case 'delete-product':
        return `¿Querés deshabilitar el producto "${this.product?.name ?? ''}"? También se deshabilitarán sus variantes activas.`;
      case 'activate-product':
        return `¿Querés volver a activar el producto "${this.product?.name ?? ''}"?`;
      case 'delete-variant':
        return `¿Querés deshabilitar la variante "${pending.variant.attribute}"?`;
      case 'activate-variant':
        return `¿Querés volver a activar la variante "${pending.variant.attribute}"?`;
    }
  }

  get confirmationDetail(): string {
    const pending = this.pendingConfirmation;

    if (!pending) {
      return '';
    }

    switch (pending.type) {
      case 'delete-product':
        return 'El producto seguirá disponible en el historial, pero no podrá venderse.';
      case 'delete-variant':
        return 'La variante dejará de estar disponible para la venta.';
      default:
        return '';
    }
  }

  get confirmationWarning(): string {
    const pending = this.pendingConfirmation;

    if (!pending) {
      return '';
    }

    switch (pending.type) {
      case 'delete-product':
        return 'Si continuás, también se desactivarán todas las variantes activas del producto.';
      case 'delete-variant':
        // Se permite deshabilitar la última variante activa, avisando la consecuencia.
        return this.activeVariants.length === 1
          ? 'Es la última variante activa: si continuás, el producto deja de mostrarse en el catálogo hasta que reactives alguna variante.'
          : 'Si continuás, la variante quedará deshabilitada (eliminación lógica).';
      default:
        return '';
    }
  }

  get confirmationLabel(): string {
    const pending = this.pendingConfirmation;

    if (!pending) {
      return '';
    }

    switch (pending.type) {
      case 'delete-product':
      case 'delete-variant':
        return 'Eliminar';
      case 'activate-product':
      case 'activate-variant':
        return 'Reactivar';
    }
  }

  private resolveError(error: any, fallback: string): string {
    return apiErrorMessage(error, fallback, VARIANT_FIELD_LABELS);
  }

  private emptyVariantForm(): VariantEditForm {
    return {
      attribute: '',
      price: null,
      stock: null,
      wholesalePrice: null,
      wholesaleMinQty: null
    };
  }
}
