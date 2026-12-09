import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { notificationLink } from '../../models/customer-notification';
import { CustomerNotificationService } from '../../services/customer-notification.service';
import { refresh } from '../../testing/live-regions';
import { CustomerBell } from './customer-bell';
import { BELL_POLL_MS } from './polling-bell';

const notice = {
  id: 'n1', type: 'ORDER_CREATED', title: '¡Recibimos tu pedido!', message: 'Tu pedido #AB12 fue registrado.',
  createdAt: '2026-01-10T10:00:00', read: false, orderId: 'o1'
};

describe('CustomerBell', () => {
  let fixture: ComponentFixture<CustomerBell>;
  let mine: ReturnType<typeof vi.fn>;
  let markRead: ReturnType<typeof vi.fn>;
  let changed: Subject<void>;
  let content: (typeof notice)[];

  const element = () => fixture.nativeElement as HTMLElement;
  const create = () => {
    fixture = TestBed.createComponent(CustomerBell);
    refresh(fixture);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    content = [notice];
    changed = new Subject<void>();
    mine = vi.fn(() => of({ content, page: 0, totalPages: 1, totalElements: content.length, unreadCount: content.length }));
    markRead = vi.fn(() => of(null));
    TestBed.configureTestingModule({
      imports: [CustomerBell],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: CustomerNotificationService, useValue: { mine, markRead, markAllRead: () => of(null), changed } }
      ]
    });
  });

  afterEach(() => vi.useRealTimers());

  it('polls every 30 seconds, only while visible, and stops when destroyed (logout)', () => {
    create();
    vi.advanceTimersByTime(BELL_POLL_MS);
    expect(mine).toHaveBeenCalledTimes(2);

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    vi.advanceTimersByTime(BELL_POLL_MS * 2);
    expect(mine).toHaveBeenCalledTimes(2);
    visibility.mockRestore();

    fixture.destroy();
    vi.advanceTimersByTime(BELL_POLL_MS * 2);
    changed.next();
    expect(mine).toHaveBeenCalledTimes(2);
  });

  it('shows the counter and, on selecting a notice, marks it read and opens its order', () => {
    create();
    expect(element().querySelector('.badge')?.textContent?.trim()).toBe('1');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture.componentInstance.toggle();
    refresh(fixture);
    (element().querySelector('.item') as HTMLButtonElement).click();

    expect(markRead).toHaveBeenCalledWith('n1');
    expect(navigate).toHaveBeenCalledWith(['/orders', 'o1']);
  });

  it('has an empty state and a link to the whole history', () => {
    content = [];
    create();
    fixture.componentInstance.toggle();
    refresh(fixture);

    expect(element().textContent).toContain('No tenés notificaciones.');
    expect(element().querySelector('a.all')?.getAttribute('href')).toBe('/notifications');
    expect(element().querySelector('.badge')).toBeNull();
  });

  it('knows where each kind of notice leads', () => {
    expect(notificationLink({ ...notice, orderId: null, type: 'PASSWORD_CHANGED' })).toEqual(['/profile']);
    expect(notificationLink({ ...notice, orderId: null, type: 'NEW_PROMOTION' })).toBeNull();
  });
});
