import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_URL } from '../config/api';
import { OrderService } from './order.service';

describe('OrderService', () => {
  let http: HttpTestingController;
  let service: OrderService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(OrderService);
  });

  afterEach(() => http.verify());

  const backendOrder = {
    externalId: 'o1', userExternalId: 'u1', total: 3000, createdAt: '2026-01-10T12:00:00', status: 'PENDING_PAYMENT',
    deliveryType: 'PICKUP', expiresAt: '2026-01-10T13:00:00', items: [{ externalId: 'i1', quantity: 2, unitPrice: 1500, subtotal: 3000 }]
  };

  it('downloads the receipt as a Blob, from the receipt endpoint', () => {
    let received: Blob | undefined;
    service.downloadReceipt('o1').subscribe(file => (received = file));

    const request = http.expectOne(`${API_URL}/api/orders/o1/receipt`);
    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');
    const file = new Blob(['%PDF'], { type: 'application/pdf' });
    request.flush(file);

    expect(received).toBe(file);
  });

  it('sends the checkout with the idempotency key and the delivery data', () => {
    service.checkout({ deliveryType: 'DELIVERY', addressId: 'a1' }, 'key-123').subscribe();

    const request = http.expectOne(request => request.url === `${API_URL}/api/carts/checkout`);
    expect(request.request.headers.get('Idempotency-Key')).toBe('key-123');
    expect(request.request.params.get('deliveryType')).toBe('DELIVERY');
    expect(request.request.params.get('addressId')).toBe('a1');
    request.flush(backendOrder, { status: 201, statusText: 'Created' });
  });

  it('sends the total the customer is looking at (expectedTotal) with two decimals, and not as part of the request data', () => {
    service.checkout({ deliveryType: 'PICKUP' }, 'k', 20000).subscribe();

    const request = http.expectOne(request => request.url === `${API_URL}/api/carts/checkout`);
    expect(request.request.params.get('expectedTotal')).toBe('20000.00');
    request.flush(backendOrder, { status: 201, statusText: 'Created' });
  });

  it('does not send expectedTotal when it is not given', () => {
    service.checkout({ deliveryType: 'PICKUP' }, 'k').subscribe();

    const request = http.expectOne(request => request.url === `${API_URL}/api/carts/checkout`);
    expect(request.request.params.has('expectedTotal')).toBe(false);
    request.flush(backendOrder, { status: 201, statusText: 'Created' });
  });

  it('maps the price breakdown of the order and its lines (and leaves nulls for historical orders)', () => {
    let result: any;

    service.getOrderById('o1').subscribe(order => (result = order));
    http.expectOne(`${API_URL}/api/orders/o1`).flush({
      ...backendOrder,
      total: 20000,
      itemsOriginalTotal: 30000,
      promotionsDiscountTotal: 10000,
      items: [{
        externalId: 'i1', quantity: 3, unitPrice: 6666.67, subtotal: 20000,
        originalUnitPrice: 10000, originalTotal: 30000, discountAmount: 10000, priceSource: 'PROMOTION',
        promotionName: 'Fin de semana', promotionDetail: '2x1'
      }]
    });

    expect(result.itemsOriginalTotal).toBe(30000);
    expect(result.promotionsDiscountTotal).toBe(10000);
    expect(result.items[0]).toMatchObject({
      originalUnitPrice: 10000, originalTotal: 30000, discountAmount: 10000, subtotal: 20000,
      priceSource: 'PROMOTION', promotionName: 'Fin de semana', promotionDetail: '2x1'
    });

    service.getOrderById('o2').subscribe(order => (result = order));
    http.expectOne(`${API_URL}/api/orders/o2`).flush(backendOrder);

    expect(result.itemsOriginalTotal).toBeNull();
    expect(result.items[0].originalUnitPrice).toBeNull();
    expect(result.items[0].discountAmount).toBeNull();
    expect(result.items[0].priceSource).toBeNull();
  });

  it('does not send an address for a pickup', () => {
    service.checkout({ deliveryType: 'PICKUP' }, 'k').subscribe();

    const request = http.expectOne(request => request.url === `${API_URL}/api/carts/checkout`);
    expect(request.request.params.has('addressId')).toBe(false);
    request.flush(backendOrder, { status: 201, statusText: 'Created' });
  });

  it('tells a replayed checkout (200) from a new order (201)', () => {
    const outcomes: boolean[] = [];

    service.checkout({ deliveryType: 'PICKUP' }, 'k1').subscribe(result => outcomes.push(result.replayed));
    http.expectOne(request => request.url.endsWith('/carts/checkout')).flush(backendOrder, { status: 200, statusText: 'OK' });

    service.checkout({ deliveryType: 'PICKUP' }, 'k2').subscribe(result => outcomes.push(result.replayed));
    http.expectOne(request => request.url.endsWith('/carts/checkout')).flush(backendOrder, { status: 201, statusText: 'Created' });

    expect(outcomes).toEqual([true, false]);
  });

  it('maps the order list with the payment deadline', () => {
    let deadline: string | null | undefined;

    service.getMyOrders().subscribe(result => (deadline = result.items[0].expiresAt));
    http.expectOne(`${API_URL}/api/orders/user?page=0&size=20`)
      .flush({ content: [backendOrder], page: { number: 0, size: 20, totalElements: 1, totalPages: 1 } });

    expect(deadline).toBe('2026-01-10T13:00:00');
  });

  it('maps a pending order in full', () => {
    service.getMyPendingOrders().subscribe(orders => {
      expect(orders[0].id).toBe('o1');
      expect(orders[0].items[0].quantity).toBe(2);
      expect(orders[0].delivery).toBeNull();
    });
    http.expectOne(`${API_URL}/api/orders/user/pending`).flush([backendOrder]);
  });

  it('cancels with a POST to the order', () => {
    service.cancelOrder('o1').subscribe();

    const request = http.expectOne(`${API_URL}/api/orders/o1/cancel`);
    expect(request.request.method).toBe('POST');
    request.flush(null);
  });

  it('uses the administration endpoints for staff', () => {
    service.getAllOrders().subscribe();
    http.expectOne(`${API_URL}/api/orders/admin?page=0&size=20`).flush({ content: [] });

    service.getOrdersByUser('u9', { page: 2, size: 10 }).subscribe();
    http.expectOne(`${API_URL}/api/orders/admin/user/u9?page=2&size=10`).flush({ content: [] });

    service.getAdminOrderById('o1').subscribe();
    http.expectOne(`${API_URL}/api/orders/admin/o1`).flush(backendOrder);
  });
});
