import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

import { Order, paymentReviewNotice } from '../../../models/order';
import { Payment } from '../../../models/payment';
import { MercadoPagoCheckoutService } from '../../../services/mercadopago-checkout';
import { OrderService } from '../../../services/order.service';
import { PaymentService } from '../../../services/payment.service';
import { PaymentConfirmation } from '../../../shared/payment-confirmation/payment-confirmation';

export type ReturnState = 'loading' | 'approved' | 'review' | 'pending' | 'failed' | 'cancelled' | 'unknown' | 'error';

/** Cuantas veces se consulta sola la pantalla (el webhook puede demorar) y cada cuanto. Despues, solo a pedido. */
export const MAX_AUTO_CHECKS = 4;
export const AUTO_CHECK_DELAY_MS = 5000;

/**
 * Pantalla a la que vuelve el cliente desde Mercado Pago (una sola ruta para exito, pendiente y fallo). Lo que la URL
 * traiga NO se lee ni cuenta: el resultado sale unicamente del estado que informa el backend. Antes de leerlo se le pide
 * que consulte a Mercado Pago, para no depender de que el aviso haya llegado.
 */
@Component({
    imports: [RouterLink, PaymentConfirmation],
    selector: 'app-mercadopago-return',
    styleUrl: './mercadopago-return.css',
    templateUrl: './mercadopago-return.html',
})
export class MercadoPagoReturn implements OnInit, OnDestroy {

    private orders = inject(OrderService);
    private payments = inject(PaymentService);
    private checkout = inject(MercadoPagoCheckoutService);
    private cdr = inject(ChangeDetectorRef);

    state: ReturnState = 'loading';
    orderId = '';
    order: Order | null = null;
    payment: Payment | null = null;
    checking = false;

    private autoChecks = 0;
    private timer: ReturnType<typeof setTimeout> | null = null;

    ngOnInit(): void {
        this.orderId = this.checkout.rememberedOrder() ?? '';

        if (!this.orderId) {
            this.state = 'unknown';
            return;
        }

        this.check(true);
    }

    ngOnDestroy(): void {
        this.stopTimer();
    }

    /** Boton «Actualizar estado»: una consulta por clic, sin limite de clics pero nunca en paralelo. */
    refresh(): void {
        this.stopTimer();
        this.check(false);
    }

    /** Solo si el pedido sigue vigente y no esta pagado. */
    get canRetry(): boolean {
        return this.state === 'failed' && this.order?.status === 'PENDING_PAYMENT';
    }

    get reviewNotice(): { title: string; message: string } {
        return paymentReviewNotice(this.order?.paymentReview ?? 'RECEIVED', this.order?.status ?? 'PENDING_PAYMENT');
    }

    private check(automatic: boolean): void {
        if (this.checking) {
            return;
        }

        this.checking = true;
        this.cdr.markForCheck();

        this.payments.syncMercadoPago(this.orderId).pipe(
            catchError(() => of(null)),
            switchMap(() => forkJoin({
                order: this.orders.getOrderById(this.orderId),
                // Sin pago todavia (404) equivale a pendiente.
                payment: this.payments.getByOrder(this.orderId).pipe(catchError(() => of(null)))
            }))
        ).subscribe({
            next: ({ order, payment }) => {
                this.checking = false;
                this.order = order;
                this.payment = payment;
                this.state = this.classify(order, payment);

                if (this.state === 'approved' || this.state === 'cancelled') {
                    this.checkout.forget();
                }

                // Cancelado tambien se vuelve a consultar: el aviso del cobro puede llegar despues que el cliente.
                if ((this.state === 'pending' || this.state === 'cancelled') && automatic && this.autoChecks < MAX_AUTO_CHECKS) {
                    this.autoChecks++;
                    this.timer = setTimeout(() => this.check(true), AUTO_CHECK_DELAY_MS);
                }

                this.cdr.markForCheck();
            },
            error: () => {
                this.checking = false;
                this.state = 'error';
                this.cdr.markForCheck();
            }
        });
    }

    private classify(order: Order, payment: Payment | null): ReturnState {
        // Solo el pedido pagado se confirma: si las dos lecturas se cruzan con la aprobacion, se vuelve a consultar.
        if (order.status === 'PAID') {
            return 'approved';
        }
        if (order.paymentReview) {
            return 'review';
        }
        if (order.status === 'CANCELLED') {
            return 'cancelled';
        }
        if (payment?.status === 'REJECTED') {
            return 'failed';
        }
        return 'pending';
    }

    private stopTimer(): void {
        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
}
