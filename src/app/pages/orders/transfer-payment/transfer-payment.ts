import { DatePipe } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { ORDER_STATUS_LABELS, Order } from '../../../models/order';
import { TransferInstructions } from '../../../models/payment';
import { OrderService } from '../../../services/order.service';
import { PaymentService } from '../../../services/payment.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { MoneyPipe } from '../../../shared/money/money';
import { OrderSummaryPanel } from '../../../shared/order-summary/order-summary';
import { apiErrorMessage } from '../../../shared/validation/api-error';

/**
 * Instrucciones para transferir (el pago ya quedó registrado en el paso anterior). El backend entrega los datos solo
 * mientras la transferencia esté pendiente y vigente. Desde acá se avisa que se transfirió o se cambia de medio.
 */
@Component({
    imports: [DatePipe, MoneyPipe, RouterLink, OrderSummaryPanel],
    selector: 'app-transfer-payment',
    styleUrl: './transfer-payment.css',
    templateUrl: './transfer-payment.html',
})
export class TransferPayment implements OnInit {

    private route = inject(ActivatedRoute);
    private orders = inject(OrderService);
    private payments = inject(PaymentService);
    private cdr = inject(ChangeDetectorRef);
    private router = inject(Router);
    private modal = inject(ModalService);

    orderId = '';
    order: Order | null = null;
    transfer: TransferInstructions | null = null;
    loading = true;
    errorMessage = '';
    /** Hay una acción en curso (incluida su confirmación): evita repetirla con otro clic. */
    busy = false;
    actionError = '';
    successMessage = '';

    ngOnInit(): void {
        this.orderId = this.route.snapshot.paramMap.get('id') ?? '';
        this.load();
    }

    get statusLabel(): string {
        return this.order ? ORDER_STATUS_LABELS[this.order.status] : '';
    }

    async declare(): Promise<void> {
        if (this.busy || !this.transfer || this.transfer.declaredAt) return;
        this.busy = true;
        this.actionError = '';

        const confirmed = await this.modal.confirm({
            title: '¿Confirmás que realizaste la transferencia?',
            warning: 'Si todavía no enviaste el comprobante, recordá hacerlo por WhatsApp para que podamos verificar tu pago',
            confirmLabel: 'Confirmar',
            cancelLabel: 'Cancelar'
        });

        if (!confirmed) {
            this.finish();
            return;
        }

        this.payments.declareTransfer(this.orderId).subscribe({
            next: payment => {
                this.transfer = { ...this.transfer!, declaredAt: payment.transferDeclaredAt };
                this.successMessage = '¡Perfecto! Tu pago quedó a la espera de aprobación. '
                    + 'Recordá enviar el comprobante por WhatsApp si todavía no lo hiciste';
                this.finish();
            },
            error: error => this.fail(error, 'No se pudo registrar tu aviso. Intentá nuevamente.')
        });
    }

    async changeMethod(): Promise<void> {
        if (this.busy || !this.transfer || this.transfer.declaredAt) return;
        this.busy = true;
        this.actionError = '';

        const confirmed = await this.modal.confirm({
            title: '¿Cambiar el medio de pago?',
            message: 'Se va a cancelar el pago por transferencia. El pedido no se cancela y el plazo para pagarlo es el mismo.',
            warning: 'Si ya hiciste la transferencia, no cambies de medio: comunicate con la vinoteca.',
            confirmLabel: 'Cambiar medio de pago',
            cancelLabel: 'Seguir transfiriendo',
            variant: 'warning'
        });

        if (!confirmed) {
            this.finish();
            return;
        }

        this.payments.cancelTransfer(this.orderId).subscribe({
            next: () => this.router.navigate(['/orders', this.orderId]),
            error: error => this.fail(error, 'No se pudo cambiar el medio de pago.')
        });
    }

    private finish(): void {
        this.busy = false;
        this.cdr.markForCheck();
    }

    /** El estado pudo haber cambiado (otra pestaña, vencimiento): se vuelve a consultar. */
    private fail(error: unknown, fallback: string): void {
        this.actionError = apiErrorMessage(error, fallback);
        this.finish();
        this.load();
    }

    load(): void {
        this.loading = true;
        this.errorMessage = '';

        forkJoin({
            order: this.orders.getOrderById(this.orderId),
            transfer: this.payments.getTransferInstructions(this.orderId)
        }).subscribe({
            next: ({ order, transfer }) => {
                this.order = order;
                this.transfer = transfer;
                this.loading = false;
                this.cdr.markForCheck();
            },
            error: error => {
                this.loading = false;
                // 409: el pedido ya no tiene una transferencia pendiente (pagado, cancelado, vencido u otro medio).
                this.errorMessage = error?.status === 409
                    ? 'Este pedido no tiene una transferencia pendiente.'
                    : apiErrorMessage(error, 'No se pudieron obtener los datos para transferir.');
                this.cdr.markForCheck();
            }
        });
    }
}
