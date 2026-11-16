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
    unitPrice: number;

    // Disponibilidad actual, calculada por el backend en cada lectura.
    available: boolean;
    availability: CartItemAvailability;
    /** Unidades que hoy se pueden comprar (0 si está inactivo). */
    availableStock: number;
}

export type CartItemAvailability =
    | 'AVAILABLE'
    | 'VARIANT_INACTIVE'
    | 'PRODUCT_INACTIVE'
    | 'OUT_OF_STOCK'
    | 'INSUFFICIENT_STOCK';

// 4. El carrito completo que devuelve el backend
export interface Cart {
    id: string;
    userId: string;
    lastUpdated: string;
    /** Suma solo los ítems disponibles. */
    totalAmount: number;
    cartItems: CartItem[];
    /** true si hay ítems y todos están disponibles: condición para el checkout. */
    purchasable: boolean;
}
