import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { MERCADO_PAGO_CONFIG } from '../../../config/mercadopago';
import { Order } from '../../../models/order';
import { AuthService } from '../../../services/auth.service';
import { MercadoPagoCheckoutService } from '../../../services/mercadopago-checkout';
import { OrderService } from '../../../services/order.service';
import { PaymentService } from '../../../services/payment.service';
import { TransferSettingsService } from '../../../services/transfer-settings.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { OrderDetail, VERIFY_DELAYS_MS } from './order-detail';
import { hasDuplicates, liveRegions, liveTexts, nestedLiveRegions, refresh } from '../../../testing/live-regions';

const baseOrder: Order = {
  id: 'abcdef12-0000-0000-0000-000000000000',
  userId: 'user-1',
  addressId: null,
  total: 3000,
  createdAt: '2026-01-10T12:00:00',
  status: 'PENDING_PAYMENT',
  deliveryType: 'DELIVERY',
  customerName: null,
  expiresAt: '2026-01-10T13:00:00',
  cancellationReason: null,
  cancelledAt: null,
  delivery: {
    street: 'Av. Siempre Viva',
    streetNumber: '742',
    floor: '3',
    apartmentNumber: 'B',
    city: 'Mar del Plata',
    zipCode: '7600'
  },
  items: [{
    id: 'oi-1',
    orderId: 'abcdef12-0000-0000-0000-000000000000',
    productVariantId: 'variant-1',
    quantity: 2,
    unitPrice: 1500,
    subtotal: 3000,
    productName: 'Malbec Reserva',
    variantAttribute: '750 ml'
  }]
};

