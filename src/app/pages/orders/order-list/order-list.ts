import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { ORDER_STATUS_LABELS, OrderStatus, OrderSummary } from '../../../models/order';
import { paymentDeadlineText } from '../../../models/order';
import { AuthService } from '../../../services/auth.service';
import { OrderService } from '../../../services/order.service';
import { MoneyPipe } from '../../../shared/money/money';
import { Paginator } from '../../../shared/paginator/paginator';
import { ReceiptButton } from '../../../shared/receipt/receipt-button';
import { DEFAULT_PAGE_SIZE } from '../../../models/page';
import { DatePicker } from '../../../shared/date-picker/date-picker';
import { todayIso } from '../../../shared/validation/user-rules';
import {
  ORDER_SORT_OPTIONS, OrderFilters, SEARCH_MAX_LENGTH, cleanFilters, listQueryParams, readListState
} from './order-filters';

@Component({
  imports: [MoneyPipe, CommonModule, FormsModule, RouterLink, Paginator, ReceiptButton, DatePicker],
  selector: 'app-order-list',
  styleUrl: './order-list.css',
  templateUrl: './order-list.html',
})
export class OrderList implements OnInit, OnDestroy {

  /** Pausa al escribir antes de buscar (ms). */
  static readonly SEARCH_DEBOUNCE_MS = 350;

  readonly deadlineText = paymentDeadlineText;
  readonly sortOptions = ORDER_SORT_OPTIONS;
  readonly searchMaxLength = SEARCH_MAX_LENGTH;
  readonly today = todayIso();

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
  /** Filtros aplicados (solo gestión). */
  filters: OrderFilters = {};
  /** Lo escrito en el buscador, que puede ir un poco adelante de lo ya buscado. */
  searchText = '';
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** Lo último que se pidió, para no volver a pedirlo cuando la URL repite el estado actual. */
  private shownKey: string | null = null;
  private request?: Subscription;
  private paramsSubscription?: Subscription;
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

  get hasFilters(): boolean {
    return !!(this.filters.search || this.filters.from || this.filters.to || this.filters.order);
  }

  /** El detalle recibe el estado del listado para poder volver a la misma búsqueda. */
  get detailQueryParams(): Record<string, string> {
    return this.isStaff ? this.queryParams() : {};
  }

  ngOnInit(): void {
    this.paramsSubscription = this.route.queryParamMap.subscribe(params => {
      this.userId = params.get('userId') ?? '';
      this.userName = params.get('userName') ?? '';

      const state = readListState(params);
      this.filters = this.isStaff ? state.filters : {};
      this.page = state.page;
      this.size = state.size;

      if (this.stateKey() === this.shownKey) {
        return;
      }

      this.cancelPendingSearch();
      this.searchText = this.filters.search ?? '';
      this.loadOrders();
    });
  }

  ngOnDestroy(): void {
    this.cancelPendingSearch();
    this.request?.unsubscribe();
    this.paramsSubscription?.unsubscribe();
  }

  // ---------------------------------------------------------------- filtros

  onSearchInput(value: string): void {
    this.searchText = value;
    this.cancelPendingSearch();
    this.searchTimer = setTimeout(() => this.applySearch(), OrderList.SEARCH_DEBOUNCE_MS);
  }

  applySearch(): void {
    this.cancelPendingSearch();

    if ((this.filters.search ?? '') !== this.searchText.trim()) {
      this.applyFilters({ search: this.searchText }, true);
    }
  }

  /** Cualquier cambio de filtro u orden vuelve a la primera página. */
  applyFilters(changes: OrderFilters, replaceUrl = false): void {
    this.filters = cleanFilters({ ...this.filters, ...changes });
    this.page = 0;
    this.loadOrders();
    this.syncUrl(replaceUrl);
  }

  clearFilters(): void {
    this.cancelPendingSearch();
    this.searchText = '';
    this.filters = {};
    this.page = 0;
    this.loadOrders();
    this.syncUrl();
  }

  private cancelPendingSearch(): void {
    if (this.searchTimer !== null) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
  }

  private queryParams(): Record<string, string> {
    return listQueryParams({ filters: this.filters, page: this.page, size: this.size },
      this.isStaff ? this.userId : '', this.userName);
  }

  private stateKey(): string {
    return JSON.stringify([this.userId, this.filters, this.page, this.size]);
  }

  private syncUrl(replaceUrl = false): void {
    // Los clientes no tienen filtros: su listado no cambia la dirección.
    if (this.isStaff) {
      void this.router.navigate([], { relativeTo: this.route, queryParams: this.queryParams(), replaceUrl });
    }
  }

  loadOrders(): void {
    this.loading = true;
    this.errorMessage = '';
    this.cdr.markForCheck();

    const requestId = ++this.requestId;
    this.shownKey = this.stateKey();
    this.request?.unsubscribe();
    const request = { page: this.page, size: this.size, ...this.filters };
    const operation = this.isStaff
      ? (this.userId
        ? this.orderService.getOrdersByUser(this.userId, request)
        : this.orderService.getAllOrders(request))
      : this.orderService.getMyOrders(request);

    this.request = operation.subscribe({
      next: result => {
        if (requestId !== this.requestId) {
          return;
        }

        // Una dirección compartida puede pedir una página que ya no existe: se muestra la última.
        if (result.items.length === 0 && result.totalPages > 0 && this.page >= result.totalPages) {
          this.goToPage(result.totalPages - 1);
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
    this.syncUrl();
  }

  changeSize(size: number): void {
    this.size = size;
    this.page = 0;
    this.loadOrders();
    this.syncUrl();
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
