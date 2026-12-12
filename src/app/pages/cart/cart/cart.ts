import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription, concatMap, from, last } from 'rxjs';

import { Cart as CartModel, CartItem } from '../../../models/cart';
import { MAX_PENDING_ORDERS, Order } from '../../../models/order';
import { paymentDeadlineText } from '../../../models/order';
import { CartService } from '../../../services/cart.service';
import { OrderService } from '../../../services/order.service';
import { AuthService } from '../../../services/auth.service';
import { GuestCartTransfer } from '../../../services/guest-cart-transfer';
import { ModalService } from '../../../shared/modal/modal.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { discountLabel } from '../../../shared/offers/discount-label';
import { lineTotal, listPrice } from '../../../shared/offers/line-prices';
import { MIN_ITEM_QUANTITY, validateItemQuantity } from '../../../shared/validation/quantity-rules';
import { MoneyPipe } from '../../../shared/money/money';
import { formatOrderNumber } from '../../../shared/order-summary/order-format';

@Component({
  imports: [MoneyPipe, CommonModule, RouterLink],
  selector: 'app-cart',
  styleUrl: './cart.css',
  templateUrl: './cart.html',
})
export class Cart implements OnInit {

  readonly deadlineText = paymentDeadlineText;

  private cartService = inject(CartService);
  private orderService = inject(OrderService);
  private authService = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);
  private modal = inject(ModalService);
  readonly transfer = inject(GuestCartTransfer);

  readonly minQuantity = MIN_ITEM_QUANTITY;

  cart: CartModel | null = null;
  loading = false;
  errorMessage = '';
  successMessage = '';
  updatingItemId: string | null = null;
  removingItemId: string | null = null;
  removingUnavailable = false;
  clearingCart = false;

  /** Órdenes ya confirmadas que el cliente todavía puede pagar o cancelar. */
  pendingOrders: Order[] = [];
  cancellingOrderId: string | null = null;
  readonly maxPendingOrders = MAX_PENDING_ORDERS;

  /** Error de cantidad de cada ítem, por id de variante. */
  quantityErrors: Record<string, string> = {};

  private subscription?: Subscription;

  get loggedIn(): boolean {
    return this.authService.isLoggedIn();
  }

  /** Sin sesión: se muestra el carrito de invitado (guardado en este navegador). */
  get isGuest(): boolean {
    return !this.authService.isLoggedIn();
  }

  /** Reintenta pasar a la cuenta los productos de invitado que quedaron pendientes. */
  retryTransfer(): void {
    void this.transfer.retry();
  }

  /** Unidades que se van a comprar: solo cuentan los ítems disponibles. */
  get totalUnits(): number {
    return (this.cart?.cartItems ?? [])
      .filter(item => item.available)
      .reduce((sum, item) => sum + item.quantity, 0);
  }

  get hasUnavailableItems(): boolean {
    return (this.cart?.cartItems ?? []).some(item => !item.available);
  }

  /** Ítems que solo se pueden quitar: inactivos o sin stock. */
  get removableItems(): CartItem[] {
    return (this.cart?.cartItems ?? []).filter(item => this.isLocked(item));
  }

  get canCheckout(): boolean {
    return !!this.cart && this.cart.purchasable;
  }

  ngOnInit(): void {
    this.subscription = this.cartService.cart$.subscribe(cart => {
      this.cart = cart;
      this.cdr.markForCheck();
    });

    this.loadCart();

    // Las órdenes son de la cuenta: el invitado no tiene.
    if (this.loggedIn) {
      this.loadPendingOrders();
    }
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  loadCart(): void {
    this.loading = true;
    this.errorMessage = '';

    this.cartService.getCartOrNull().subscribe({
      next: cart => {
        this.loading = false;

        if (!cart) {
          this.errorMessage = '';
        }

        this.cdr.markForCheck();
      },
      error: error => {
        this.loading = false;
        this.errorMessage = this.resolveError(error, 'No se pudo cargar el carrito.');
        this.cdr.markForCheck();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Órdenes pendientes de pago
  // ---------------------------------------------------------------------------

  /**
   * Una orden confirmada es independiente del carrito: conserva sus
   * productos, cantidades y precios aunque el carrito cambie. Acá solo se
   * muestra para que el cliente pueda retomarla.
   */
  loadPendingOrders(): void {
    this.orderService.getMyPendingOrders().subscribe({
      next: orders => {
        this.pendingOrders = orders;
        this.cdr.markForCheck();
      },
      error: () => {
        // El carrito sigue siendo utilizable aunque no se puedan listar.
        this.pendingOrders = [];
        this.cdr.markForCheck();
      }
    });
  }

  get pendingLimitReached(): boolean {
    return this.pendingOrders.length >= this.maxPendingOrders;
  }

  orderNumber(order: Order): string {
    return formatOrderNumber(order.id);
  }

  async cancelPendingOrder(order: Order): Promise<void> {
    if (this.cancellingOrderId) {
      return;
    }

    const confirmed = await this.modal.confirm({
      title: 'Cancelar orden',
      message: `¿Querés cancelar la orden ${this.orderNumber(order)}?`,
      detail: 'Los productos reservados vuelven a estar disponibles. Esta acción no se puede deshacer.',
      confirmLabel: 'Cancelar orden',
      cancelLabel: 'Volver',
      variant: 'danger'
    });

    if (!confirmed) {
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';
    this.cancellingOrderId = order.id;
    this.cdr.markForCheck();

    this.orderService.cancelOrder(order.id).subscribe({
      next: () => {
        this.cancellingOrderId = null;
        this.successMessage = `Se canceló la orden ${this.orderNumber(order)}.`;
        this.loadPendingOrders();
        // El stock liberado puede cambiar la disponibilidad del carrito actual.
        this.loadCart();
        this.cdr.markForCheck();
      },
      error: error => {
        this.cancellingOrderId = null;
        this.errorMessage = this.resolveError(error, 'No se pudo cancelar la orden.');
        this.loadPendingOrders();
        this.cdr.markForCheck();
      }
    });
  }

  trackByOrder(_index: number, order: Order): string {
    return order.id;
  }

  // ---------------------------------------------------------------------------
  // Disponibilidad
  // ---------------------------------------------------------------------------

  /** Un ítem inactivo o sin stock no admite cambios de cantidad: solo quitarlo. */
  isLocked(item: CartItem): boolean {
    return item.availability === 'VARIANT_INACTIVE'
      || item.availability === 'PRODUCT_INACTIVE'
      || item.availability === 'OUT_OF_STOCK';
  }

  canIncrease(item: CartItem): boolean {
    return !this.isLocked(item) && item.quantity < item.availableStock;
  }

  canDecrease(item: CartItem): boolean {
    return !this.isLocked(item) && item.quantity > this.minQuantity;
  }

  availabilityLabel(item: CartItem): string {
    switch (item.availability) {
      case 'VARIANT_INACTIVE':
      case 'PRODUCT_INACTIVE':
        return 'No disponible';
      case 'OUT_OF_STOCK':
        return 'Sin stock';
      case 'INSUFFICIENT_STOCK':
        return `Quedan ${item.availableStock}`;
      default:
        return '';
    }
  }

  availabilityHint(item: CartItem): string {
    switch (item.availability) {
      case 'VARIANT_INACTIVE':
      case 'PRODUCT_INACTIVE':
        return 'Este producto ya no está a la venta. Quitalo para poder finalizar la compra.';
      case 'OUT_OF_STOCK':
        return 'No quedan unidades de este producto. Quitalo para poder finalizar la compra.';
      case 'INSUFFICIENT_STOCK':
        return `Solo quedan ${item.availableStock} unidad(es). Bajá la cantidad para poder finalizar la compra.`;
      default:
        return '';
    }
  }

  // ---------------------------------------------------------------------------
  // Cantidades
  // ---------------------------------------------------------------------------

  changeQuantity(item: CartItem, delta: number): void {
    this.submitQuantity(item, item.quantity + delta);
  }

  setQuantity(item: CartItem, input: HTMLInputElement): void {
    const error = validateItemQuantity(input.value, item.availableStock);

    if (error) {
      // El valor inválido no se convierte en otra cantidad: se informa y el
      // campo vuelve a mostrar la cantidad que realmente tiene el carrito.
      this.quantityErrors[item.productVariantId] = error;
      input.value = String(item.quantity);
      this.cdr.markForCheck();
      return;
    }

    this.submitQuantity(item, Number(input.value));
  }

  /** Baja la cantidad al stock que queda, para un ítem con stock insuficiente. */
  adjustToAvailable(item: CartItem): void {
    this.submitQuantity(item, item.availableStock);
  }

  private submitQuantity(item: CartItem, quantity: number): void {
    this.errorMessage = '';
    this.successMessage = '';

    const error = validateItemQuantity(quantity, item.availableStock);

    if (error) {
      this.quantityErrors[item.productVariantId] = error;
      this.cdr.markForCheck();
      return;
    }

    delete this.quantityErrors[item.productVariantId];

    if (quantity === item.quantity) {
      this.cdr.markForCheck();
      return;
    }

    this.updatingItemId = item.productVariantId;
    this.cdr.markForCheck();

    this.cartService.updateItemQuantity(item.productVariantId, quantity).subscribe({
      next: () => {
        this.updatingItemId = null;
        this.cdr.markForCheck();
      },
      error: error => {
        this.updatingItemId = null;
        this.quantityErrors[item.productVariantId] =
          this.resolveError(error, 'No se pudo actualizar la cantidad.');
        this.loadCart();
        this.cdr.markForCheck();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Quitar productos
  // ---------------------------------------------------------------------------

  async removeItem(item: CartItem): Promise<void> {
    if (this.removingItemId || this.updatingItemId || this.removingUnavailable) {
      return;
    }

    const confirmed = await this.modal.confirm({
      title: 'Quitar producto',
      message: `¿Querés quitar "${item.productName}" del carrito?`,
      confirmLabel: 'Quitar',
      cancelLabel: 'Cancelar',
      variant: 'danger'
    });

    if (!confirmed) {
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';
    this.removingItemId = item.productVariantId;
    this.cdr.markForCheck();

    this.cartService.removeItem(item.productVariantId).subscribe({
      next: cart => {
        this.removingItemId = null;
        delete this.quantityErrors[item.productVariantId];
        this.cart = cart.cartItems.length > 0 ? cart : null;
        this.successMessage = 'Producto eliminado del carrito.';
        this.cdr.markForCheck();
      },
      error: error => {
        this.removingItemId = null;
        this.errorMessage = this.resolveError(error, 'No se pudo eliminar el producto.');
        this.cdr.markForCheck();
      }
    });
  }

  /** Quita de una vez todos los ítems inactivos o sin stock. */
  async removeUnavailableItems(): Promise<void> {
    const items = this.removableItems;

    if (items.length === 0 || this.removingUnavailable || this.removingItemId || this.updatingItemId) {
      return;
    }

    const confirmed = await this.modal.confirm({
      title: 'Quitar productos no disponibles',
      message: `¿Querés quitar ${items.length} producto(s) que ya no se pueden comprar?`,
      confirmLabel: 'Quitar',
      cancelLabel: 'Cancelar',
      variant: 'danger'
    });

    if (!confirmed) {
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';
    this.removingUnavailable = true;
    this.cdr.markForCheck();

    from(items).pipe(
      concatMap(item => this.cartService.removeItem(item.productVariantId)),
      last()
    ).subscribe({
      next: cart => {
        this.removingUnavailable = false;
        this.cart = cart.cartItems.length > 0 ? cart : null;
        this.successMessage = 'Se quitaron los productos no disponibles.';
        this.cdr.markForCheck();
      },
      error: error => {
        this.removingUnavailable = false;
        this.errorMessage = this.resolveError(error, 'No se pudieron quitar los productos no disponibles.');
        this.loadCart();
        this.cdr.markForCheck();
      }
    });
  }

  clearCart(): void {
    if (!this.cart || this.clearingCart) {
      return;
    }

    this.clearingCart = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.cdr.markForCheck();

    this.cartService.clearCart().subscribe({
      next: () => {
        this.clearingCart = false;
        this.cart = null;
        this.quantityErrors = {};
        this.successMessage = 'Se vació el carrito.';
        this.cdr.markForCheck();
      },
      error: error => {
        this.clearingCart = false;
        this.errorMessage = this.resolveError(error, 'No se pudo vaciar el carrito.');
        this.cdr.markForCheck();
      }
    });
  }

  /** Importe final de la línea y precio de lista: salen del backend (ver shared/offers/line-prices). */
  readonly lineTotal = lineTotal;
  readonly listPrice = listPrice;

  /** «Promoción 2x1», «Descuento aplicado» o «Precio mayorista» (nunca el nombre interno de la promoción). */
  discountText(item: CartItem): string | null {
    return discountLabel(item);
  }

  hasDiscount(item: CartItem): boolean {
    return (item.discountAmount ?? 0) > 0;
  }

  /** Hay descuentos en los ítems disponibles: se muestra «Subtotal sin descuentos» y «Descuentos». */
  get hasDiscounts(): boolean {
    return (this.cart?.promotionsDiscountTotal ?? 0) > 0 && this.cart?.itemsOriginalTotal != null;
  }

  trackByVariant(_index: number, item: CartItem): string {
    return item.productVariantId;
  }

  private resolveError(error: any, fallback: string): string {
    return apiErrorMessage(error, fallback, { quantity: 'cantidad' });
  }
}
