import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { PaymentBellData, PurchaseNotice } from '../../models/payment-management';
import { PaymentManagementService } from '../../services/payment-management.service';
import { MoneyPipe } from '../money/money';
import { BELL_POLL_MS, PollingBell } from './polling-bell';

export { BELL_POLL_MS };

/**
 * Campanita del personal. El header solo la crea con sesión y permiso.
 */
@Component({
    selector: 'app-payment-bell',
    imports: [DatePipe, MoneyPipe, RouterLink],
    templateUrl: './payment-bell.html',
    styleUrl: './payment-bell.css'
})
export class PaymentBell extends PollingBell<PaymentBellData> {

    private payments = inject(PaymentManagementService);
    private router = inject(Router);

    readonly pendingCount = computed(() => this.data()?.pendingCount ?? 0);
    readonly caseCount = computed(() => this.data()?.caseCount ?? 0);
    readonly alertCount = computed(() => this.data()?.alertCount ?? 0);
    readonly total = computed(() => this.pendingCount() + this.caseCount() + this.alertCount()
        + (this.data()?.unreadCount ?? 0));
    readonly totalLabel = computed(() => this.total() > 99 ? '99+' : String(this.total()));
    readonly buttonLabel = computed(() => `Notificaciones: ${this.pendingCount()} transferencias por revisar, `
        + (this.caseCount() ? `${this.caseCount()} cobros de Mercado Pago a revisar, ` : '')
        + (this.alertCount() ? `${this.alertCount()} alertas de pago, ` : '')
        + `${this.data()?.unreadCount ?? 0} compras sin leer`);

    protected fetch() {
        return this.payments.bell();
    }

    protected changed() {
        return this.payments.changed;
    }

    openCases(): void {
        this.close();
        this.router.navigate(['/management/payment-management'], { queryParams: { tab: 'cases' } });
    }

    openAlerts(): void {
        this.close();
        this.router.navigate(['/management/payment-management'], { queryParams: { tab: 'alerts' } });
    }

    openOrder(orderId: string): void {
        this.close();
        this.router.navigate(['/management/orders', orderId]);
    }

    openPurchase(purchase: PurchaseNotice): void {
        if (!purchase.read) this.markRead(purchase);
        this.openOrder(purchase.orderId);
    }

    markRead(purchase: PurchaseNotice): void {
        this.payments.markRead(purchase.notificationId).subscribe({ error: () => this.failed.set(true) });
    }

    markAllRead(): void {
        this.payments.markAllRead().subscribe({ error: () => this.failed.set(true) });
    }
}
