import { DatePipe } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { switchMap, tap } from 'rxjs';

import { CANCELLATION_REASON_LABELS } from '../../models/order';
import { OPERATION_STATE_LABELS, PaymentOperation, REVIEW_DECISION_LABELS } from '../../models/payment-management';
import { AuthService } from '../../services/auth.service';
import { OrderService } from '../../services/order.service';
import { PAYMENT_METHOD_LABELS } from '../../models/payment';
import { PaymentManagementService } from '../../services/payment-management.service';
import { ModalService } from '../modal/modal.service';
import { MoneyPipe } from '../money/money';
import { apiErrorMessage } from '../validation/api-error';

/** Estado del pago de un pedido para el personal, con la confirmación o el rechazo de una transferencia. */
@Component({
    selector: 'app-payment-review',
    imports: [DatePipe, FormsModule, MoneyPipe],
    templateUrl: './payment-review.html',
    styleUrl: './payment-review.css'
})
export class PaymentReviewPanel implements OnInit {

    private payments = inject(PaymentManagementService);
    private modal = inject(ModalService);
    private orders = inject(OrderService);
    private auth = inject(AuthService);

    @Input({ required: true }) orderId = '';
    @Output() readonly resolved = new EventEmitter<void>();

    readonly stateLabels = OPERATION_STATE_LABELS;
    readonly operation = signal<PaymentOperation | null>(null);
    readonly busy = signal(false);
    /** Qué se está escribiendo: el motivo de un rechazo o el de una cancelación. */
    readonly form = signal<'reject' | 'cancel' | null>(null);
    readonly decisionLabels = REVIEW_DECISION_LABELS;
    readonly error = signal('');
    reason = '';

    ngOnInit(): void {
        this.load();
    }

    get canCancelOrder(): boolean {
        return this.auth.hasPermission('ORDER_CANCEL_ANY');
    }

    cancellationLabel(reason: string | null): string {
        return reason ? ((CANCELLATION_REASON_LABELS as Record<string, string>)[reason] ?? reason) : '';
    }

    methodLabel(method: string): string {
        return (PAYMENT_METHOD_LABELS as Record<string, string>)[method] ?? method;
    }

    async confirm(): Promise<void> {
        const operation = this.operation();
        if (!operation || this.busy()) return;
        this.busy.set(true);

        const accepted = await this.modal.confirm({
            title: 'Confirmar el pago',
            message: `¿Verificaste que ingresó la transferencia del pedido ${operation.orderNumber}?`,
            warning: 'El pedido pasa a pagado y esta acción no se puede deshacer.',
            confirmLabel: 'Confirmar pago',
            cancelLabel: 'Volver'
        });

        if (!accepted) {
            this.busy.set(false);
            return;
        }

        this.send(this.payments.confirm(this.orderId));
    }

    reject(): void {
        if (this.busy()) return;
        if (!this.reason.trim()) {
            this.error.set('Escribí el motivo del rechazo.');
            return;
        }

        this.busy.set(true);
        this.send(this.payments.reject(this.orderId, this.reason.trim()));
    }

    cancelOrder(): void {
        if (this.busy()) return;
        if (!this.reason.trim()) {
            this.error.set('Escribí el motivo de la cancelación.');
            return;
        }

        this.busy.set(true);
        this.send(this.orders.cancelOrder(this.orderId, this.reason.trim()).pipe(
            tap(() => this.payments.changed.next()),
            switchMap(() => this.payments.detail(this.orderId))));
    }

    private send(request: ReturnType<PaymentManagementService['confirm']>): void {
        this.error.set('');
        request.subscribe({
            next: operation => {
                this.operation.set(operation);
                this.busy.set(false);
                this.form.set(null);
                this.reason = '';
                this.resolved.emit();
            },
            error: error => {
                // Otra persona pudo resolverlo antes: se vuelve a leer el estado real.
                this.error.set(apiErrorMessage(error, 'No se pudo registrar la revisión.'));
                this.busy.set(false);
                this.payments.changed.next();
                this.load();
                this.resolved.emit();
            }
        });
    }

    private load(): void {
        this.payments.detail(this.orderId).subscribe({
            next: operation => this.operation.set(operation),
            // 404: el pedido todavía no tiene un medio de pago elegido.
            error: error => {
                if (error?.status !== 404) this.error.set('No se pudo cargar el estado del pago.');
            }
        });
    }
}
