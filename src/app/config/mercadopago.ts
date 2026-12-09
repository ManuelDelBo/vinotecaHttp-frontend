import { InjectionToken } from '@angular/core';

import { environment } from '../../environments/environment';

export type MercadoPagoMode = 'sandbox' | 'production';

export interface MercadoPagoConfig {
    enabled: boolean;
    mode: MercadoPagoMode;
}

/** Se inyecta (y no se lee `environment` directo) para poder probar el flujo encendido y apagado. */
export const MERCADO_PAGO_CONFIG = new InjectionToken<MercadoPagoConfig>('MERCADO_PAGO_CONFIG', {
    providedIn: 'root',
    factory: () => ({ enabled: environment.mercadoPagoEnabled === true, mode: environment.mercadoPagoMode })
});

/**
 * Unicos dominios (exactos, sin comodines) a los que se manda al cliente a pagar, segun el entorno configurado.
 * PENDIENTE DE CONFIRMAR en las pruebas de Sandbox: el dominio exacto que devuelve la Orders API.
 */
export const MERCADO_PAGO_CHECKOUT_HOSTS: Record<MercadoPagoMode, readonly string[]> = {
    sandbox: ['www.mercadopago.com.ar', 'sandbox.mercadopago.com.ar'],
    production: ['www.mercadopago.com.ar']
};

/** https, host exacto del entorno, sin usuario ni contrasena ni puerto. */
export function isOfficialCheckoutUrl(value: unknown, mode: MercadoPagoMode): value is string {
    if (typeof value !== 'string' || value.length > 2048) {
        return false;
    }

    let url: URL;
    try {
        url = new URL(value);
    } catch {
        return false;
    }

    return url.protocol === 'https:'
        && url.port === ''
        && url.username === ''
        && url.password === ''
        && MERCADO_PAGO_CHECKOUT_HOSTS[mode].includes(url.hostname);
}
