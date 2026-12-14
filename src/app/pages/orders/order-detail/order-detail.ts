import { ORDER_LIST_QUERY_KEYS } from '../order-list/order-filters';
import { CommonModule } from '@angular/common';
import { PromoNote } from '../../../shared/promo-note/promo-note';
import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

import {
  CANCELLATION_REASON_LABELS,
  DELIVERY_TYPE_LABELS,
  DeliveryType,
  Order,
  formatDeliveryAddress,
  paymentReviewNotice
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
import { PaymentConfirmation } from '../../../shared/payment-confirmation/payment-confirmation';
import { OrderSummaryPanel } from '../../../shared/order-summary/order-summary';
import { PaymentReviewPanel } from '../../../shared/payment-review/payment-review';
import { ReceiptButton } from '../../../shared/receipt/receipt-button';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { formatOrderNumber, orderStatusClass, orderStatusLabel } from '../../../shared/order-summary/order-format';

/** Espera entre consultas mientras Mercado Pago no confirma; agotadas, solo a pedido del cliente. */
export const VERIFY_DELAYS_MS = [3000, 5000, 5000, 10000, 10000, 15000, 30000, 30000];

@Component({
  imports: [PaymentConfirmation, MoneyPipe, CommonModule, ReactiveFormsModule, RouterLink, PromoNote, OrderSummaryPanel, PaymentReviewPanel, ReceiptButton],
  selector: 'app-order-detail',
  styleUrl: './order-detail.css',
  templateUrl: './order-detail.html',
})
export class OrderDetail implements OnInit, OnDestroy {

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

  /** El pago se confirmó mientras el cliente lo esperaba: se muestra la confirmación en lugar de la pantalla de pago. */
  confirmed = false;
  /** En qué está la verificación de un pago de Mercado Pago pendiente. `offline`: no se pudo consultar. */
  verification: 'checking' | 'stopped' | 'offline' = 'checking';
  /** Mercado Pago informa un pago en proceso. */
  inProgress = false;
  /** El cliente dijo que todavía no pagó: se vuelve a ofrecer el formulario. */
  payAnyway = false;
  querying = false;

  /** Ya se sabe qué pago tiene el pedido (o que no tiene ninguno): hasta entonces no se ofrece pagar. */
  paymentKnown = false;
  paymentFailed = false;

  private checks = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private verificationRequest: Subscription | null = null;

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
        this.stopVerification();
        this.order = null;
        this.payment = null;
        this.paymentKnown = false;
        this.paymentFailed = false;
        this.confirmed = false;
        this.payAnyway = false;
        this.inProgress = false;
        this.successMessage = '';
        this.paymentError = '';
        this.loadOrder();
      }
    });
  }

  ngOnDestroy(): void {
    this.stopVerification();
  }

  /** Al volver con «atrás» desde Mercado Pago el navegador puede restaurar la pantalla como estaba: se consulta. */
  @HostListener('window:pageshow', ['$event'])
  onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) {
      this.paying = false;
      // Lo restaurado puede ser anterior al pago: no se ofrece pagar hasta volver a consultar.
      this.paymentKnown = false;
      this.loadOrder(false);
    }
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

  /** Hay un cobro en revisión y el pedido no está pagado: no se paga, no se cancela ni se da por cancelado. */
  get awaitingReview(): boolean {
    return !!this.order?.paymentReview && this.order.status !== 'PAID';
  }

  get reviewNotice(): { title: string; message: string } | null {
    return this.order?.paymentReview ? paymentReviewNotice(this.order.paymentReview, this.order.status) : null;
  }

  get canPay(): boolean {
    return this.order?.status === 'PENDING_PAYMENT'
      && !this.awaitingReview
      && this.payment?.status !== 'APPROVED'
      && this.authService.hasPermission('PAYMENT_CREATE');
  }

  /** El cliente todavía tiene que pagar: se muestra la selección con el resumen a la derecha. */
  get checkoutView(): boolean {
    return !this.isStaff && this.paymentKnown && this.canPay && !this.verifying;
  }

  /** Hay un pago de Mercado Pago iniciado y sin confirmar: se verifica antes de invitar a pagar. */
  get awaitingConfirmation(): boolean {
    return !this.isStaff
      && this.canPay
      && this.payment?.paymentMethod === 'MERCADO_PAGO'
      && this.payment.status === 'PENDING';
  }

  get verifying(): boolean {
    return this.awaitingConfirmation && !this.payAnyway;
  }

  /** Botón «Actualizar estado»: una consulta por clic, nunca en paralelo. */
  checkNow(): void {
    this.checkPayment();
  }

  /** Vuelve al formulario. El enlace es el mismo y el backend consulta a Mercado Pago antes de entregarlo. */
  payNow(): void {
    this.payAnyway = true;
    this.paymentForm.patchValue({ paymentMethod: 'MERCADO_PAGO' });
  }

  private startVerification(): void {
    this.stopTimer();
    this.checks = 0;
    if (this.awaitingConfirmation) {
      this.checkPayment();
    }
  }

  private checkPayment(): void {
    if (this.querying || !this.order) {
      return;
    }

    const id = this.order.id;
    this.stopTimer();
    this.querying = true;
    this.verification = 'checking';

    this.verificationRequest = this.paymentService.syncMercadoPago(id).pipe(
      // Aunque no se pueda consultar a Mercado Pago, el backend puede tener ya el resultado.
      catchError(() => of(null)),
      switchMap(sync => forkJoin({
        sync: of(sync),
        order: this.orderService.getOrderById(id),
        payment: this.paymentService.getByOrder(id)
      }))
    ).subscribe({
      next: ({ sync, order, payment }) => {
        this.querying = false;
        this.payment = payment;
        this.paymentKnown = true;
        this.showOrder(order);
        this.inProgress = sync?.inProgress ?? false;
        if (this.inProgress) {
          this.payAnyway = false;
        }

        if (this.awaitingConfirmation) {
          if (this.checks < VERIFY_DELAYS_MS.length) {
            this.timer = setTimeout(() => this.checkPayment(), VERIFY_DELAYS_MS[this.checks++]);
          } else {
            this.verification = 'stopped';
          }
        }
        this.cdr.markForCheck();
      },
      error: () => {
        // Sin conexión no se sabe nada nuevo: ni pagado ni rechazado.
        this.querying = false;
        this.verification = 'offline';
        this.cdr.markForCheck();
      }
    });
  }

  /** Aplica lo que informa el backend. La confirmación se muestra si el pedido pasó a pagado mientras se esperaba. */
  private showOrder(order: Order): void {
    const wasPending = this.order?.status === 'PENDING_PAYMENT';
    // Recién llegado desde Mercado Pago, aunque la vuelta no haya pasado por la pantalla de retorno.
    const fromMercadoPago = !this.order && this.mercadoPago.rememberedOrder() === order.id;
    this.order = order;

    if (!this.isStaff && order.status === 'PAID' && (wasPending || fromMercadoPago)) {
      this.confirmed = true;
      this.mercadoPago.forget();
      this.stopTimer();
    }
  }

  private stopTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private stopVerification(): void {
    this.stopTimer();
    this.verificationRequest?.unsubscribe();
    this.querying = false;
  }

  get canCancel(): boolean {
    // Con la transferencia avisada, el cliente tiene que comunicarse con la vinoteca y el personal cancela desde la
    // revisión del pago, con motivo.
    return this.order?.status === 'PENDING_PAYMENT'
      && !this.transferDeclared
      && !this.awaitingReview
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
        this.showOrder(order);
        this.loading = false;
        this.loadPayment(order.id);
        this.cdr.markForCheck();
      },
      error: error => {
        this.loading = false;
        this.errorMessage = apiErrorMessage(error, 'No se pudo cargar el pedido.');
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
        this.paymentError = apiErrorMessage(error, 'No se pudo procesar el pago.');
        this.refreshAfterConflict(error);
        this.cdr.markForCheck();
      }
    });
  }

  /** Un 409 es que el pedido cambió (por ejemplo, ya está pagado): la pantalla se pone al día. */
  private refreshAfterConflict(error: { status?: number }): void {
    if (error?.status === 409) {
      this.paymentKnown = false;
      this.loadOrder(false);
    }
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
          : apiErrorMessage(error, 'No se pudo iniciar el pago con Mercado Pago.');
        this.refreshAfterConflict(error);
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
        this.errorMessage = apiErrorMessage(error, 'No se pudo cancelar el pedido.');
        this.cdr.markForCheck();
      }
    });
  }

  readonly statusLabel = orderStatusLabel;
  readonly statusClass = orderStatusClass;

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

  readonly orderNumber = formatOrderNumber;

  itemTitle(item: OrderItem): string {
    return item.productName || `Variante ${item.productVariantId.slice(0, 8).toUpperCase()}`;
  }

  trackByItem(_index: number, item: OrderItem): string {
    return item.id;
  }

  retryPayment(): void {
    if (this.order) {
      this.loadPayment(this.order.id);
    }
  }

  private loadPayment(orderId: string): void {
    this.paymentFailed = false;

    if (!this.authService.hasPermission('PAYMENT_READ')) {
      this.payment = null;
      this.paymentKnown = true;
      return;
    }

    this.paymentService.getByOrder(orderId).subscribe({
      next: payment => {
        this.payment = payment;
        this.paymentKnown = true;
        this.startVerification();
        this.cdr.markForCheck();
      },
      error: error => {
        // Un 404 es que no hay pago. Con otro error no se sabe, y sin saberlo no se ofrece pagar.
        this.paymentKnown = error?.status === 404;
        this.paymentFailed = !this.paymentKnown;
        if (this.paymentFailed) {
          // No bloquea la vista del pedido.
          console.error('No se pudo obtener el pago del pedido:', error);
        }

        this.payment = null;
        this.cdr.markForCheck();
      }
    });
  }

}
