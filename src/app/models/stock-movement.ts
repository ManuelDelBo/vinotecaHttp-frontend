export interface StockMovement {
    id: string;
    type: StockMovementType;
    quantity: number;
    movementDate: string;
    reason: string;
    variantExternalId: string;
    /** Efecto sobre el stock: negativo si lo redujo. */
    signedQuantity: number;
    /** Stock de la variante después del movimiento (null en registros antiguos). */
    resultingStock: number | null;
    /** Pedido que originó el movimiento, si corresponde. */
    orderId: string | null;
}

export interface StockMovementRequest {
    quantity: number;
    reason: string;
    variantId: string;
    /** Stock que se veía al preparar el ajuste; si ya cambió, el backend lo rechaza. */
    expectedStock?: number;
}

export type StockMovementType =
    | 'ENTRY'
    | 'SALE'
    | 'CANCELLATION'
    | 'ADJUSTMENT';
