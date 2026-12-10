import { ORDER_LIST_QUERY_KEYS } from '../order-list/order-filters';
import { CommonModule } from '@angular/common';
import { PromoNote } from '../../../shared/promo-note/promo-note';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import {
  CANCELLATION_REASON_LABELS,
  DELIVERY_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  DeliveryType,
  Order,
  OrderStatus,
  formatDeliveryAddress
} from '../../../models/order';
import { OrderItem } from '../../../models/order-item';
import {
  AVAILABLE_PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  Payment,
  PaymentMethod,
  PaymentStatus
} from '../../../models/payment';
import { MERCADO_PAGO_CONFIG } from '../../../config/mercadopago';
import { AuthService } from '../../../services/auth.service';
import { MercadoPagoCheckoutService } from '../../../services/mercadopago-checkout';
import { OrderService } from '../../../services/order.service';
import { PaymentService } from '../../../services/payment.service';
import { TransferSettingsService } from '../../../services/transfer-settings.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { MoneyPipe } from '../../../shared/money/money';
import { OrderSummaryPanel } from '../../../shared/order-summary/order-summary';
import { PaymentReviewPanel } from '../../../shared/payment-review/payment-review';
import { ReceiptButton } from '../../../shared/receipt/receipt-button';

@Component({
  imports: [MoneyPipe, CommonModule, ReactiveFormsModule, RouterLink, PromoNote, OrderSummaryPanel, PaymentReviewPanel, ReceiptButton],
  selector: 'app-order-detail',
  styleUrl: './order-detail.css',
  templateUrl: './order-detail.html',
})
export class OrderDetail implements OnInit {

  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private orderService = inject(OrderService);
  private paymentService = inject(PaymentService);
  private transferSettings = inject(TransferSettingsService);
  private authService = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);
  private modal = inject(ModalService);
  private mercadoPago = inject(MercadoPagoCheckoutService);

  /** Mercado Pago se ofrece solo si la configuración lo habilita (apagado por defecto). */
  readonly mercadoPagoEnabled = inject(MERCADO_PAGO_CONFIG).enabled;

  order: Order | null = null;
  payment: Payment | null = null;

  loading = true;
  paying = false;
  cancelling = false;

  errorMessage = '';
  paymentError = '';
  successMessage = '';

  created = false;
  replayed = false;

  userId = '';
  userName = '';

  private orderId = '';

  paymentForm = this.fb.group({
    paymentMethod: ['TRANSFER' as PaymentMethod, Validators.required]
  });

  /** Falso mientras la vinoteca no haya cargado sus datos de cobro. */
  transferAvailable = true;

  paymentMethods = AVAILABLE_PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_METHOD_LABELS[value] }));

  ngOnInit(): void {
    this.orderId = this.route.snapshot.paramMap.get('id') ?? '';
    this.created = this.route.snapshot.queryParamMap.get('created') === '1';
    this.replayed = this.route.snapshot.queryParamMap.get('replayed') === '1';
    this.userId = this.route.snapshot.queryParamMap.get('userId') ?? '';
    this.userName = this.route.snapshot.queryParamMap.get('userName') ?? '';

    this.loadOrder();
    this.checkTransferAvailability();

    // Desde la campanita se puede pasar de un pedido a otro sin salir de la pantalla.
    this.route.paramMap?.subscribe(params => {
      const id = params.get('id') ?? '';
      if (id && id !== this.orderId) {
        this.orderId = id;
        this.payment = null;
        this.successMessage = '';
        this.loadOrder();
      }
    });
  }

  get canReviewPayments(): boolean {
    return this.isStaff && this.authService.hasPermission('PAYMENT_CONFIRM');
  }

  private checkTransferAvailability(): void {
    if (!this.authService.hasPermission('PAYMENT_CREATE')) {
      return;
    }

    // Si la consulta falla se deja la opción: el backend la rechaza igual si no corresponde.
    this.transferSettings.isAvailable().subscribe({
      next: available => {
        this.transferAvailable = available;
        if (!available) {
          this.paymentMethods = this.paymentMethods.filter(method => method.value !== 'TRANSFER');
          // Sin transferencia, con Mercado Pago habilitado es la única opción: queda elegida.
          if (this.mercadoPagoEnabled) {
            this.paymentForm.patchValue({ paymentMethod: 'MERCADO_PAGO' });
          }
        }
        this.cdr.markForCheck();
      },
      error: () => undefined
    });
  }

  /** El pedido tiene desglose (posterior a la V6) y hubo descuentos: se muestran «Subtotal sin descuentos» y «Descuentos». */
  get hasDiscounts(): boolean {
    return (this.order?.promotionsDiscountTotal ?? 0) > 0 && this.order?.itemsOriginalTotal != null;
  }

  get isStaff(): boolean {
    return this.authService.hasRole('ROLE_ADMIN') || this.authService.hasRole('ROLE_EMPLOYEE');
  }

  get listPath(): string {
    return this.isStaff ? '/management/orders' : '/orders';
  }

  get listQueryParams(): Record<string, string> {
    return this.isStaff
      ? Object.fromEntries(ORDER_LIST_QUERY_KEYS
        .map(key => [key, this.route.snapshot.queryParamMap.get(key)])
        .filter(([, value]) => !!value))
      : {};
  }

  get canPay(): boolean {
    return this.order?.status === 'PENDING_PAYMENT'
      && this.payment?.status !== 'APPROVED'
      && this.authService.hasPermission('PAYMENT_CREATE');
  }

  /** El cliente todavía tiene que pagar: se muestra la selección con el resumen a la derecha. */
  get checkoutView(): boolean {
    return !this.isStaff && this.canPay;
  }

  get canCancel(): boolean {
    // Con la transferencia avisada, el cliente tiene que comunicarse con la vinoteca y el personal cancela desde la
    // revisión del pago, con motivo.
    return this.order?.status === 'PENDING_PAYMENT'
      && !this.transferDeclared
      && this.authService.hasAnyPermission(['ORDER_CANCEL_OWN', 'ORDER_CANCEL_ANY']);
  }

  /** Hay una transferencia elegida y todavía sin confirmar. */
  get hasPendingTransfer(): boolean {
    return this.order?.status === 'PENDING_PAYMENT'
      && this.payment?.paymentMethod === 'TRANSFER'
      && this.payment.status === 'PENDING';
  }

  get transferDeclared(): boolean {
    return this.hasPendingTransfer && !!this.payment?.transferDeclaredAt;
  }

  loadOrder(showLoading = true): void {
    if (showLoading) {
      this.loading = true;
    }

    this.errorMessage = '';
    this.cdr.markForCheck();

    const operation = this.isStaff
      ? this.orderService.getAdminOrderById(this.orderId)
      : this.orderService.getOrderById(this.orderId);

    operation.subscribe({
      next: order => {
        this.order = order;
        this.loading = false;
        this.loadPayment(order.id);
        this.cdr.markForCheck();
      },
      error: error => {
        this.loading = false;
        this.errorMessage = this.resolveError(error, 'No se pudo cargar el pedido.');
        this.cdr.markForCheck();
      }
    });
  }

  pay(): void {
    if (!this.order || this.paying) {
      return;
    }

    if (this.paymentForm.value.paymentMethod === 'MERCADO_PAGO') {
      this.payWithMercadoPago();
      return;
    }

    this.paymentForm.markAllAsTouched();

    if (this.paymentForm.invalid) {
      return;
    }

    this.paying = true;
    this.paymentError = '';
    this.successMessage = '';
    this.cdr.markForCheck();

    this.paymentService.pay({
      orderId: this.order.id,
      paymentMethod: this.paymentForm.value.paymentMethod as PaymentMethod
    }).subscribe({
      next: payment => {
        this.paying = false;
        this.payment = payment;

        // Con transferencia, las instrucciones tienen su propia pantalla.
        if (!this.isStaff && payment.paymentMethod === 'TRANSFER') {
          this.router.navigate(['/orders', payment.orderId, 'transfer']);
          return;
        }

        this.successMessage = 'Registramos tu forma de pago. El pedido sigue pendiente hasta que se confirme el pago.';
        this.loadOrder(false);
        this.cdr.markForCheck();
      },
      error: error => {
        this.paying = false;
        this.paymentError = this.resolveError(error, 'No se pudo procesar el pago.');
        this.cdr.markForCheck();
      }
    });
  }

  /** Hay un medio elegido que se puede usar ahora. */
  get selectedMethodAvailable(): boolean {
    return this.paymentForm.value.paymentMethod === 'MERCADO_PAGO' ? this.mercadoPagoEnabled : this.transferAvailable;
  }

  /** Pide el enlace al backend y redirige a Mercado Pago; no registra ni aprueba nada desde acá. */
  private payWithMercadoPago(): void {
    if (!this.mercadoPagoEnabled || !this.order || this.isStaff) {
      return;
    }

    this.paying = true;
    this.paymentError = '';
    this.successMessage = '';
    this.cdr.markForCheck();

    this.mercadoPago.start(this.order.id).subscribe({
      // Con la redirección en curso se deja el botón bloqueado.
      error: error => {
        this.paying = false;
        this.paymentError = error?.status === 503
          ? 'Mercado Pago no está disponible en este momento.'
          : this.resolveError(error, 'No se pudo iniciar el pago con Mercado Pago.');
        this.cdr.markForCheck();
      }
    });
  }

  async cancelOrder(): Promise<void> {
    if (!this.order || this.cancelling) {
      return;
    }

    const confirmed = await this.modal.confirm({
      title: 'Cancelar pedido',
      message: '¿Querés cancelar este pedido?',
      detail: this.hasPendingTransfer
        ? 'Si ya hiciste la transferencia, no canceles el pedido: escribinos. Esta acción no se puede deshacer.'
        : 'Esta acción no se puede deshacer.',
      confirmLabel: 'Cancelar pedido',
      cancelLabel: 'Volver',
      variant: 'danger'
    });

    if (!confirmed) {
      return;
    }

    this.cancelling = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.cdr.markForCheck();

    this.orderService.cancelOrder(this.order.id).subscribe({
      next: () => {
        this.cancelling = false;
        this.successMessage = 'El pedido fue cancelado.';
        this.loadOrder(false);
        this.cdr.markForCheck();
      },
      error: error => {
        this.cancelling = false;
        this.errorMessage = this.resolveError(error, 'No se pudo cancelar el pedido.');
        this.cdr.markForCheck();
      }
    });
  }

  statusLabel(status: OrderStatus): string {
    return ORDER_STATUS_LABELS[status] ?? status;
  }

  statusClass(status: OrderStatus): string {
    return `status-${status.toLowerCase()}`;
  }

  deliveryLabel(deliveryType: DeliveryType): string {
    return DELIVERY_TYPE_LABELS[deliveryType] ?? deliveryType;
  }

  paymentStatusLabel(status: PaymentStatus): string {
    return PAYMENT_STATUS_LABELS[status] ?? status;
  }

  paymentMethodLabel(method: PaymentMethod): string {
    return PAYMENT_METHOD_LABELS[method] ?? method;
  }

  /** Motivo de la cancelación en palabras, si el pedido está cancelado. */
  get cancellationLabel(): string {
    const reason = this.order?.cancellationReason;

    return reason ? (CANCELLATION_REASON_LABELS[reason] ?? reason) : '';
  }

  /** Dirección de entrega guardada en el pedido, en una línea. */
  get deliveryAddressLine(): string {
    return formatDeliveryAddress(this.order?.delivery);
  }

  orderNumber(id: string): string {
    return `#${id.slice(0, 8).toUpperCase()}`;
  }

  itemTitle(item: OrderItem): string {
    return item.productName || `Variante ${item.productVariantId.slice(0, 8).toUpperCase()}`;
  }

  trackByItem(_index: number, item: OrderItem): string {
    return item.id;
  }

  private loadPayment(orderId: string): void {
    if (!this.authService.hasPermission('PAYMENT_READ')) {
      this.payment = null;
      return;
    }

    this.paymentService.getByOrder(orderId).subscribe({
      next: payment => {
        this.payment = payment;
        this.cdr.markForCheck();
      },
      error: error => {
        if (error?.status !== 404) {
          // No bloquea la vista del pedido: el pago es información complementaria.
          console.error('No se pudo obtener el pago del pedido:', error);
        }

        this.payment = null;
        this.cdr.markForCheck();
      }
    });
  }

  private resolveError(error: any, fallback: string): string {
    if (typeof error?.error === 'string' && error.error.trim()) {
      return error.error;
    }

    return error?.error?.message || fallback;
  }
}
