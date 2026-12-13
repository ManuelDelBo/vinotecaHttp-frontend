export type OperationState = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';

export const OPERATION_STATE_LABELS: Record<OperationState, string> = {
    PENDING: 'Pendiente',
    APPROVED: 'Aprobado',
    REJECTED: 'Rechazado',
    CANCELLED: 'Cancelado',
    EXPIRED: 'Vencido'
};

export interface PendingTransferNotice {
    orderId: string;
    orderNumber: string;
    customer: string;
    amount: number;
    declaredAt: string;
    expiresAt: string | null;
}

export interface PurchaseNotice {
    notificationId: string;
    orderId: string;
    orderNumber: string;
    amount: number;
    confirmedAt: string;
    read: boolean;
}

/** Un cobro de Mercado Pago que no se aplicó solo y espera una decisión del personal. */
export interface MercadoPagoCase {
    paymentId: string;
    orderId: string;
    orderNumber: string;
    customer: string;
    customerEmail: string;
    chargedAmount: number;
    orderTotal: number;
    receivedAt: string;
    orderStatus: 'PENDING_PAYMENT' | 'PAID' | 'CANCELLED';
    reason: string;
    /** Cómo se resuelve un cobro que no se puede aceptar. */
    resolution: string | null;
    /** Se puede aceptar como pago del pedido; si no, `resolution` dice qué hacer. */
    canAccept: boolean;
    stockAvailable: boolean;
    stock: { product: string; required: number; available: number }[];
}

export interface PaymentBellData {
    pendingCount: number;
    pending: PendingTransferNotice[];
    unreadCount: number;
    purchases: PurchaseNotice[];
    caseCount: number;
    cases: MercadoPagoCase[];
}

export type ReviewDecision = 'CONFIRMED' | 'REJECTED' | 'CANCELLED';

export const REVIEW_DECISION_LABELS: Record<ReviewDecision, string> = {
    CONFIRMED: 'Confirmado',
    REJECTED: 'Transferencia rechazada',
    CANCELLED: 'Pedido cancelado'
};

/** Una resolución registrada; `currentState` es el estado de hoy, que pudo cambiar después. */
export interface PaymentEvent {
    id: number;
    orderId: string;
    orderNumber: string;
    customer: string;
    amount: number;
    decision: ReviewDecision;
    reason: string | null;
    reviewer: string;
    reviewedAt: string;
    declaredAt: string | null;
    currentState: OperationState;
}

export interface PaymentEventPage {
    content: PaymentEvent[];
    page: number;
    totalPages: number;
    totalElements: number;
}

export interface PaymentReview {
    decision: ReviewDecision;
    reason: string | null;
    reviewer: string;
    reviewedAt: string;
    declaredAt: string | null;
}

export interface PaymentOperation {
    orderId: string;
    orderNumber: string;
    customer: string;
    customerEmail: string;
    paymentMethod: string;
    amount: number;
    state: OperationState;
    createdAt: string;
    declaredAt: string | null;
    expiresAt: string | null;
    approvedAt: string | null;
    resolvable: boolean;
    cancelledAt: string | null;
    cancellationReason: string | null;
    reviews: PaymentReview[];
}

export interface PaymentOperationPage {
    content: PaymentOperation[];
    page: number;
    totalPages: number;
    totalElements: number;
}
