import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ORDER_STATUS_LABELS, OrderStatus, OrderSummary } from '../../../models/order';
import { AuthService } from '../../../services/auth.service';
import { OrderService } from '../../../services/order.service';
import { MoneyPipe } from '../../../shared/money/money';

@Component({
  imports: [MoneyPipe, CommonModule, RouterLink],
  selector: 'app-order-list',
  styleUrl: './order-list.css',
  templateUrl: './order-list.html',
})
export class OrderList implements OnInit {

  private orderService = inject(OrderService);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  orders: OrderSummary[] = [];
  loading = false;
  errorMessage = '';

  userId = '';
  userName = '';

  get isStaff(): boolean {
    return this.authService.hasRole('ROLE_ADMIN') || this.authService.hasRole('ROLE_EMPLOYEE');
  }

  get canViewAllOrders(): boolean {
    return this.authService.hasRole('ROLE_ADMIN')
      || this.authService.hasPermission('ORDER_READ_ALL');
  }

  get hasUserFilter(): boolean {
    return this.isStaff && !!this.userId;
  }

  get filterLabel(): string {
    return this.userName || 'el cliente seleccionado';
  }

  get detailBase(): string {
    return this.isStaff ? '/management/orders' : '/orders';
  }

  get detailQueryParams(): Record<string, string> {
    return this.hasUserFilter
      ? { userId: this.userId, userName: this.userName }
      : {};
  }

  ngOnInit(): void {
    this.route.queryParamMap.subscribe(params => {
      this.userId = params.get('userId') ?? '';
      this.userName = params.get('userName') ?? '';
      this.loadOrders();
    });
  }

  loadOrders(): void {
    this.loading = true;
    this.errorMessage = '';
    this.cdr.markForCheck();

    const operation = this.isStaff
      ? (this.userId
        ? this.orderService.getOrdersByUser(this.userId)
        : this.orderService.getAllOrders())
      : this.orderService.getMyOrders();

    operation.subscribe({
      next: orders => {
        this.orders = orders;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: error => {
        this.loading = false;
        this.errorMessage = this.resolveError(error, 'No se pudieron cargar los pedidos.');
        this.cdr.markForCheck();
      }
    });
  }

  removeUserFilter(): void {
    if (!this.canViewAllOrders) {
      return;
    }

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      replaceUrl: true
    });
  }

  statusLabel(status: OrderStatus): string {
    return ORDER_STATUS_LABELS[status] ?? status;
  }

  statusClass(status: OrderStatus): string {
    return `status-${status.toLowerCase()}`;
  }

  orderNumber(id: string): string {
    return `#${id.slice(0, 8).toUpperCase()}`;
  }

  trackById(_index: number, order: OrderSummary): string {
    return order.id;
  }

  private resolveError(error: any, fallback: string): string {
    if (typeof error?.error === 'string' && error.error.trim()) {
      return error.error;
    }

    return error?.error?.message || fallback;
  }
}
