import { Component, Input } from '@angular/core';

import { DELIVERY_TYPE_LABELS, Order, formatDeliveryAddress } from '../../models/order';
import { MoneyPipe } from '../money/money';
import { PromoNote } from '../promo-note/promo-note';

/** Resumen lateral de un pedido: productos, descuentos, total y entrega. Solo muestra lo que informa el backend. */
@Component({
    imports: [MoneyPipe, PromoNote],
    selector: 'app-order-summary',
    styleUrl: './order-summary.css',
    templateUrl: './order-summary.html',
})
export class OrderSummaryPanel {

    @Input({ required: true }) order!: Order;

    get hasDiscounts(): boolean {
        return (this.order.promotionsDiscountTotal ?? 0) > 0 && this.order.itemsOriginalTotal != null;
    }

    get deliveryLabel(): string {
        return DELIVERY_TYPE_LABELS[this.order.deliveryType] ?? this.order.deliveryType;
    }

    get address(): string {
        return formatDeliveryAddress(this.order.delivery);
    }
}
