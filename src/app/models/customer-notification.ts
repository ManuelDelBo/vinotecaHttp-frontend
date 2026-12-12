export interface CustomerNotification {
    id: string;
    type: string;
    title: string;
    message: string;
    createdAt: string;
    read: boolean;
    orderId: string | null;
}

export interface CustomerNotificationPage {
    content: CustomerNotification[];
    page: number;
    totalPages: number;
    totalElements: number;
    unreadCount: number;
}

/** Adónde lleva un aviso; null si no tiene una pantalla relacionada. */
export function notificationLink(notification: CustomerNotification): string[] | null {
    if (notification.orderId) return ['/orders', notification.orderId];
    if (notification.type === 'PASSWORD_CHANGED') return ['/profile'];
    if (notification.type === 'USER_REGISTRATION') return ['/products'];
    return null;
}
