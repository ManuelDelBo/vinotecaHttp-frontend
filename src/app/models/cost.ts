/** Costos de compra: solo para el personal interno; nunca viajan en los datos públicos. */
export type CostSource = 'ESTIMATED_INITIAL_COST' | 'DECLARED' | 'PURCHASE' | 'MIXED';

export const COST_SOURCE_LABELS: Record<CostSource, string> = {
    ESTIMATED_INITIAL_COST: 'Estimación inicial',
    DECLARED: 'Informado al crear',
    PURCHASE: 'Compras',
    MIXED: 'Compras y estimación'
};

export interface VariantCost {
    variantId: string;
    productId: string;
    productName: string;
    attribute: string;
    active: boolean;
    stock: number;
    listPrice: number;
    /** null = costo desconocido (distinto de cero). */
    averageCost: number | null;
    costSource: CostSource | null;
    /** Primer costo de la variante: las compras posteriores no lo cambian. */
    initialCost: number | null;
    initialCostSource: 'ESTIMATED_INITIAL_COST' | 'DECLARED' | null;
    initializedAt: string | null;
    supplierId: string | null;
    supplierName: string | null;
}

export interface StockReceiptRequest {
    variantId: string;
    quantity: number;
    unitCost: number;
    supplierId: string | null;
    receivedOn: string;
    note: string | null;
}

export interface StockReceiptResult {
    variantId: string;
    stock: number;
    quantity: number;
    unitCost: number;
    previousAverageCost: number | null;
    averageCost: number;
    costSource: CostSource;
}

export type CostHistoryKind = 'PURCHASE' | 'INITIAL_STOCK' | 'UNCOSTED_ENTRY' | 'ADJUSTMENT';

export const COST_HISTORY_LABELS: Record<CostHistoryKind, string> = {
    PURCHASE: 'Compra',
    INITIAL_STOCK: 'Stock inicial',
    UNCOSTED_ENTRY: 'Ingreso anterior sin costo',
    ADJUSTMENT: 'Ajuste de inventario (no es compra)'
};

export interface CostHistoryEntry {
    kind: CostHistoryKind;
    date: string;
    receivedOn: string | null;
    quantity: number;
    unitCost: number | null;
    averageCostAfter: number | null;
    supplierName: string | null;
    userName: string | null;
    note: string | null;
}

export interface CostHistory {
    cost: VariantCost;
    initialCostUserName: string | null;
    entries: CostHistoryEntry[];
}
