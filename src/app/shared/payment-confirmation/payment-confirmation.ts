import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ORDER_STATUS_LABELS, Order } from '../../models/order';
import { PAYMENT_METHOD_LABELS, Payment } from '../../models/payment';
import { MoneyPipe } from '../money/money';
import { formatOrderNumber } from '../order-summary/order-format';
import { ReceiptButton } from '../receipt/receipt-button';

/**
 * Confirmación de una compra pagada. Solo presenta lo que informó el backend: quién la muestra decide, con el estado del
 * pedido y del pago, cuándo corresponde.
 */
@Component({
    imports: [MoneyPipe, RouterLink, ReceiptButton],
    selector: 'app-payment-confirmation',
    styleUrl: './payment-confirmation.css',
    templateUrl: './payment-confirmation.html',
})
export class PaymentConfirmation {

    readonly order = input.required<Order>();
    readonly payment = input<Payment | null>(null);
    /** En el propio detalle no hay adónde navegar: el botón avisa a la pantalla que lo muestre. */
    readonly inDetail = input(false);
    readonly viewDetail = output<void>();

    readonly orderNumber = formatOrderNumber;
    readonly statusLabels = ORDER_STATUS_LABELS;
    readonly methodLabels = PAYMENT_METHOD_LABELS;
}