describe('OrderDetail', () => {
  let fixture: ComponentFixture<OrderDetail>;
  let variantService: { getVariantById: ReturnType<typeof vi.fn> };

  const configure = async (order: Order, roles: string[] = [], transferAvailable = true, mercadoPago = false,
    payment: { status: string } | null = null) => {
    variantService = { getVariantById: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [OrderDetail],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: order.id }),
              queryParamMap: convertToParamMap({})
            }
          }
        },
        { provide: OrderService, useValue: { getOrderById: () => of(order), getAdminOrderById: () => of(order), cancelOrder: vi.fn() } },
        { provide: PaymentService, useValue: { getByOrder: vi.fn().mockReturnValue(of(payment)), pay: vi.fn(), syncMercadoPago: vi.fn(() => of({ inProgress: false })) } },
        { provide: TransferSettingsService, useValue: { isAvailable: () => of(transferAvailable) } },
        { provide: ProductVariantService, useValue: variantService },
        { provide: ModalService, useValue: { confirm: vi.fn() } },
        { provide: MERCADO_PAGO_CONFIG, useValue: { enabled: mercadoPago, mode: 'sandbox' } },
        { provide: MercadoPagoCheckoutService, useValue: { start: vi.fn(), rememberedOrder: () => null, forget: vi.fn() } },
        {
          provide: AuthService,
          useValue: {
            hasRole: (role: string) => roles.includes(role),
            hasPermission: (permission: string) => permission === 'PAYMENT_CREATE' || (!!payment && permission === 'PAYMENT_READ'),
            hasAnyPermission: () => true
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(OrderDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  const receiptButton = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="receipt-button"]');
  const paymentWith = (status: string) =>
    ({ id: 'p', orderId: baseOrder.id, paymentMethod: 'TRANSFER', status, amount: 3000, createdAt: baseOrder.createdAt });

  it.each(['ROLE_CUSTOMER', 'ROLE_EMPLOYEE', 'ROLE_ADMIN'])(
    'offers the receipt of a paid order with an approved payment to %s', async role => {
      await configure({ ...baseOrder, status: 'PAID' }, [role], true, false, paymentWith('APPROVED'));

      expect(receiptButton()).not.toBeNull();
    });

  it.each([
    ['PENDING_PAYMENT', 'PENDING'],
    ['PENDING_PAYMENT', 'APPROVED'],
    ['PAID', 'PENDING'],
    ['PAID', 'REJECTED'],
    ['CANCELLED', 'REJECTED'],
    ['CANCELLED', 'APPROVED']
  ] as const)('does not offer the receipt with order %s and payment %s', async (status, paymentStatus) => {
    await configure({ ...baseOrder, status }, [], true, false, paymentWith(paymentStatus));

    expect(receiptButton()).toBeNull();
  });

  describe('charge under review', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const cancelled: Order = {
      ...baseOrder, status: 'CANCELLED', cancellationReason: 'EXPIRED', cancelledAt: '2026-01-10T13:00:00',
      paymentReview: 'RECEIVED'
    };

    it('explains that the payment arrived instead of showing a final cancellation', async () => {
      await configure(cancelled, [], true, true, paymentWith('REJECTED'));

      expect(text()).toContain('Recibimos tu pago');
      expect(text()).toContain('No hagas otro pago');
      expect(root().querySelector('.status-badge')?.textContent).toContain('En revisión');
      for (const hidden of ['Cancelado', 'Motivo de la cancelación', 'El pago no se concretó', 'no admite pagos']) {
        expect(text()).not.toContain(hidden);
      }
      expect(root().querySelector('form.payment-form')).toBeNull();
    });

    it.each(['RECEIVED', 'VERIFYING'] as const)('offers neither paying nor cancelling a pending order (%s)', async paymentReview => {
      await configure({ ...baseOrder, paymentReview }, [], true, true);

      expect(root().querySelector('form.payment-form')).toBeNull();
      expect(root().querySelector('.btn-danger')).toBeNull();
      expect(text()).toContain('No hagas otro pago');
      expect(text()).not.toContain('Podés pagarlo hasta');
      expect(text()).not.toContain('Pendiente de pago');
    });

    it('does not claim the money arrived while the charge is unverified', async () => {
      await configure({ ...cancelled, paymentReview: 'VERIFYING' });

      expect(text()).toContain('Estamos verificando un cobro');
      expect(text()).not.toContain('Recibimos tu pago');
    });

    it('keeps a paid order as paid when there is an extra charge', async () => {
      await configure({ ...baseOrder, status: 'PAID', paymentReview: 'RECEIVED' }, [], true, false, paymentWith('APPROVED'));

      expect(root().querySelector('.status-badge')?.textContent).toContain('Pagado');
      expect(text()).toContain('Recibimos un cobro adicional');
      expect(receiptButton()).not.toBeNull();
    });
  });

  it('does not offer the receipt when the payment is unknown', async () => {
    await configure({ ...baseOrder, status: 'PAID' });

    expect(receiptButton()).toBeNull();
  });

  it('shows the product names saved with the order, without asking for each variant', async () => {
    await configure(baseOrder);

    expect(text()).toContain('Malbec Reserva');
    expect(text()).toContain('750 ml');
    // Antes pedía cada variante por separado, y fallaba si ya no estaba activa.
    expect(variantService.getVariantById).not.toHaveBeenCalled();
  });

  it('shows until when a pending order can be paid and its delivery address', async () => {
    await configure(baseOrder);

    expect(text()).toContain('Podés pagarlo hasta');
    expect(text()).toContain('Av. Siempre Viva 742, Piso 3, Depto B, Mar del Plata · CP 7600');
    expect(fixture.nativeElement.querySelector('.payment-form')).not.toBeNull();
  });

  it('shows why and when a cancelled order was cancelled', async () => {
    await configure({
      ...baseOrder,
      status: 'CANCELLED',
      cancellationReason: 'EXPIRED',
      cancelledAt: '2026-01-10T13:00:30'
    });

    expect(text()).toContain('Venció el plazo de pago');
    expect(text()).not.toContain('Podés pagarlo hasta');
    expect(fixture.nativeElement.querySelector('.payment-form')).toBeNull();
  });

  it('does not show a delivery address for a pickup order', async () => {
    await configure({ ...baseOrder, deliveryType: 'PICKUP', delivery: null });

    expect(text()).not.toContain('Dirección de entrega');
  });
  // ---------- Etapa 2: desglose de precios ----------

  const promoOrder: Order = {
    ...baseOrder,
    status: 'PAID',
    total: 20000,
    itemsOriginalTotal: 30000,
    promotionsDiscountTotal: 10000,
    items: [{
      ...baseOrder.items[0],
      quantity: 3,
      unitPrice: 6666.67,
      subtotal: 20000,
      originalUnitPrice: 10000,
      originalTotal: 30000,
      discountAmount: 10000,
      priceSource: 'PROMOTION',
      promotionName: 'Fin de semana',
      promotionDetail: '2x1'
    }]
  };

  it('shows quantity, list price, the discount with its promotion, the final subtotal and the totals', async () => {
    await configure(promoOrder);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.items-head')?.textContent).toContain('Precio de lista');
    expect(element.querySelector('.items-row .item-quantity')?.textContent?.trim()).toBe('3');
    expect(element.querySelector('.items-row .item-price')?.textContent).toContain('$10.000');
    expect(element.querySelector('[data-testid="promo-note"]')?.textContent).toContain('Promoción 2x1');
    expect(element.querySelector('[data-testid="promo-note"]')?.textContent).toContain('−$10.000');
    // El cliente nunca ve el nombre interno de la promoción.
    expect(element.textContent).not.toContain('Fin de semana');
    expect(element.querySelector('.items-row .item-subtotal')?.textContent).toContain('$20.000');
    expect(element.querySelector('[data-testid="order-subtotal"]')?.textContent).toContain('$30.000');
    expect(element.querySelector('[data-testid="order-discounts"]')?.textContent).toContain('−$10.000');
    expect(element.querySelector('.items-total:last-of-type')?.textContent).toContain('$20.000');
    // El unitario efectivo (6.666,67) nunca se muestra.
    expect(element.textContent).not.toContain('6,666.67');
  });

  it('shows the internal name of the promotion to the staff of the management', async () => {
    await configure(promoOrder, ['ROLE_EMPLOYEE']);
    const note = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="promo-note"]');

    expect(note?.textContent).toContain('Promo «Fin de semana» (2x1)');
    expect(note?.textContent).toContain('−$10.000');
  });

  it('shows the internal name to an administrator too, and the commercial label to a customer', async () => {
    await configure(promoOrder, ['ROLE_ADMIN']);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="promo-note"]')?.textContent).toContain('«Fin de semana»');

    TestBed.resetTestingModule();
    await configure(promoOrder, ['ROLE_CUSTOMER']);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="promo-note"]')?.textContent).toContain('Promoción 2x1');
  });

  it('a historical order (without breakdown) is shown exactly as before', async () => {
    await configure({ ...baseOrder, status: 'PAID' });
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.items-head')?.textContent).toContain('Precio unitario');
    expect(element.querySelector('.items-head')?.textContent).not.toContain('Precio de lista');
    expect(element.querySelector('.items-row .item-price')?.textContent).toContain('$1.500');
    expect(element.querySelector('.items-row .item-subtotal')?.textContent).toContain('$3.000');
    expect(element.querySelector('[data-testid="promo-note"]')).toBeNull();
    expect(element.querySelector('[data-testid="order-discounts"]')).toBeNull();
    expect(element.querySelector('[data-testid="order-subtotal"]')).toBeNull();
  });

  it('an order with breakdown but without discounts shows no discount rows', async () => {
    await configure({
      ...baseOrder,
      status: 'PAID',
      itemsOriginalTotal: 3000,
      promotionsDiscountTotal: 0,
      items: [{ ...baseOrder.items[0], originalUnitPrice: 1500, originalTotal: 3000, discountAmount: 0, priceSource: 'RETAIL' }]
    });
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[data-testid="order-discounts"]')).toBeNull();
    expect(element.querySelector('[data-testid="promo-note"]')).toBeNull();
    expect(element.querySelector('.items-row .item-price')?.textContent).toContain('$1.500');
  });


  const methods = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('.method input')]
    .map(input => input.dataset['method']);

  const payment = (paymentMethod: string) =>
    ({ id: 'p-1', orderId: baseOrder.id, paymentMethod, amount: 3000, status: 'PENDING', createdAt: baseOrder.createdAt });

  const payService = () => TestBed.inject(PaymentService) as unknown as { pay: ReturnType<typeof vi.fn> };

  it('shows the method options with the purchase summary on the side while the customer has to pay', async () => {
    await configure(baseOrder);
    const root = fixture.nativeElement as HTMLElement;

    // Transferencia primero; Mercado Pago a la vista pero deshabilitado.
    expect(methods()).toEqual(['TRANSFER', 'MERCADO_PAGO']);
    expect(root.querySelector<HTMLInputElement>('[data-method="MERCADO_PAGO"]')!.disabled).toBe(true);
    expect(root.querySelector('.method-logo')!.getAttribute('src')).toBe('mercado-pago.svg');
    expect(root.querySelector('.method-logo')!.getAttribute('alt')).toBe('Mercado Pago');
    expect(Array.from(root.querySelectorAll('.method.disabled li'), li => li.textContent!.trim())).toEqual([
      'Tarjeta de crédito', 'Tarjeta de débito', 'Dinero disponible en tu cuenta de Mercado Pago'
    ]);
    expect(root.querySelector('.detail-layout.with-aside app-order-summary')?.textContent).toContain('Malbec Reserva');
    expect(root.querySelector('.items-card')).toBeNull();
    expect(root.querySelector('.whatsapp')).toBeNull();
  });

  it('takes the customer to the instructions screen after choosing transfer', async () => {
    await configure(baseOrder);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    payService().pay.mockReturnValue(of(payment('TRANSFER')));

    fixture.componentInstance.pay();

    expect(payService().pay).toHaveBeenCalledWith({ orderId: baseOrder.id, paymentMethod: 'TRANSFER' });
    expect(navigate).toHaveBeenCalledWith(['/orders', baseOrder.id, 'transfer']);
  });

  const mpStart = () => (TestBed.inject(MercadoPagoCheckoutService) as unknown as { start: ReturnType<typeof vi.fn> }).start;

  it('keeps Mercado Pago disabled by default: «Próximamente», nothing is requested', async () => {
    await configure(baseOrder);
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector<HTMLInputElement>('[data-method="MERCADO_PAGO"]')!.disabled).toBe(true);
    expect(text()).toContain('Próximamente');

    fixture.componentInstance.paymentForm.patchValue({ paymentMethod: 'MERCADO_PAGO' });
    fixture.componentInstance.pay();

    expect(mpStart()).not.toHaveBeenCalled();
    expect(payService().pay).not.toHaveBeenCalled();
    refresh(fixture);
    expect(root.querySelector<HTMLButtonElement>('.btn-continue')!.disabled).toBe(true);
  });

  describe('with Mercado Pago enabled', () => {
    it('offers it as a working option, without «Próximamente»', async () => {
      await configure(baseOrder, [], true, true);
      const root = fixture.nativeElement as HTMLElement;

      expect(methods()).toEqual(['TRANSFER', 'MERCADO_PAGO']);
      expect(root.querySelector<HTMLInputElement>('[data-method="MERCADO_PAGO"]')!.disabled).toBe(false);
      expect(text()).not.toContain('Próximamente');
    });

    it('asks the backend for the checkout (and never registers a payment from Angular)', async () => {
      await configure(baseOrder, [], true, true);
      mpStart().mockReturnValue(of(undefined));

      fixture.componentInstance.paymentForm.patchValue({ paymentMethod: 'MERCADO_PAGO' });
      fixture.componentInstance.pay();

      expect(mpStart()).toHaveBeenCalledWith(baseOrder.id);
      expect(payService().pay).not.toHaveBeenCalled();
    });

    it('shows the error and unlocks the button when the checkout cannot start', async () => {
      await configure(baseOrder, [], true, true);
      mpStart().mockReturnValue(throwError(() => ({ status: 503, error: { message: 'x' } })));

      fixture.componentInstance.paymentForm.patchValue({ paymentMethod: 'MERCADO_PAGO' });
      fixture.componentInstance.pay();
      refresh(fixture);

      expect(fixture.componentInstance.paying).toBe(false);
      expect(text()).toContain('Mercado Pago no está disponible en este momento.');
    });

    it('does not touch the transfer flow', async () => {
      await configure(baseOrder, [], true, true);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      payService().pay.mockReturnValue(of(payment('TRANSFER')));

      fixture.componentInstance.pay();

      expect(payService().pay).toHaveBeenCalledWith({ orderId: baseOrder.id, paymentMethod: 'TRANSFER' });
      expect(navigate).toHaveBeenCalledWith(['/orders', baseOrder.id, 'transfer']);
      expect(mpStart()).not.toHaveBeenCalled();
    });

    it('selects Mercado Pago when the store cannot take transfers', async () => {
      await configure(baseOrder, [], false, true);

      expect(fixture.componentInstance.paymentForm.value.paymentMethod).toBe('MERCADO_PAGO');
      expect((fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.btn-continue')!.disabled).toBe(false);
    });

    it('offers no method change once the transfer was declared', async () => {
      await configure(baseOrder, [], true, true);
      fixture.componentInstance.payment = { ...payment('TRANSFER'), transferDeclaredAt: '2026-01-10T12:30:00' } as never;
      refresh(fixture);

      expect((fixture.nativeElement as HTMLElement).querySelector('.payment-form')).toBeNull();
    });
  });

  it('does not let a customer change method after declaring the transfer', async () => {
    await configure(baseOrder);
    fixture.componentInstance.payment = { ...payment('TRANSFER'), transferDeclaredAt: '2026-01-10T12:30:00' } as never;
    refresh(fixture);

    expect((fixture.nativeElement as HTMLElement).querySelector('.payment-form')).toBeNull();
    expect(text()).toContain('comunicate con la vinoteca');
  });

  it('cannot continue while the store has no account data', async () => {
    await configure(baseOrder, [], false);

    expect(methods()).toEqual(['MERCADO_PAGO']);
    expect(text()).toContain('transferencia no está disponible');
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.btn-continue')!.disabled).toBe(true);
  });

  describe('accessible notices', () => {
    const root = () => fixture.nativeElement as HTMLElement;

    it('announces errors as alerts and confirmations and loading as polite statuses, without repeating', async () => {
      await configure(baseOrder);
      const component = fixture.componentInstance;

      component.errorMessage = 'No se pudo cargar el pedido.';
      component.successMessage = 'Pedido cancelado.';
      component.paymentError = 'El pago fue rechazado.';
      refresh(fixture);

      expect(root().querySelector('.message.error')?.getAttribute('role')).toBe('alert');
      expect(root().querySelector('.message.success')?.getAttribute('role')).toBe('status');
      expect(root().querySelector('.payment-form .field-error')?.getAttribute('role')).toBe('alert');
      expect(nestedLiveRegions(root())).toHaveLength(0);
      expect(hasDuplicates(liveTexts(root()))).toBe(false);

      component.loading = true;
      refresh(fixture);
      expect(root().querySelector('.loading')?.getAttribute('role')).toBe('status');
    });

    it('marks the payment form as busy while paying', async () => {
      await configure(baseOrder);
      const component = fixture.componentInstance;

      component.paying = true;
      refresh(fixture);
      expect(root().querySelector('form.payment-form')?.getAttribute('aria-busy')).toBe('true');

      component.paying = false;
      refresh(fixture);
      expect(root().querySelector('form.payment-form')?.getAttribute('aria-busy')).toBe('false');
    });
  });

});

