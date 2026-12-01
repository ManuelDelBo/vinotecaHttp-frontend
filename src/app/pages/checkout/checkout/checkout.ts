import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Address } from '../../../models/address';
import { Cart as CartModel, CartItem } from '../../../models/cart';
import { CheckoutRequest, DeliveryType } from '../../../models/order';
import { AddressService } from '../../../services/address.service';
import { CartService } from '../../../services/cart.service';
import { GuestCartTransfer } from '../../../services/guest-cart-transfer';
import { PromoNote } from '../../../shared/promo-note/promo-note';
import { OrderService } from '../../../services/order.service';
import { UserService } from '../../../services/user.service';
import { AddressDialog } from '../../../shared/address-dialog/address-dialog';

const IDEMPOTENCY_STORAGE_KEY = 'vinoteca.checkout.idempotency';

@Component({
  imports: [CommonModule, ReactiveFormsModule, RouterLink, AddressDialog, PromoNote],
  selector: 'app-checkout',
  styleUrl: './checkout.css',
  templateUrl: './checkout.html',
})
export class Checkout implements OnInit {

  private fb = inject(FormBuilder);
  private cartService = inject(CartService);
  private guestTransfer = inject(GuestCartTransfer);
  private orderService = inject(OrderService);
  private addressService = inject(AddressService);
  private userService = inject(UserService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  form = this.fb.group({
    deliveryType: ['DELIVERY' as DeliveryType, Validators.required],
    addressId: ['']
  });

  cart: CartModel | null = null;
  addresses: Address[] = [];

  loading = true;
  loadingAddresses = false;
  submitting = false;

  errorMessage = '';
  showAddressError = false;
  /** Popup para agregar un domicilio sin salir del checkout. */
  showAddressDialog = false;
  /** El backend rechazó el pedido por el máximo de órdenes pendientes. */
  pendingLimitReached = false;

  ngOnInit(): void {
    this.form.get('deliveryType')?.valueChanges.subscribe(() => {
      if (this.isDelivery && !this.form.value.addressId && this.addresses.length > 0) {
        this.form.patchValue({ addressId: this.addresses[0].externalId });
      }

      this.cdr.markForCheck();
    });

    this.form.get('addressId')?.valueChanges.subscribe(() => {
      this.showAddressError = false;
      this.cdr.markForCheck();
    });

    // Si recién se inició sesión con un carrito de invitado, se espera a que termine de pasar a la cuenta.
    this.loading = true;
    this.guestTransfer.whenIdle().then(() => {
      this.loadCart();
      this.cdr.markForCheck();
    });
    this.loadAddresses();
  }

  get isDelivery(): boolean {
    return this.form.value.deliveryType === 'DELIVERY';
  }

  /** Unidades que se van a comprar: solo cuentan los ítems disponibles. */
  get totalUnits(): number {
    return (this.cart?.cartItems ?? [])
      .filter(item => item.available)
      .reduce((sum, item) => sum + item.quantity, 0);
  }

  /** El pedido solo se puede confirmar si todos los ítems están disponibles. */
  get canConfirm(): boolean {
    return !!this.cart && this.cart.purchasable;
  }

  get unavailableItems(): CartItem[] {
    return (this.cart?.cartItems ?? []).filter(item => !item.available);
  }

  loadCart(): void {
    this.loading = true;
    this.errorMessage = '';

    this.cartService.getCartOrNull().subscribe({
      next: cart => {
        this.cart = cart;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: error => {
        this.loading = false;
        this.errorMessage = this.resolveError(error, 'No se pudo cargar el carrito.');
        this.cdr.markForCheck();
      }
    });
  }

  loadAddresses(): void {
    this.loadingAddresses = true;

    this.userService.getMe().subscribe({
      next: user => {
        this.addressService.getAddressesByUser(user.id).subscribe({
          next: addresses => {
            this.addresses = addresses;
            this.loadingAddresses = false;

            if (this.isDelivery && !this.form.value.addressId && addresses.length > 0) {
              this.form.patchValue({ addressId: addresses[0].externalId });
            }

            this.cdr.markForCheck();
          },
          error: () => {
            this.loadingAddresses = false;
            this.addresses = [];
            this.cdr.markForCheck();
          }
        });
      },
      error: () => {
        this.loadingAddresses = false;
        this.addresses = [];
        this.cdr.markForCheck();
      }
    });
  }

  openAddressDialog(): void {
    this.showAddressDialog = true;
    this.cdr.markForCheck();
  }

  closeAddressDialog(): void {
    this.showAddressDialog = false;
    this.cdr.markForCheck();
    this.focusAddAddressButton();
  }

  /** Al cerrar el popup el foco vuelve al botón que lo abrió (Safari no enfoca los botones al hacer clic). */
  private focusAddAddressButton(): void {
    setTimeout(() => document.querySelector<HTMLElement>('[data-testid="add-address"]')?.focus());
  }

  /**
   * El domicilio nuevo se guardó en la cuenta: se suma a la lista y queda seleccionado. No hay navegación ni
   * se toca nada más del formulario, así que lo que ya estaba completado (tipo de entrega, etc.) no se pierde.
   */
  onAddressCreated(address: Address): void {
    this.addresses = [...this.addresses.filter(existing => existing.externalId !== address.externalId), address];
    this.form.patchValue({ addressId: address.externalId });
    this.showAddressError = false;
    this.showAddressDialog = false;
    this.cdr.markForCheck();
    this.focusAddAddressButton();
  }

  /** Importe final de la línea: lo calcula el backend. Solo si falta (respuesta sin desglose) se usa unitario × cantidad. */
  lineTotal(item: CartItem): number {
    return item.lineTotal ?? item.unitPrice * item.quantity;
  }

  listPrice(item: CartItem): number {
    return item.originalUnitPrice ?? item.unitPrice;
  }

  get hasDiscounts(): boolean {
    return (this.cart?.promotionsDiscountTotal ?? 0) > 0 && this.cart?.itemsOriginalTotal != null;
  }

  trackByVariant(_index: number, item: CartItem): string {
    return item.productVariantId;
  }

  trackByAddress(_index: number, address: Address): string {
    return address.externalId;
  }

  confirm(): void {
    if (this.submitting) {
      return;
    }

    this.errorMessage = '';
    this.showAddressError = false;
    this.pendingLimitReached = false;

    if (!this.cart || this.cart.cartItems.length === 0) {
      this.errorMessage = 'No hay productos para confirmar.';
      this.cdr.markForCheck();
      return;
    }

    if (!this.cart.purchasable) {
      this.errorMessage = 'Hay productos que ya no se pueden comprar. Volvé al carrito para quitarlos o ajustarlos.';
      this.cdr.markForCheck();
      return;
    }

    if (this.isDelivery && !this.form.value.addressId) {
      this.showAddressError = true;
      this.errorMessage = 'Seleccioná una dirección de entrega.';
      this.cdr.markForCheck();
      return;
    }

    const request: CheckoutRequest = {
      deliveryType: this.form.value.deliveryType as DeliveryType,
      addressId: this.isDelivery ? this.form.value.addressId : null
    };

    const idempotencyKey = this.resolveIdempotencyKey(request);

    this.submitting = true;
    this.cdr.markForCheck();

    // Se envía SIEMPRE el total que se está viendo: si cambió, el backend no crea el pedido (409 CHECKOUT_PRICE_CHANGED).
    this.orderService.checkout(request, idempotencyKey, this.cart.totalAmount).subscribe({
      next: outcome => {
        this.submitting = false;
        this.clearIdempotencyKeys();
        this.cartService.clearLocalState();

        this.router.navigate(['/orders', outcome.order.id], {
          queryParams: outcome.replayed
            ? { replayed: '1' }
            : { created: '1' }
        });
      },
      error: error => {
        this.submitting = false;

        if (error?.status === 409 && error?.error?.code === 'CHECKOUT_PRICE_CHANGED') {
          // Los precios cambiaron desde que se cargó la página: no se creó ningún pedido (ni se tocó el stock ni el
          // carrito). Se muestran los dos importes, se recarga el carrito con los precios nuevos y la persona decide.
          // La clave de idempotencia se conserva: no hay pedido asociado.
          this.errorMessage = `Los precios cambiaron: el total era ${this.money(error.error.expectedTotal)} y ahora es `
            + `${this.money(error.error.currentTotal)}. Revisá el resumen y volvé a confirmar.`;
          this.refreshCart();
        } else if (error?.status === 409) {
          const backendMessage = this.resolveError(error, '');

          if (backendMessage.toLowerCase().includes('idempotency-key')) {
            this.discardIdempotencyKey(request);
            this.errorMessage = 'La operación cambió respecto del intento anterior. Volvé a confirmar el pedido.';
          } else if (backendMessage.includes('pendientes de pago')) {
            // Máximo de órdenes pendientes: el carrito no se toca y se
            // ofrece ir a pagar o cancelar alguna de las anteriores.
            this.errorMessage = backendMessage;
            this.pendingLimitReached = true;
          } else {
            this.errorMessage = backendMessage || 'No se pudo confirmar el pedido. Revisá el carrito y volvé a intentarlo.';
            // Algo cambió desde que se cargó la página (stock o disponibilidad):
            // se vuelve a leer el carrito para marcar qué producto es.
            this.refreshCart();
          }
        } else {
          this.errorMessage = this.resolveError(error, 'No se pudo confirmar el pedido.');
        }

        this.cdr.markForCheck();
      }
    });
  }

  private money(amount: number): string {
    return `$ ${Number(amount).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  /** Relee el carrito sin borrar el mensaje de error que se está mostrando. */
  private refreshCart(): void {
    this.cartService.getCartOrNull().subscribe({
      next: cart => {
        this.cart = cart;
        this.cdr.markForCheck();
      },
      error: () => {
        // Se conserva el carrito ya mostrado y el mensaje original.
      }
    });
  }

  private resolveIdempotencyKey(request: CheckoutRequest): string {
    const signature = this.signature(request);
    const keys = this.readIdempotencyKeys();

    if (keys[signature]) {
      return keys[signature];
    }

    const key = this.generateKey();
    keys[signature] = key;
    this.writeIdempotencyKeys(keys);

    return key;
  }

  private discardIdempotencyKey(request: CheckoutRequest): void {
    const keys = this.readIdempotencyKeys();
    delete keys[this.signature(request)];
    this.writeIdempotencyKeys(keys);
  }

  private signature(request: CheckoutRequest): string {
    return `${request.deliveryType}|${request.addressId ?? ''}`;
  }

  private readIdempotencyKeys(): Record<string, string> {
    try {
      const raw = sessionStorage.getItem(IDEMPOTENCY_STORAGE_KEY);
      return raw ? JSON.parse(raw) as Record<string, string> : {};
    } catch {
      return {};
    }
  }

  private writeIdempotencyKeys(keys: Record<string, string>): void {
    try {
      sessionStorage.setItem(IDEMPOTENCY_STORAGE_KEY, JSON.stringify(keys));
    } catch {
      // Si el navegador bloquea sessionStorage, la clave igual se reutiliza
      // durante la vida de esta instancia del componente.
    }
  }

  private clearIdempotencyKeys(): void {
    try {
      sessionStorage.removeItem(IDEMPOTENCY_STORAGE_KEY);
    } catch {
      // Sin acción: no hay nada que limpiar.
    }
  }

  private generateKey(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }

    return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }

  private resolveError(error: any, fallback: string): string {
    if (typeof error?.error === 'string' && error.error.trim()) {
      return error.error;
    }

    return error?.error?.message || fallback;
  }
}
