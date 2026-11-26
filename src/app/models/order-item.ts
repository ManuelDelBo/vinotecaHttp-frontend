export interface OrderItem {
    id: string;
    orderId: string;
    productVariantId: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    // Nombre del producto y de la variante al momento de la compra. Los
    // devuelve el backend junto con el pedido.
    productName?: string | null;
    variantAttribute?: string | null;
}

export interface OrderItemRequest {
    productVariantExternalId: string;
    quantity: number;
}
