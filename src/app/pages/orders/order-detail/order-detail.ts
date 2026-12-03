import { CommonModule } from '@angular/common';
import { PromoNote } from '../../../shared/promo-note/promo-note';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import {
  CANCELLATION_REASON_LABELS,
  DELIVERY_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  DeliveryType,
  Order,
  OrderStatus
} from '../../../models/order';
import { OrderItem } from '../../../models/order-item';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  Payment,
  PaymentMethod,
  PaymentStatus
} from '../../../models/payment';
import { AuthService } from '../../../services/auth.service';
import { OrderService } from '../../../services/order.service';
import { PaymentService } from '../../../services/payment.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { MoneyPipe } from '../../../shared/money/money';

@Component({
  imports: [MoneyPipe, CommonModule, ReactiveFormsModule, RouterLink, PromoNote],
  selector: 'app-order-detail',
  styleUrl: './order-detail.css',
  templateUrl: './order-detail.html',
})
export class OrderDetail implements OnInit {

  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private orderService = inject(OrderService);
  private paymentService = inject(PaymentService);
  private authService = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);
  private modal = inject(ModalService);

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
    paymentMethod: ['CREDIT_CARD' as PaymentMethod, Validators.required]
  });

  paymentMethods = (Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map(value => ({
    value,
    label: PAYMENT_METHOD_LABELS[value]
  }));

  ngOnInit(): void {
    this.orderId = this.route.snapshot.paramMap.get('id') ?? '';
    this.created = this.route.snapshot.queryParamMap.get('created') === '1';
    this.replayed = this.route.snapshot.queryParamMap.get('replayed') === '1';
    this.userId = this.route.snapshot.queryParamMap.get('userId') ?? '';
    this.userName = this.route.snapshot.queryParamMap.get('userName') ?? '';

    this.loadOrder();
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
    return this.isStaff && this.userId
      ? { userId: this.userId, userName: this.userName }
      : {};
  }

  get canPay(): boolean {
    return this.order?.status === 'PENDING_PAYMENT'
      && !this.payment
      && this.authService.hasPermission('PAYMENT_CREATE');
  }

  get canCancel(): boolean {
    return this.order?.status === 'PENDING_PAYMENT'
      && this.authService.hasAnyPermission(['ORDER_CANCEL_OWN', 'ORDER_CANCEL_ANY']);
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
        this.successMessage = payment.status === 'APPROVED'
          ? 'El pago fue aprobado. Tu pedido quedó confirmado.'
          : 'El pago fue rechazado y el pedido quedó cancelado.';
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

  async cancelOrder(): Promise<void> {
    if (!this.order || this.cancelling) {
      return;
    }

    const confirmed = await this.modal.confirm({
      title: 'Cancelar pedido',
      message: '¿Querés cancelar este pedido?',
      detail: 'Esta acción no se puede deshacer.',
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
    const delivery = this.order?.delivery;

    if (!delivery) {
      return '';
    }

    const parts = [`${delivery.street} ${delivery.streetNumber}`.trim()];

    if (delivery.floor) parts.push(`Piso ${delivery.floor}`);
    if (delivery.apartmentNumber) parts.push(`Depto ${delivery.apartmentNumber}`);

    parts.push(`${delivery.city} · CP ${delivery.zipCode}`);

    return parts.join(', ');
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
