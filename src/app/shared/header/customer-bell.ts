import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { CustomerNotification, CustomerNotificationPage, notificationLink } from '../../models/customer-notification';
import { CustomerNotificationService } from '../../services/customer-notification.service';
import { PollingBell } from './polling-bell';

const RECENT = 8;

/** Campanita del cliente: sus avisos más recientes. */
@Component({
    selector: 'app-customer-bell',
    imports: [DatePipe, RouterLink],
    templateUrl: './customer-bell.html',
    styleUrls: ['./payment-bell.css', './customer-bell.css']
})
export class CustomerBell extends PollingBell<CustomerNotificationPage> {

    private notifications = inject(CustomerNotificationService);
    private router = inject(Router);

    readonly unread = computed(() => this.data()?.unreadCount ?? 0);
    readonly unreadLabel = computed(() => this.unread() > 99 ? '99+' : String(this.unread()));
    readonly buttonLabel = computed(() => `Notificaciones: ${this.unread()} sin leer`);

    protected fetch() {
        return this.notifications.mine(0, RECENT);
    }

    protected changed() {
        return this.notifications.changed;
    }

    select(notification: CustomerNotification): void {
        if (!notification.read) this.markRead(notification);
        const link = notificationLink(notification);
        if (link) {
            this.close();
            this.router.navigate(link);
        }
    }

    markRead(notification: CustomerNotification): void {
        this.notifications.markRead(notification.id).subscribe({ error: () => this.failed.set(true) });
    }

    markAllRead(): void {
        this.notifications.markAllRead().subscribe({ error: () => this.failed.set(true) });
    }
}
