import { PriceSource } from './cart';

export interface OrderItem {
    id: string;
    orderId: string;
    productVariantId: string;
    quantity: number;
    /** Precio unitario EFECTIVO (referencial). Nunca se usa para mostrar descuentos ni para recalcular el subtotal. */
    unitPrice: number;
    /** Importe FINAL y autoritativo de la línea. */
    subtotal: number;

    // Desglose guardado en el pedido. En pedidos anteriores al desglose todo viene en null.
    originalUnitPrice?: number | null;
    originalTotal?: number | null;
    discountAmount?: number | null;
    priceSource?: PriceSource | null;
    promotionName?: string | null;
    promotionDetail?: string | null;
    // Nombre del producto y de la variante al momento de la compra. Los
    // devuelve el backend junto con el pedido.
    productName?: string | null;
    variantAttribute?: string | null;
}

export interface OrderItemRequest {
    productVariantExternalId: string;
    quantity: number;
}
