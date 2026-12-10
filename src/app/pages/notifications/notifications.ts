import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { CustomerNotification, CustomerNotificationPage, notificationLink } from '../../models/customer-notification';
import { CustomerNotificationService } from '../../services/customer-notification.service';

const PAGE_SIZE = 20;

/** Historial de avisos del cliente. */
@Component({
    selector: 'app-notifications',
    imports: [DatePipe, RouterLink],
    templateUrl: './notifications.html',
    styleUrl: './notifications.css'
})
export class Notifications implements OnInit, OnDestroy {

    private notifications = inject(CustomerNotificationService);
    private request: Subscription | null = null;
    private changes: Subscription | null = null;

    readonly link = notificationLink;
    readonly result = signal<CustomerNotificationPage | null>(null);
    readonly failed = signal(false);
    private page = 0;

    ngOnInit(): void {
        this.load(0);
        this.changes = this.notifications.changed.subscribe(() => this.load(this.page));
    }

    ngOnDestroy(): void {
        this.request?.unsubscribe();
        this.changes?.unsubscribe();
    }

    load(page: number): void {
        this.page = page;
        this.request?.unsubscribe();
        this.failed.set(false);
        this.request = this.notifications.mine(page, PAGE_SIZE).subscribe({
            next: result => this.result.set(result),
            error: () => this.failed.set(true)
        });
    }

    markRead(notification: CustomerNotification): void {
        if (notification.read) return;
        this.notifications.markRead(notification.id).subscribe({ error: () => this.failed.set(true) });
    }

    markAllRead(): void {
        this.notifications.markAllRead().subscribe({ error: () => this.failed.set(true) });
    }
}
