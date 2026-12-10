import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ORDER_STATUS_LABELS, OrderStatus, OrderSummary } from '../../../models/order';
import { paymentDeadlineText } from '../../../models/order';
import { AuthService } from '../../../services/auth.service';
import { OrderService } from '../../../services/order.service';
import { MoneyPipe } from '../../../shared/money/money';
import { Paginator } from '../../../shared/paginator/paginator';
import { ReceiptButton } from '../../../shared/receipt/receipt-button';
import { DEFAULT_PAGE_SIZE } from '../../../models/page';

@Component({
  imports: [MoneyPipe, CommonModule, RouterLink, Paginator, ReceiptButton],
  selector: 'app-order-list',
  styleUrl: './order-list.css',
  templateUrl: './order-list.html',
})
export class OrderList implements OnInit {

  readonly deadlineText = paymentDeadlineText;

  private orderService = inject(OrderService);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  orders: OrderSummary[] = [];
  page = 0;
  size = DEFAULT_PAGE_SIZE;
  totalElements = 0;
  totalPages = 0;
  /** Descarta respuestas de un pedido anterior que lleguen tarde. */
  private requestId = 0;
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
      // Otro cliente (o ninguno): se vuelve a la primera página.
      this.page = 0;
      this.loadOrders();
    });
  }

  loadOrders(): void {
    this.loading = true;
    this.errorMessage = '';
    this.cdr.markForCheck();

    const requestId = ++this.requestId;
    const request = { page: this.page, size: this.size };
    const operation = this.isStaff
      ? (this.userId
        ? this.orderService.getOrdersByUser(this.userId, request)
        : this.orderService.getAllOrders(request))
      : this.orderService.getMyOrders(request);

    operation.subscribe({
      next: result => {
        if (requestId !== this.requestId) {
          return;
        }

        this.orders = result.items;
        this.totalElements = result.totalElements;
        this.totalPages = result.totalPages;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: error => {
        if (requestId !== this.requestId) {
          return;
        }

        this.loading = false;
        this.errorMessage = this.resolveError(error, 'No se pudieron cargar los pedidos.');
        this.cdr.markForCheck();
      }
    });
  }

  goToPage(page: number): void {
    this.page = page;
    this.loadOrders();
  }

  changeSize(size: number): void {
    this.size = size;
    this.page = 0;
    this.loadOrders();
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
