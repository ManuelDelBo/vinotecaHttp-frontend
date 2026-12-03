import { CartItem } from '../../models/cart';

/**
 * Importes de una línea del carrito. Los calcula el backend: solo si faltan (respuesta sin desglose) se usa el unitario, sin
 * inventar descuentos. Los comparten el carrito y el resumen del checkout.
 */
export function lineTotal(item: CartItem): number {
    return item.lineTotal ?? item.unitPrice * item.quantity;
}

/** Precio de lista unitario (el que se muestra junto al descuento). */
export function listPrice(item: CartItem): number {
    return item.originalUnitPrice ?? item.unitPrice;
}
