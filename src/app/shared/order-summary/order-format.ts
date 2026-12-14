import { ORDER_STATUS_LABELS, OrderStatus, PaymentReviewState } from '../../models/order';

/**
 * Número de pedido que ve la persona: los primeros 8 caracteres del identificador, en mayúsculas (`#1A2B3C4D`).
 * Es el mismo formato que arma el backend en correos, comprobantes y pagos (`orderNumber`).
 */
export function formatOrderNumber(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}

/** Con un cobro en revisión, un pedido sin pagar no se muestra como cancelado ni como pendiente de pago. */
export function orderStatusLabel(status: OrderStatus, review?: PaymentReviewState | null): string {
  if (review && status !== 'PAID') {
    return 'En revisión';
  }
  return ORDER_STATUS_LABELS[status] ?? status;
}

/** Clase CSS de la insignia de estado de un pedido (`status-paid`, `status-pending_payment`...). */
export function orderStatusClass(status: OrderStatus, review?: PaymentReviewState | null): string {
  if (review && status !== 'PAID') {
    return 'status-review';
  }
  return `status-${status.toLowerCase()}`;
}
