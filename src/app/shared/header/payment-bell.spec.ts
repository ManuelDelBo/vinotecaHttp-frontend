import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { PaymentManagementService } from '../../services/payment-management.service';
import { refresh } from '../../testing/live-regions';
import { BELL_POLL_MS, PaymentBell } from './payment-bell';

const data = {
  pendingCount: 2,
  pending: [{ orderId: 'o1', orderNumber: '#O1', customer: 'Cliente Prueba', amount: 100, declaredAt: '2026-01-10T12:00:00', expiresAt: null }],
  unreadCount: 1,
  purchases: [{ notificationId: 'n1', orderId: 'o2', orderNumber: '#O2', amount: 50, confirmedAt: '2026-01-10T13:00:00', read: false }],
  caseCount: 0,
  cases: [],
  alertCount: 0,
  alerts: []
};

describe('PaymentBell', () => {
  let fixture: ComponentFixture<PaymentBell>;
  let bell: ReturnType<typeof vi.fn>;
  let markRead: ReturnType<typeof vi.fn>;
  let changed: Subject<void>;

  const root = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    bell = vi.fn(() => of(data));
    markRead = vi.fn(() => of(undefined));
    changed = new Subject<void>();
    TestBed.configureTestingModule({
      imports: [PaymentBell],
      providers: [provideRouter([]), { provide: PaymentManagementService, useValue: { bell, markRead, markAllRead: () => of(undefined), changed } }]
    });
    fixture = TestBed.createComponent(PaymentBell);
    refresh(fixture);
  });

  afterEach(() => vi.useRealTimers());

  it('counts transfers to review plus unread purchases, and highlights the former', () => {
    expect(root().querySelector('.badge')!.textContent!.trim()).toBe('3');
    expect(root().querySelector('.bell')!.classList).toContain('urgent');
  });

  it('shows both blocks and opens the order, marking a purchase as read', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.componentInstance.toggle();
    refresh(fixture);

    expect(root().textContent).toContain('Pagos por transferencia');
    expect(root().textContent).toContain('Compras confirmadas');
    expect(root().textContent).toContain('Cliente Prueba');
    root().querySelector<HTMLButtonElement>('.purchase .item')!.click();

    expect(markRead).toHaveBeenCalledWith('n1');
    expect(navigate).toHaveBeenCalledWith(['/management/orders', 'o2']);
  });

  it('warns about Mercado Pago charges to review and opens them', () => {
    bell.mockReturnValue(of({
      ...data, caseCount: 1,
      cases: [{ paymentId: 'PAY1', orderNumber: '#O3', chargedAmount: 80, reason: 'Cobro recibido con el pedido cancelado.' }]
    }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.componentInstance.toggle();
    refresh(fixture);

    expect(root().querySelector('.badge')!.textContent!.trim()).toBe('4');
    expect(root().textContent).toContain('Cobro recibido con el pedido cancelado.');
    root().querySelector<HTMLButtonElement>('.item.case')!.click();

    expect(navigate).toHaveBeenCalledWith(['/management/payment-management'], { queryParams: { tab: 'cases' } });
  });

  it('polls, refreshes after a local change and stops when destroyed (logout)', () => {
    expect(bell).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(BELL_POLL_MS);
    expect(bell).toHaveBeenCalledTimes(2);
    changed.next();
    expect(bell).toHaveBeenCalledTimes(3);

    fixture.destroy();
    vi.advanceTimersByTime(BELL_POLL_MS * 3);
    changed.next();
    expect(bell).toHaveBeenCalledTimes(3);
  });

  it('does not query while the tab is hidden', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    vi.advanceTimersByTime(BELL_POLL_MS * 3);
    expect(bell).toHaveBeenCalledTimes(1);
    visibility.mockRestore();
  });
  it('shows the payment alerts, counts them and opens the alerts tab', () => {
    bell.mockReturnValue(of({ ...data, alertCount: 2, alerts: [{ notificationId: 'a1', message: 'Pedido #O9: contracargo' }] }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    changed.next();
    fixture.componentInstance.toggle();
    refresh(fixture);

    expect(root().querySelector('.badge')!.textContent!.trim()).toBe('5');
    expect(root().textContent).toContain('Alertas de pago');
    root().querySelector<HTMLButtonElement>('.item.alert')!.click();

    expect(navigate).toHaveBeenCalledWith(['/management/payment-management'], { queryParams: { tab: 'alerts' } });
  });
});
