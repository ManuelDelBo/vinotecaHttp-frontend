import { MERCADO_PAGO_CHECKOUT_HOSTS, isOfficialCheckoutUrl } from './mercadopago';
import { environment } from '../../environments/environment';
import { environment as production } from '../../environments/environment.production';

describe('Mercado Pago configuration', () => {
  it('only ever uses Sandbox in development', () => {
    expect(environment.production).toBe(false);
    expect(environment.mercadoPagoMode).toBe('sandbox');
  });

  it('is disabled by default in production', () => {
    expect(production.mercadoPagoEnabled).toBe(false);
    expect(production.mercadoPagoMode).toBe('production');
  });

  it('accepts only https on the exact official hosts of the configured mode', () => {
    expect(isOfficialCheckoutUrl('https://www.mercadopago.com.ar/checkout/v1/redirect?pref=1', 'sandbox')).toBe(true);
    expect(isOfficialCheckoutUrl('https://sandbox.mercadopago.com.ar/checkout/x', 'sandbox')).toBe(true);
    expect(isOfficialCheckoutUrl('https://www.mercadopago.com.ar/checkout/x', 'production')).toBe(true);
    // El host de pruebas no vale en produccion.
    expect(isOfficialCheckoutUrl('https://sandbox.mercadopago.com.ar/checkout/x', 'production')).toBe(false);
  });

  it.each([
    'http://www.mercadopago.com.ar/checkout',
    'https://evil.com/checkout',
    'https://www.mercadopago.com.ar.evil.com/checkout',
    'https://evilmercadopago.com.ar/checkout',
    'https://otro.mercadopago.com.ar/checkout',
    'https://mercadopago.com.ar/checkout',
    'https://www.mercadopago.com.ar@evil.com/',
    'https://user:pass@www.mercadopago.com.ar/checkout',
    'https://www.mercadopago.com.ar:8443/checkout',
    'javascript:alert(1)',
    'data:text/html,hola',
    '//www.mercadopago.com.ar/checkout',
    '/checkout',
    '',
    'no es una url'
  ])('rejects %s', value => {
    expect(isOfficialCheckoutUrl(value, 'sandbox')).toBe(false);
  });

  it('rejects anything that is not a string', () => {
    for (const value of [null, undefined, 42, {}, ['https://www.mercadopago.com.ar/']]) {
      expect(isOfficialCheckoutUrl(value, 'sandbox')).toBe(false);
    }
  });

  it('lists hosts without wildcards', () => {
    for (const hosts of Object.values(MERCADO_PAGO_CHECKOUT_HOSTS)) {
      hosts.forEach(host => expect(host).not.toContain('*'));
    }
  });
});
