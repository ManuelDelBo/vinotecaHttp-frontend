import { InjectionToken, inject, Service } from '@angular/core';
import { Observable, map, throwError } from 'rxjs';

import { MERCADO_PAGO_CONFIG, isOfficialCheckoutUrl } from '../config/mercadopago';
import { PaymentService } from './payment.service';

/** Como se sale de Vinoteca: un token para poder probar sin abandonar la pagina. */
export const CHECKOUT_REDIRECT = new InjectionToken<(url: string) => void>('CHECKOUT_REDIRECT', {
    providedIn: 'root',
    factory: () => (url: string) => window.location.assign(url)
});

const STORAGE_KEY = 'vinoteca.mercadopago.order';
/** Pasado este tiempo se olvida el pedido: un retorno muy posterior no se asocia a nada. */
const REMEMBER_MS = 3 * 60 * 60 * 1000;

/**
 * Inicia Checkout Pro: pide el enlace al backend, comprueba que sea un dominio oficial y redirige SOLO a esa URL.
 * Recuerda el pedido (la URL de retorno es unica y no lo incluye). Nunca aprueba ni cambia estados.
 */
@Service()
export class MercadoPagoCheckoutService {

    private payments = inject(PaymentService);
    private config = inject(MERCADO_PAGO_CONFIG);
    private redirect = inject(CHECKOUT_REDIRECT);

    start(orderId: string): Observable<void> {
        if (!this.config.enabled) {
            return throwError(() => new Error('Mercado Pago no está disponible.'));
        }

        return this.payments.createMercadoPagoCheckout(orderId).pipe(
            map(checkout => {
                if (!isOfficialCheckoutUrl(checkout?.checkoutUrl, this.config.mode)) {
                    throw new Error('No pudimos iniciar el pago con Mercado Pago. Probá de nuevo más tarde.');
                }

                this.remember(orderId);
                this.redirect(checkout.checkoutUrl);
            })
        );
    }

    /** El pedido por el que se mando al cliente a pagar, si fue hace poco. */
    rememberedOrder(): string | null {
        try {
            const raw = sessionStorage.getItem(STORAGE_KEY);
            const saved = raw ? JSON.parse(raw) as { orderId?: unknown; at?: unknown } : null;

            if (saved && typeof saved.orderId === 'string' && typeof saved.at === 'number'
                && Date.now() - saved.at < REMEMBER_MS) {
                return saved.orderId;
            }
        } catch {
            // Almacenamiento no disponible o contenido ilegible: se trata como si no hubiera nada.
        }

        return null;
    }

    forget(): void {
        try {
            sessionStorage.removeItem(STORAGE_KEY);
        } catch {
            // Sin almacenamiento no hay nada que olvidar.
        }
    }

    private remember(orderId: string): void {
        try {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ orderId, at: Date.now() }));
        } catch {
            // Si no se puede guardar, la pantalla de retorno manda a «Mis pedidos».
        }
    }
}
