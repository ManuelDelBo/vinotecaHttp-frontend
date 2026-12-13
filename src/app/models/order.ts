import { OrderItem } from "./order-item";

export interface Order {
    id: string;
    userId: string;
    addressId: string | null;
    total: number;
    /** Suma a precio de lista y descuentos del pedido (null en pedidos anteriores al desglose). */
    itemsOriginalTotal?: number | null;
    promotionsDiscountTotal?: number | null;
    createdAt: string;
    status: OrderStatus;
    deliveryType: DeliveryType;
    items: OrderItem[];
    customerName?: string | null;

    /** Hasta cuándo se puede pagar un pedido pendiente. */
    expiresAt: string | null;
    cancellationReason: CancellationReason | null;
    cancelledAt: string | null;

    /** Cobro de Mercado Pago en revisión: la cancelación no es definitiva y no se paga de nuevo. */
    paymentReview?: PaymentReviewState | null;

    /** Dirección de entrega tal como era al confirmar el pedido. */
    delivery: DeliveryAddress | null;
}

export interface DeliveryAddress {
    street: string;
    streetNumber: string;
    floor: string | null;
    apartmentNumber: string | null;
    city: string;
    zipCode: string;
}

/** Dirección de entrega en una línea. */
/**
 * Un pedido pendiente que sigue en la lista del cliente con el plazo pasado está esperando que revisen su transferencia
 * (o que el sistema lo cancele): no se le ofrece pagarlo «hasta» una fecha que ya pasó.
 */
export function paymentDeadlineText(expiresAt: string, prefix: string, formatted: string): string {
    return new Date(expiresAt).getTime() < Date.now() ? 'Plazo vencido: pago en revisión' : `${prefix} ${formatted}`;
}

export function formatDeliveryAddress(delivery: DeliveryAddress | null | undefined): string {
    if (!delivery) {
        return '';
    }

    const parts = [`${delivery.street} ${delivery.streetNumber}`.trim()];

    if (delivery.floor) parts.push(`Piso ${delivery.floor}`);
    if (delivery.apartmentNumber) parts.push(`Depto ${delivery.apartmentNumber}`);

    parts.push(`${delivery.city} · CP ${delivery.zipCode}`);

    return parts.join(', ');
}

export type CancellationReason =
    | 'EXPIRED'
    | 'USER_CANCELLED'
    | 'ADMIN_CANCELLED'
    | 'PAYMENT_REJECTED'
    | 'OTHER';

export const CANCELLATION_REASON_LABELS: Record<CancellationReason, string> = {
    EXPIRED: 'Venció el plazo de pago',
    USER_CANCELLED: 'Cancelado por el cliente',
    ADMIN_CANCELLED: 'Cancelado por la tienda',
    PAYMENT_REJECTED: 'Pago rechazado',
    OTHER: 'Otro motivo',
};

/** Máximo de pedidos pendientes de pago por cliente (lo valida el backend). */
export const MAX_PENDING_ORDERS = 2;

/** `RECEIVED`: el cobro llegó a la tienda. `VERIFYING`: Mercado Pago informó un cobro que todavía no se validó. */
export type PaymentReviewState = 'RECEIVED' | 'VERIFYING';

/** Lo que se le explica al cliente mientras un cobro espera una decisión de la vinoteca. */
export function paymentReviewNotice(review: PaymentReviewState, status: OrderStatus): { title: string; message: string } {
    const title = review === 'VERIFYING'
        ? 'Estamos verificando un cobro'
        : status === 'PAID' ? 'Recibimos un cobro adicional' : 'Recibimos tu pago';
    const what = review === 'VERIFYING'
        ? 'Mercado Pago nos informó un cobro y todavía lo estamos comprobando.'
        : status === 'PAID' ? 'Tu pedido ya está pagado y estamos revisando ese cobro.' : 'Tu pedido está en revisión.';

    return { title, message: `${what} No hagas otro pago: nos vamos a comunicar con vos cuando esté resuelto.` };
}

export interface OrderSummary {
    id: string;
    total: number;
    status: OrderStatus;
    createdAt: string;
    customerName?: string | null;
    /** Hasta cuándo se puede pagar un pedido pendiente. */
    expiresAt?: string | null;
    paymentReview?: PaymentReviewState | null;
}

export interface CheckoutRequest {
    deliveryType: DeliveryType;
    addressId?: string | null;
}

export type OrderStatus =
    | 'PENDING_PAYMENT'
    | 'PAID'
    | 'CANCELLED';

export type DeliveryType =
    | 'PICKUP'
    | 'DELIVERY';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
    PENDING_PAYMENT: 'Pendiente de pago',
    PAID: 'Pagado',
    CANCELLED: 'Cancelado',
};

export const DELIVERY_TYPE_LABELS: Record<DeliveryType, string> = {
    DELIVERY: 'Entrega a domicilio',
    PICKUP: 'Retiro en tienda',
};
