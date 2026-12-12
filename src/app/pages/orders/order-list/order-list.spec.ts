import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Subject, of } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { OrderService } from '../../../services/order.service';
import { OrderSummary } from '../../../models/order';
import { OrderList } from './order-list';
import { paginate } from '../../../shared/pagination/page-utils';
import { hasDuplicates, liveRegions, liveTexts, nestedLiveRegions, refresh } from '../../../testing/live-regions';

const order: OrderSummary = {
  id: 'order-12345678',
  total: 4500,
  status: 'PENDING_PAYMENT',
  createdAt: '2026-01-10T12:00:00Z',
  customerName: 'Ana Pérez'
};

// Modifica el pedido de ejemplo para que tenga vencimiento (ORD-03).
const orderServiceExpiry = () => {
  order.expiresAt = '2099-01-10T13:00:00Z';
};

describe('OrderList (customer filter)', () => {
  let fixture: ComponentFixture<OrderList>;
  let component: OrderList;
  let orderService: {
    getAllOrders: ReturnType<typeof vi.fn>;
    getOrdersByUser: ReturnType<typeof vi.fn>;
    getMyOrders: ReturnType<typeof vi.fn>;
  };
  let router: { navigate: ReturnType<typeof vi.fn> };

  const configure = async (
    params: Record<string, string>,
    permissions: { admin?: boolean; orderReadAll?: boolean } = {}
  ) => {
    orderService = {
      getAllOrders: vi.fn().mockReturnValue(of(paginate([order]))),
      getOrdersByUser: vi.fn().mockReturnValue(of(paginate([order]))),
      getMyOrders: vi.fn().mockReturnValue(of(paginate([order])))
    };

    router = { navigate: vi.fn().mockResolvedValue(true) };

    const roles = permissions.admin ? ['ROLE_ADMIN'] : ['ROLE_EMPLOYEE'];

    await TestBed.configureTestingModule({
      imports: [OrderList],
      providers: [
        { provide: OrderService, useValue: orderService },
        {
          provide: AuthService,
          useValue: {
            hasRole: (role: string) => roles.includes(role),
            hasPermission: (permission: string) =>
              permission === 'ORDER_READ_ALL' && !!permissions.orderReadAll,
            hasAnyPermission: () => true
          }
        },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: of(convertToParamMap(params)),
            snapshot: { queryParamMap: convertToParamMap(params) }
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(OrderList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('should load the orders of the selected customer', async () => {
    await configure({ userId: 'user-1', userName: 'Ana Pérez' }, { admin: true });

    expect(orderService.getOrdersByUser).toHaveBeenCalledWith('user-1', { page: 0, size: 20 });
    expect(component.hasUserFilter).toBe(true);

    const banner = fixture.nativeElement.querySelector('.context-banner');
    expect(banner?.textContent).toContain('Órdenes filtradas por cliente');
    expect(banner?.textContent).toContain('Ana Pérez');
  });

  it('should remove the customer filter and return to all orders', async () => {
    await configure({ userId: 'user-1', userName: 'Ana Pérez' }, { orderReadAll: true });

    component.removeUserFilter();

    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {} })
    );
  });

  it('should not offer to remove the filter without ORDER_READ_ALL', async () => {
    await configure({ userId: 'user-1', userName: 'Ana Pérez' });

    expect(component.canViewAllOrders).toBe(false);

    const button = fixture.nativeElement.querySelector('.context-banner .btn-clear');
    expect(button).toBeNull();
  });

  it('should keep the customer filter when navigating to the order detail', async () => {
    await configure({ userId: 'user-1', userName: 'Ana Pérez' }, { admin: true });

    expect(component.detailQueryParams).toEqual({
      userId: 'user-1',
      userName: 'Ana Pérez'
    });
  });

  it('should load all orders when no customer filter is present', async () => {
    await configure({}, { admin: true });

    expect(orderService.getAllOrders).toHaveBeenCalled();
    expect(component.hasUserFilter).toBe(false);
  });

  // ---------- paginación ----------

  it('asks for the requested page and size, keeping the customer filter', async () => {
    await configure({ userId: 'user-1', userName: 'Ana Pérez' }, { admin: true });
    const many = Array.from({ length: 45 }, () => order);
    orderService.getOrdersByUser.mockImplementation((_id: string, request: { page: number; size: number }) => of(paginate(many, request)));

    component.goToPage(2);
    fixture.detectChanges();

    expect(orderService.getOrdersByUser).toHaveBeenLastCalledWith('user-1', { page: 2, size: 20 });
    expect(component.orders).toHaveLength(5);
    expect(fixture.nativeElement.textContent).toContain('Página 3 de 3');

    component.changeSize(50);

    expect(orderService.getOrdersByUser).toHaveBeenLastCalledWith('user-1', { page: 0, size: 50 });
  });

  it('shows no paginator when there are no orders', async () => {
    await configure({}, { admin: true });
    orderService.getAllOrders.mockReturnValue(of(paginate([])));

    component.loadOrders();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.empty-state')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-paginator nav')).toBeNull();
  });

  // ---------- ORD-03 ----------

  it('shows until when a pending order can be paid', async () => {
    orderServiceExpiry();
    await configure({}, {});

    expect(fixture.nativeElement.querySelector('.order-expiry')?.textContent).toContain('Pagala hasta el');
  });

  describe('receipt download', () => {
    const buttons = () =>
      (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="receipt-button"]');

    const show = async (status: OrderSummary['status']) => {
      await configure({}, { admin: true });
      component.orders = [{ ...order, status }];
      refresh(fixture);
    };

    it('is offered on confirmed purchases', async () => {
      await show('PAID');

      expect(buttons()).toHaveLength(1);
    });

    it.each(['PENDING_PAYMENT', 'CANCELLED'] as const)('is not offered on %s orders', async status => {
      await show(status);

      expect(buttons()).toHaveLength(0);
    });
  });

  describe('search, sorting, dates and URL', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const lastParams = () => router.navigate.mock.lastCall?.[1].queryParams;
    const type = (value: string) => {
      const input = root().querySelector<HTMLInputElement>('#order-search')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    afterEach(() => vi.useRealTimers());

    it('restores the filters and the page from the URL, ignoring what it does not understand', async () => {
      await configure(
        { search: 'ana', from: '2026-03-01', to: '2026-03-01', order: 'total_desc', size: '50', page: 'x' },
        { admin: true });

      expect(orderService.getAllOrders).toHaveBeenCalledWith(
        { page: 0, size: 50, search: 'ana', from: '2026-03-01', to: '2026-03-01', order: 'total_desc' });
      expect(root().querySelector<HTMLInputElement>('#order-search')!.value).toBe('ana');
      expect(root().querySelector<HTMLSelectElement>('#order-sort')!.value).toBe('total_desc');
      expect(component.detailQueryParams).toEqual(
        { search: 'ana', from: '2026-03-01', to: '2026-03-01', order: 'total_desc', size: '50' });
    });

    it('drops impossible dates and unknown orders', async () => {
      await configure({ from: '2026-02-30', to: 'ayer', order: 'drop table' }, { admin: true });

      expect(orderService.getAllOrders).toHaveBeenCalledWith({ page: 0, size: 20 });
    });

    it('searches once after a pause in typing, from the first page, and writes the URL', async () => {
      await configure({ page: '3' }, { admin: true });
      orderService.getAllOrders.mockClear();
      vi.useFakeTimers();

      type('an');
      type('ana ');
      vi.advanceTimersByTime(OrderList.SEARCH_DEBOUNCE_MS);

      expect(orderService.getAllOrders).toHaveBeenCalledTimes(1);
      expect(orderService.getAllOrders).toHaveBeenCalledWith({ page: 0, size: 20, search: 'ana' });
      expect(lastParams()).toEqual({ search: 'ana' });
    });

    it('keeps the filters when changing page, and returns to the first one when a filter changes', async () => {
      await configure({ userId: 'user-1', userName: 'Ana' }, { admin: true });
      orderService.getOrdersByUser.mockImplementation(
        (_id: string, request: { page: number; size: number }) => of(paginate(Array.from({ length: 45 }, () => order), request)));

      component.applyFilters({ order: 'oldest' });
      component.goToPage(1);

      expect(orderService.getOrdersByUser).toHaveBeenLastCalledWith('user-1', { page: 1, size: 20, order: 'oldest' });
      expect(lastParams()).toEqual({ userId: 'user-1', userName: 'Ana', order: 'oldest', page: '2' });

      component.applyFilters({ from: '2026-01-01' });

      expect(orderService.getOrdersByUser).toHaveBeenLastCalledWith(
        'user-1', { page: 0, size: 20, order: 'oldest', from: '2026-01-01' });
    });

    it('goes to the last page when the URL asks for one that no longer exists', async () => {
      await configure({}, { admin: true });
      orderService.getAllOrders.mockImplementation(
        (request: { page: number; size: number }) => of({
          ...paginate([order]), items: request.page > 0 ? [] : [order], totalPages: 1
        }));

      component.goToPage(8);

      expect(component.page).toBe(0);
      expect(component.orders).toHaveLength(1);
    });

    it('never shows a late response of a previous search', async () => {
      await configure({}, { admin: true });
      const first = new Subject<any>();
      const second = new Subject<any>();
      orderService.getAllOrders.mockReturnValueOnce(first).mockReturnValueOnce(second);

      component.applyFilters({ search: 'a' });
      component.applyFilters({ search: 'b' });
      second.next(paginate([{ ...order, id: 'nueva-000' }]));
      first.next(paginate([{ ...order, id: 'vieja-000' }]));

      expect(component.orders.map(item => item.id)).toEqual(['nueva-000']);
      expect(first.observed).toBe(false);
    });

    it('says that nothing matches and clears every filter', async () => {
      await configure({ search: 'nadie', order: 'oldest' }, { admin: true });
      component.orders = [];
      refresh(fixture);
      expect(root().querySelector('[data-testid="no-results"]')).not.toBeNull();

      root().querySelector<HTMLButtonElement>('[data-testid="clear-filters"]')!.click();

      expect(orderService.getAllOrders).toHaveBeenLastCalledWith({ page: 0, size: 20 });
      expect(lastParams()).toEqual({});
      expect(component.searchText).toBe('');
    });
  });

  describe('accessible notices', () => {
    const root = () => fixture.nativeElement as HTMLElement;

    it('announces the error as an alert and the loading as a polite status, without repeating', async () => {
      await configure({}, {});

      component.errorMessage = 'No se pudieron cargar los pedidos.';
      component.loading = true;
      refresh(fixture);

      expect(root().querySelector('.message.error')?.getAttribute('role')).toBe('alert');
      expect(root().querySelector('.loading')?.getAttribute('role')).toBe('status');
      expect(nestedLiveRegions(root())).toHaveLength(0);
      expect(hasDuplicates(liveTexts(root()))).toBe(false);
    });
  });

});
