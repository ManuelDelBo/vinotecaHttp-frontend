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
    /** La que informa Mercado Pago. */
    currency: string | null;
    mpStatus: string | null;
    mpStatusDetail: string | null;
    /** Lo ya devuelto de este cobro. */
    refundedAmount: number;
}

/** Lo último que se supo de un intento de pago en Mercado Pago. */
export interface MercadoPagoAttempt {
    mpOrderId: string;
    amount: number;
    currency: string;
    mpStatus: string | null;
    mpStatusDetail: string | null;
    checkedAt: string;
}

/** Una alerta de pago. Los datos del pedido vienen vacíos si no se pudo asociar a ninguno. */
export interface PaymentAlert {
    notificationId: string;
    message: string;
    createdAt: string;
    read: boolean;
    orderId: string | null;
    orderNumber: string | null;
    customer: string | null;
    customerEmail: string | null;
    orderStatus: 'PENDING_PAYMENT' | 'PAID' | 'CANCELLED' | null;
    attempts: MercadoPagoAttempt[];
}

export interface PaymentAlertPage {
    content: PaymentAlert[];
    page: number;
    totalPages: number;
    totalElements: number;
}

const MERCADO_PAGO_STATUS_LABELS: Record<string, string> = {
    created: 'Sin pago todavía',
    action_required: 'Requiere una acción',
    processing: 'En proceso',
    processed: 'Cobrado',
    refunded: 'Devuelto',
    charged_back: 'Con contracargo',
    failed: 'Fallido',
    canceled: 'Cancelado',
    expired: 'Vencido'
};

export function mercadoPagoStatusLabel(status: string | null, detail?: string | null): string {
    if (!status) return 'Sin confirmar';
    const label = MERCADO_PAGO_STATUS_LABELS[status] ?? status;
    return status === 'processed' && detail?.includes('refunded') ? `${label}, devuelto en parte` : label;
}

export interface PaymentBellData {
    pendingCount: number;
    pending: PendingTransferNotice[];
    unreadCount: number;
    purchases: PurchaseNotice[];
    caseCount: number;
    cases: MercadoPagoCase[];
    /** Alertas de pago sin atender. */
    alertCount: number;
    alerts: PaymentAlert[];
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