describe('OrderDetail: confirmación del pago', () => {
  const mpPayment = (status: string) => ({
    id: 'p', orderId: baseOrder.id, paymentMethod: 'MERCADO_PAGO', status, amount: 3000, createdAt: baseOrder.createdAt
  });
  const paidOrder: Order = { ...baseOrder, status: 'PAID' };

  let fixture: ComponentFixture<OrderDetail>;
  let getOrder: ReturnType<typeof vi.fn>;
  let getPayment: ReturnType<typeof vi.fn>;
  let sync: ReturnType<typeof vi.fn>;
  let start: ReturnType<typeof vi.fn>;
  let remembered: string | null;

  beforeEach(() => {
    vi.useFakeTimers();
    getOrder = vi.fn(() => of(baseOrder));
    getPayment = vi.fn(() => of(mpPayment('PENDING')));
    sync = vi.fn(() => of({ inProgress: false }));
    start = vi.fn();
    remembered = null;
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  const setup = async (roles: string[] = []) => {
    await TestBed.configureTestingModule({
      imports: [OrderDetail],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: baseOrder.id }), queryParamMap: convertToParamMap({}) } }
        },
        { provide: OrderService, useValue: { getOrderById: getOrder, getAdminOrderById: getOrder } },
        { provide: PaymentService, useValue: { getByOrder: getPayment, syncMercadoPago: sync, pay: vi.fn() } },
        { provide: TransferSettingsService, useValue: { isAvailable: () => of(true) } },
        { provide: ProductVariantService, useValue: {} },
        { provide: ModalService, useValue: { confirm: vi.fn() } },
        { provide: MERCADO_PAGO_CONFIG, useValue: { enabled: true, mode: 'sandbox' } },
        { provide: MercadoPagoCheckoutService, useValue: { start, rememberedOrder: () => remembered, forget: vi.fn() } },
        {
          provide: AuthService,
          useValue: { hasRole: (role: string) => roles.includes(role), hasPermission: () => true, hasAnyPermission: () => true }
        }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(OrderDetail);
    await settle();
  };

  const settle = async (ms = 0) => {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  };

  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent ?? '';
  const click = async (selector: string) => {
    root().querySelector<HTMLButtonElement>(selector)!.click();
    await settle();
  };
  const paid = () => {
    getOrder.mockReturnValue(of(paidOrder));
    getPayment.mockReturnValue(of(mpPayment('APPROVED')));
  };

  it('verifies a pending payment instead of offering to pay again', async () => {
    await setup();

    expect(text()).toContain('Estamos verificando tu pago');
    expect(text()).toContain('no vuelvas a pagar');
    expect(root().querySelector('form.payment-form')).toBeNull();
    expect(sync).toHaveBeenCalledWith(baseOrder.id);
  });

  it('replaces the screen with the confirmation when the backend reports the order as paid', async () => {
    await setup();
    paid();

    await settle(VERIFY_DELAYS_MS[0]);

    for (const expected of ['¡Tu pago fue confirmado!', '#ABCDEF12', 'Malbec Reserva', '2 unidades', 'Mercado Pago',
      'Pagado', 'Total pagado', 'Volver a la tienda']) {
      expect(text()).toContain(expected);
    }
    expect(root().querySelector('form.payment-form')).toBeNull();
    expect(text()).not.toContain('Pendiente de pago');

    await click('.view-detail');
    expect(text()).toContain('Detalle del pedido');
    expect(text()).not.toContain('¡Tu pago fue confirmado!');
  });

  it('stops asking after the last attempt and lets the customer ask again', async () => {
    await setup();

    await settle(VERIFY_DELAYS_MS.reduce((total, delay) => total + delay, 0) + 600000);

    expect(sync).toHaveBeenCalledTimes(1 + VERIFY_DELAYS_MS.length);
    expect(text()).toContain('Todavía no tenemos la confirmación');
    paid();
    await click('.verify-now');
    expect(text()).toContain('¡Tu pago fue confirmado!');
  });

  it('keeps the status unknown when the connection is lost, and offers to check again', async () => {
    await setup();
    getOrder.mockReturnValue(throwError(() => ({ status: 0 })));

    await settle(VERIFY_DELAYS_MS[0]);
    const calls = sync.mock.calls.length;
    await settle(600000);

    expect(sync).toHaveBeenCalledTimes(calls);
    expect(text()).toContain('El estado de tu pago es desconocido');
    expect(text()).not.toContain('fue confirmado');
    expect(root().querySelector('.pay-now')).toBeNull();
    paid();
    await click('.verify-now');
    expect(text()).toContain('¡Tu pago fue confirmado!');
  });

  it('offers the form again to whoever did not pay, but not while Mercado Pago is processing', async () => {
    await setup();
    await click('.pay-now');
    expect(root().querySelector('form.payment-form')).not.toBeNull();

    sync.mockReturnValue(of({ inProgress: true }));
    await settle(VERIFY_DELAYS_MS[0]);

    expect(root().querySelector('form.payment-form')).toBeNull();
    expect(root().querySelector('.pay-now')).toBeNull();
  });

  it('shows the confirmation, not an error, when paying again finds the order already paid', async () => {
    start.mockReturnValue(throwError(() => ({ status: 409, error: 'Este pedido ya está pagado.' })));
    await setup();
    await click('.pay-now');
    paid();

    fixture.componentInstance.pay();
    await settle();

    expect(text()).toContain('¡Tu pago fue confirmado!');
  });

  it('confirms an order paid meanwhile when the customer comes from Mercado Pago to the order itself', async () => {
    paid();
    remembered = baseOrder.id;

    await setup();

    expect(text()).toContain('¡Tu pago fue confirmado!');
  });

  it('shows the usual detail for an order that was already paid', async () => {
    paid();

    await setup();

    expect(text()).not.toContain('¡Tu pago fue confirmado!');
    expect(text()).toContain('El pedido fue pagado correctamente.');
    expect(sync).not.toHaveBeenCalled();
  });

  it('does not check payments for the staff', async () => {
    await setup(['ROLE_ADMIN']);

    expect(sync).not.toHaveBeenCalled();
  });

  describe('before knowing the payment', () => {
    const form = () => root().querySelector('form.payment-form');

    it('shows a loading state, never the form, while a payment under verification is being read', async () => {
      const answer = new Subject<ReturnType<typeof mpPayment>>();
      getPayment.mockReturnValue(answer);
      await setup();

      expect(form()).toBeNull();
      expect(root().querySelector('app-order-summary')).toBeNull();
      expect(text()).toContain('Cargando el estado del pago');

      getPayment.mockReturnValue(of(mpPayment('PENDING')));
      answer.next(mpPayment('PENDING'));
      await settle();

      expect(form()).toBeNull();
      expect(text()).toContain('Estamos verificando tu pago');
      expect(text()).not.toContain('Cargando el estado del pago');
    });

    it('offers to pay once the backend says there is no payment', async () => {
      getPayment.mockReturnValue(throwError(() => ({ status: 404 })));
      await setup();

      expect(form()).not.toBeNull();
    });

    it('does not offer to pay when the payment cannot be read, and allows retrying', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      getPayment.mockReturnValue(throwError(() => ({ status: 500 })));
      await setup();

      expect(form()).toBeNull();
      expect(text()).toContain('No pudimos consultar el estado del pago');

      getPayment.mockReturnValue(throwError(() => ({ status: 404 })));
      await click('.retry-payment');

      expect(form()).not.toBeNull();
    });

    it('hides the form of a restored page until the payment is read again', async () => {
      getPayment.mockReturnValue(throwError(() => ({ status: 404 })));
      await setup();
      expect(form()).not.toBeNull();

      getPayment.mockReturnValue(new Subject());
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      await settle();

      expect(form()).toBeNull();
    });
  });

});
