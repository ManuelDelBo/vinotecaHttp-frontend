import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Order, OrderStatus } from '../../../models/order';
import { Payment, PaymentStatus } from '../../../models/payment';
import { AuthService } from '../../../services/auth.service';
import { MercadoPagoCheckoutService } from '../../../services/mercadopago-checkout';
import { OrderService } from '../../../services/order.service';
import { PaymentService } from '../../../services/payment.service';
import { AUTO_CHECK_DELAY_MS, MAX_AUTO_CHECKS, MercadoPagoReturn } from './mercadopago-return';

const ORDER_ID = 'abcdef12-0000-0000-0000-000000000000';

const order = (status: OrderStatus) => ({ id: ORDER_ID, status, total: 3000 }) as Order;
const payment = (status: PaymentStatus) => ({ id: 'p', orderId: ORDER_ID, paymentMethod: 'MERCADO_PAGO', status }) as Payment;

describe('MercadoPagoReturn', () => {
  let fixture: ComponentFixture<MercadoPagoReturn>;
  let sync: ReturnType<typeof vi.fn>;
  let getOrder: ReturnType<typeof vi.fn>;
  let getPayment: ReturnType<typeof vi.fn>;
  let checkout: { rememberedOrder: ReturnType<typeof vi.fn>; forget: ReturnType<typeof vi.fn> };

  const setup = async (remembered: string | null, queryParams: Record<string, string> = {}) => {
    checkout = { rememberedOrder: vi.fn().mockReturnValue(remembered), forget: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [MercadoPagoReturn],
      providers: [
        provideRouter([]),
        // Lo que Mercado Pago agregue a la URL esta disponible, pero la pantalla no lo usa.
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } } },
        { provide: OrderService, useValue: { getOrderById: getOrder } },
        { provide: PaymentService, useValue: { getByOrder: getPayment, syncMercadoPago: sync } },
        { provide: MercadoPagoCheckoutService, useValue: checkout },
        { provide: AuthService, useValue: { hasAnyPermission: () => true } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(MercadoPagoReturn);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent ?? '';
  const state = () => root().querySelector('.result')!.getAttribute('data-state');
  const button = (label: string) =>
    [...root().querySelectorAll<HTMLElement>('a,button')].find(element => element.textContent!.includes(label));

  beforeEach(() => {
    sync = vi.fn(() => of({ inProgress: false }));
    getOrder = vi.fn();
    getPayment = vi.fn();
  });

  afterEach(() => vi.useRealTimers());

  it.each([
    ['PAID', 'APPROVED', true],
    ['PAID', 'PENDING', false],
    ['PENDING_PAYMENT', 'APPROVED', false],
    ['PENDING_PAYMENT', 'REJECTED', false],
    ['CANCELLED', 'REJECTED', false]
  ] as const)('with order %s and payment %s, offers the receipt: %s', async (orderStatus, paymentStatus, offered) => {
    getOrder.mockReturnValue(of(order(orderStatus)));
    getPayment.mockReturnValue(of(payment(paymentStatus)));
    vi.useFakeTimers();
    await setup(ORDER_ID);

    expect(button('Descargar comprobante') !== undefined).toBe(offered);
  });

  it('shows success only when the backend reports the payment as approved, and offers no retry', async () => {
    getOrder.mockReturnValue(of(order('PAID')));
    getPayment.mockReturnValue(of(payment('APPROVED')));
    await setup(ORDER_ID);

    expect(state()).toBe('approved');
    expect(text()).toContain('¡Tu pago fue confirmado!');
    expect(button('Intentar de nuevo')).toBeUndefined();
    expect(button('Actualizar estado')).toBeUndefined();
    expect(checkout.forget).toHaveBeenCalled();
  });

  it('ignores what the URL says: status=approved with a pending order stays pending', async () => {
    getOrder.mockReturnValue(of(order('PENDING_PAYMENT')));
    getPayment.mockReturnValue(of(payment('PENDING')));
    vi.useFakeTimers();
    await setup(ORDER_ID, { status: 'approved', collection_status: 'approved', payment_id: '123', external_reference: 'x' });

    expect(state()).toBe('pending');
    expect(text()).not.toContain('Pago confirmado');
  });

  it('shows a failure with retry while the order is still open', async () => {
    getOrder.mockReturnValue(of(order('PENDING_PAYMENT')));
    getPayment.mockReturnValue(of(payment('REJECTED')));
    await setup(ORDER_ID, { status: 'failure' });

    expect(state()).toBe('failed');
    expect(button('Intentar de nuevo')).toBeDefined();
  });

  it('offers no retry when the order is cancelled or expired', async () => {
    getOrder.mockReturnValue(of(order('CANCELLED')));
    getPayment.mockReturnValue(of(payment('REJECTED')));
    await setup(ORDER_ID);

    expect(state()).toBe('cancelled');
    expect(button('Intentar de nuevo')).toBeUndefined();
    expect(checkout.forget).toHaveBeenCalled();
  });

  it.each(['CANCELLED', 'PENDING_PAYMENT'] as const)(
    'explains a charge under review on a %s order, with no retry', async status => {
      getOrder.mockReturnValue(of({ ...order(status), paymentReview: 'RECEIVED' }));
      getPayment.mockReturnValue(of(payment('REJECTED')));
      await setup(ORDER_ID);

      expect(state()).toBe('review');
      expect(text()).toContain('Recibimos tu pago');
      expect(text()).toContain('No hagas otro pago');
      expect(text()).not.toContain('cancelado');
      expect(button('Intentar de nuevo')).toBeUndefined();
    });

  it('picks up a charge that is reported after the customer saw the order as cancelled', async () => {
    getOrder.mockReturnValueOnce(of(order('CANCELLED')))
      .mockReturnValue(of({ ...order('CANCELLED'), paymentReview: 'RECEIVED' }));
    getPayment.mockReturnValue(of(payment('REJECTED')));
    vi.useFakeTimers();
    await setup(ORDER_ID);
    expect(text()).toContain('Si llegaste a pagar, no vuelvas a hacerlo');

    await vi.advanceTimersByTimeAsync(AUTO_CHECK_DELAY_MS);
    fixture.detectChanges();

    expect(state()).toBe('review');
  });

  it('asks the backend to check Mercado Pago before reading the status, and still reads it if that fails', async () => {
    sync.mockReturnValue(throwError(() => ({ status: 503 })));
    getOrder.mockReturnValue(of(order('PAID')));
    getPayment.mockReturnValue(of(payment('APPROVED')));
    await setup(ORDER_ID);

    expect(sync).toHaveBeenCalledWith(ORDER_ID);
    expect(state()).toBe('approved');
    expect(button('Ver detalle del pedido')).toBeDefined();
    expect(button('Volver a la tienda')).toBeDefined();
  });

  it('never confirms from the URL or from the sync answer, only from the order and payment', async () => {
    sync.mockReturnValue(of({ inProgress: false, paid: true }));
    getOrder.mockReturnValue(of(order('PENDING_PAYMENT')));
    getPayment.mockReturnValue(of(payment('PENDING')));
    vi.useFakeTimers();
    await setup(ORDER_ID, { status: 'approved' });

    expect(state()).toBe('pending');
    expect(text()).toContain('no hace falta que');
    expect(text()).not.toContain('fue confirmado');
  });

  it('treats a missing payment as pending', async () => {
    getOrder.mockReturnValue(of(order('PENDING_PAYMENT')));
    getPayment.mockReturnValue(throwError(() => ({ status: 404 })));
    vi.useFakeTimers();
    await setup(ORDER_ID);

    expect(state()).toBe('pending');
  });

  it('polls a bounded number of times and then waits for the customer', async () => {
    getOrder.mockReturnValue(of(order('PENDING_PAYMENT')));
    getPayment.mockReturnValue(of(payment('PENDING')));
    vi.useFakeTimers();
    await setup(ORDER_ID);

    expect(getOrder).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(AUTO_CHECK_DELAY_MS * (MAX_AUTO_CHECKS + 10));

    expect(getOrder).toHaveBeenCalledTimes(1 + MAX_AUTO_CHECKS);
    expect(getPayment).toHaveBeenCalledTimes(1 + MAX_AUTO_CHECKS);
  });

  it('stops polling as soon as the payment is approved', async () => {
    getOrder.mockReturnValueOnce(of(order('PENDING_PAYMENT'))).mockReturnValue(of(order('PAID')));
    getPayment.mockReturnValueOnce(of(payment('PENDING'))).mockReturnValue(of(payment('APPROVED')));
    vi.useFakeTimers();
    await setup(ORDER_ID);

    await vi.advanceTimersByTimeAsync(AUTO_CHECK_DELAY_MS * 10);
    fixture.detectChanges();

    expect(state()).toBe('approved');
    expect(getOrder).toHaveBeenCalledTimes(2);
  });

  it('lets the customer refresh by hand while the order is pending', async () => {
    getOrder.mockReturnValue(of(order('PENDING_PAYMENT')));
    getPayment.mockReturnValue(of(payment('PENDING')));
    vi.useFakeTimers();
    await setup(ORDER_ID);
    await vi.advanceTimersByTimeAsync(AUTO_CHECK_DELAY_MS * 10);
    getOrder.mockClear();
    getOrder.mockReturnValue(of(order('PAID')));
    getPayment.mockReturnValue(of(payment('APPROVED')));

    button('Actualizar estado')!.click();
    fixture.detectChanges();

    expect(getOrder).toHaveBeenCalledOnce();
    expect(state()).toBe('approved');
  });

  it('stops the timer when the screen is left', async () => {
    getOrder.mockReturnValue(of(order('PENDING_PAYMENT')));
    getPayment.mockReturnValue(of(payment('PENDING')));
    vi.useFakeTimers();
    await setup(ORDER_ID);

    fixture.destroy();
    await vi.advanceTimersByTimeAsync(AUTO_CHECK_DELAY_MS * 10);

    expect(getOrder).toHaveBeenCalledTimes(1);
  });

  it('sends the customer to their orders when it does not know which order it was', async () => {
    await setup(null, { status: 'approved' });

    expect(state()).toBe('unknown');
    expect(getOrder).not.toHaveBeenCalled();
    expect(text()).not.toContain('Pago confirmado');
  });

  it('shows an error with a manual retry when the backend cannot be reached', async () => {
    getOrder.mockReturnValue(throwError(() => ({ status: 500 })));
    getPayment.mockReturnValue(of(null));
    await setup(ORDER_ID);

    expect(state()).toBe('error');
    expect(button('Reintentar')).toBeDefined();
  });
});
