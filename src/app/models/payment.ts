export interface Payment {
    id: string;
    orderId: string;
    paymentMethod: PaymentMethod;
    amount: number;
    status: PaymentStatus;
    createdAt: string;
    /** El cliente avisó que transfirió; el pago sigue pendiente de aprobación. */
    transferDeclaredAt?: string | null;
    /** Motivo con el que el personal rechazó la transferencia. */
    rejectionReason?: string | null;
}

export interface PaymentRequest {
    orderId: string;
    paymentMethod: PaymentMethod;
}

export interface TransferInstructions {
    orderNumber: string;
    amount: number;
    holder: string;
    bank: string;
    cbu: string;
    alias: string;
    expiresAt: string;
    whatsappUrl: string;
    declaredAt?: string | null;
}

/** Respuesta de «Iniciar Checkout Pro»: solo adónde mandar al cliente. No confirma ningún pago. */
export interface MercadoPagoCheckout {
    checkoutUrl: string;
    expiresAt: string;
}

export type PaymentMethod =
    | 'CREDIT_CARD'
    | 'DEBIT_CARD'
    | 'CASH'
    | 'TRANSFER'
    | 'MERCADO_PAGO';

export type PaymentStatus =
    | 'PENDING'
    | 'APPROVED'
    | 'REJECTED';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
    CREDIT_CARD: 'Tarjeta de crédito',
    DEBIT_CARD: 'Tarjeta de débito',
    CASH: 'Efectivo',
    TRANSFER: 'Transferencia',
    MERCADO_PAGO: 'Mercado Pago',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
    PENDING: 'Pendiente',
    APPROVED: 'Aprobado',
    REJECTED: 'Rechazado',
};

/** Los que se pueden elegir en una compra nueva. El resto queda solo para mostrar el historial. */
export const AVAILABLE_PAYMENT_METHODS: PaymentMethod[] = ['TRANSFER', 'MERCADO_PAGO'];
