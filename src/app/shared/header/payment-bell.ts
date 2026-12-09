import { DatePipe } from '@angular/common';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, inject, signal, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { PaymentBellData, PurchaseNotice } from '../../models/payment-management';
import { PaymentManagementService } from '../../services/payment-management.service';
import { MoneyPipe } from '../money/money';

export const BELL_POLL_MS = 30_000;

/**
 * Campanita del personal. El header solo la crea con sesión y permiso: al cerrar sesión se destruye y deja de consultar.
 * Consulta cada 30 segundos, solo con la pestaña visible, y nunca dos veces a la vez.
 */
@Component({
    selector: 'app-payment-bell',
    imports: [DatePipe, MoneyPipe, RouterLink],
    templateUrl: './payment-bell.html',
    styleUrl: './payment-bell.css'
})
export class PaymentBell implements OnInit, OnDestroy {

    private payments = inject(PaymentManagementService);
    private router = inject(Router);
    private host = inject<ElementRef<HTMLElement>>(ElementRef);

    readonly data = signal<PaymentBellData | null>(null);
    readonly failed = signal(false);
    readonly open = signal(false);

    readonly pendingCount = computed(() => this.data()?.pendingCount ?? 0);
    readonly total = computed(() => this.pendingCount() + (this.data()?.unreadCount ?? 0));
    readonly totalLabel = computed(() => this.total() > 99 ? '99+' : String(this.total()));
    readonly buttonLabel = computed(() => `Notificaciones: ${this.pendingCount()} transferencias por revisar, `
        + `${this.data()?.unreadCount ?? 0} compras sin leer`);

    private timer: ReturnType<typeof setInterval> | null = null;
    private request: Subscription | null = null;
    private changes: Subscription | null = null;

    ngOnInit(): void {
        this.refresh();
        this.timer = setInterval(() => this.refresh(), BELL_POLL_MS);
        this.changes = this.payments.changed.subscribe(() => this.refresh(true));
    }

    ngOnDestroy(): void {
        if (this.timer !== null) clearInterval(this.timer);
        this.request?.unsubscribe();
        this.changes?.unsubscribe();
    }

    @HostListener('document:visibilitychange')
    onVisibilityChange(): void {
        this.refresh();
    }

    /** {@code force}: descarta la consulta en curso, que puede traer datos anteriores al cambio. */
    refresh(force = false): void {
        if (document.visibilityState === 'hidden') return;
        if (this.request && !this.request.closed) {
            if (!force) return;
            this.request.unsubscribe();
        }

        this.request = this.payments.bell().subscribe({
            next: data => {
                this.data.set(data);
                this.failed.set(false);
            },
            error: () => this.failed.set(true)
        });
    }

    toggle(): void {
        this.open.update(open => !open);
        if (this.open()) this.refresh();
    }

    close(): void {
        this.open.set(false);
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

    @HostListener('document:click', ['$event'])
    onDocumentClick(event: Event): void {
        if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
    }

    @HostListener('document:keydown.escape')
    onEscape(): void {
        this.close();
    }
}
