import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';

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
