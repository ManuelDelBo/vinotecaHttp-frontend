import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { API_URL } from '../config/api';
import { MERCADO_PAGO_CONFIG } from '../config/mercadopago';
import { CHECKOUT_REDIRECT, MercadoPagoCheckoutService } from './mercadopago-checkout';

describe('MercadoPagoCheckoutService', () => {
  const orderId = 'abcdef12-0000-0000-0000-000000000000';
  const url = `${API_URL}/api/payments/order/${orderId}/mercadopago/checkout`;
  let redirect: ReturnType<typeof vi.fn>;
  let http: HttpTestingController;
  let service: MercadoPagoCheckoutService;

  const setup = (enabled = true) => {
    redirect = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MERCADO_PAGO_CONFIG, useValue: { enabled, mode: 'sandbox' } },
        { provide: CHECKOUT_REDIRECT, useValue: redirect }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(MercadoPagoCheckoutService);
    sessionStorage.clear();
  };

  afterEach(() => sessionStorage.clear());

  it('asks the backend for the checkout and redirects only to the URL it returns', () => {
    setup();
    let failed = false;
    service.start(orderId).subscribe({ error: () => (failed = true) });

    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeNull();
    request.flush({ checkoutUrl: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref=1', expiresAt: '2026-01-10T13:00:00' });

    expect(failed).toBe(false);
    expect(redirect).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith('https://www.mercadopago.com.ar/checkout/v1/redirect?pref=1');
    expect(service.rememberedOrder()).toBe(orderId);
  });

  it.each([
    'https://evil.com/pay',
    'http://www.mercadopago.com.ar/checkout',
    'javascript:alert(1)',
    'https://www.mercadopago.com.ar.evil.com/'
  ])('does not redirect to %s', checkoutUrl => {
    setup();
    let error: Error | undefined;
    service.start(orderId).subscribe({ error: e => (error = e) });

    http.expectOne(url).flush({ checkoutUrl, expiresAt: '2026-01-10T13:00:00' });

    expect(error).toBeDefined();
    expect(redirect).not.toHaveBeenCalled();
    expect(service.rememberedOrder()).toBeNull();
  });

  it('propagates backend errors without redirecting', () => {
    setup();
    let status = 0;
    service.start(orderId).subscribe({ error: e => (status = e.status) });

    http.expectOne(url).flush({ code: 'MERCADOPAGO_NOT_AVAILABLE' }, { status: 503, statusText: 'x' });

    expect(status).toBe(503);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('does nothing when disabled', () => {
    setup(false);
    let failed = false;
    service.start(orderId).subscribe({ error: () => (failed = true) });

    http.expectNone(url);
    expect(failed).toBe(true);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('forgets the order, and ignores an old or corrupt record', () => {
    setup();
    sessionStorage.setItem('vinoteca.mercadopago.order', JSON.stringify({ orderId, at: Date.now() }));
    expect(service.rememberedOrder()).toBe(orderId);
    service.forget();
    expect(service.rememberedOrder()).toBeNull();

    sessionStorage.setItem('vinoteca.mercadopago.order', JSON.stringify({ orderId, at: Date.now() - 4 * 3600 * 1000 }));
    expect(service.rememberedOrder()).toBeNull();
    sessionStorage.setItem('vinoteca.mercadopago.order', '{no es json');
    expect(service.rememberedOrder()).toBeNull();
  });

  it('exposes no way to approve or change a payment', () => {
    setup();
    expect(Object.getOwnPropertyNames(Object.getPrototypeOf(service)).sort())
      .toEqual(['constructor', 'forget', 'remember', 'rememberedOrder', 'start']);
  });
});
