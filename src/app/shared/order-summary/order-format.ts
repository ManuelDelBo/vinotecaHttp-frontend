import { ORDER_STATUS_LABELS, OrderStatus } from '../../models/order';

/**
 * Número de pedido que ve la persona: los primeros 8 caracteres del identificador, en mayúsculas (`#1A2B3C4D`).
 * Es el mismo formato que arma el backend en correos, comprobantes y pagos (`orderNumber`).
 */
export function formatOrderNumber(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}

export function orderStatusLabel(status: OrderStatus): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}

/** Clase CSS de la insignia de estado de un pedido (`status-paid`, `status-pending_payment`...). */
export function orderStatusClass(status: OrderStatus): string {
  return `status-${status.toLowerCase()}`;
}
