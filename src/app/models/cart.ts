// 1. Un producto dentro del carrito que se envía al backend
export interface CartItemRequest {
    productVariantId: string;
    quantity: number;
}

// 2. La solicitud para crear o actualizar el carrito
export interface CartRequest {
    items: CartItemRequest[];
}

// 3. Un producto dentro del carrito que devuelve el backend
export interface CartItem {
    id: string;
    productVariantId: string;
    productName: string;
    variantAttribute: string;
    quantity: number;
    /** Precio unitario EFECTIVO (referencial). Para importes usar `lineTotal`, `originalTotal` y `discountAmount`. */
    unitPrice: number;

    // Desglose del precio de la línea (el mismo cálculo del checkout): lista × cantidad − descuento = lineTotal.
    originalUnitPrice?: number | null;
    originalTotal?: number | null;
    discountAmount?: number | null;
    /** Importe final de la línea (autoritativo). */
    lineTotal?: number | null;
    priceSource?: PriceSource | null;
    promotionName?: string | null;
    promotionDetail?: string | null;

    // Disponibilidad actual, calculada por el backend en cada lectura.
    available: boolean;
    availability: CartItemAvailability;
    /** Unidades que hoy se pueden comprar (0 si está inactivo). */
    availableStock: number;
}

export type PriceSource = 'RETAIL' | 'WHOLESALE' | 'PROMOTION';

export type CartItemAvailability =
    | 'AVAILABLE'
    | 'VARIANT_INACTIVE'
    | 'PRODUCT_INACTIVE'
    | 'OUT_OF_STOCK'
    | 'INSUFFICIENT_STOCK';

// Carrito de invitado (VHT-46): una línea es solo variante y cantidad; precios y disponibilidad los calcula el backend.
export interface GuestCartLine {
    productVariantId: string;
    quantity: number;
}

export type CartMergeStrategy = 'COMBINE' | 'REPLACE';
export type UnavailablePolicy = 'FAIL' | 'SKIP';

/** Una línea que no se pudo transferir. `reason` es una CartItemAvailability, 'NOT_FOUND' o 'QUANTITY_LIMIT'. */
export interface CartTransferProblem {
    productVariantId: string;
    name: string;
    reason: string;
    /** Cantidad que quedaría en la cuenta con esta línea (cuenta + invitado si se combina). */
    requestedQuantity: number;
    availableStock: number;
    message: string;
}

export interface CartMergeResult {
    cart: Cart;
    transferredLines: number;
    skippedLines: number;
    skipped: CartTransferProblem[];
    replayed: boolean;
}

// 4. El carrito completo que devuelve el backend
export interface Cart {
    id: string;
    userId: string;
    lastUpdated: string;
    /** Suma solo los ítems disponibles. */
    totalAmount: number;
    /** Suma a precio de lista y descuentos de los ítems disponibles: lista − descuentos = totalAmount. */
    itemsOriginalTotal?: number | null;
    promotionsDiscountTotal?: number | null;
    cartItems: CartItem[];
    /** true si hay ítems y todos están disponibles: condición para el checkout. */
    purchasable: boolean;
}
