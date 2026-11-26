import { Injectable, inject } from '@angular/core';
import { distinctUntilChanged } from 'rxjs';

import { AuthService } from './auth.service';
import { CartService } from './cart.service';
import { GuestCartTransfer } from './guest-cart-transfer';

/**
 * Mantiene el carrito en memoria (y el contador del header) alineado con la sesión:
 *
 *  - Sin sesión: muestra el carrito de invitado guardado en el navegador.
 *  - Al haber una sesión de cliente, transfiere el carrito de invitado (si lo hay) a la cuenta y lee el de la cuenta.
 *  - Al cerrarse la sesión (voluntariamente, por vencimiento o desde otra pestaña) limpia por completo lo de la
 *    cuenta, para no mostrar jamás información de la cuenta anterior. El carrito de invitado no se mezcla.
 *  - Al volver a la pestaña lo relee, así el contador refleja los cambios hechos en otra pestaña.
 *
 * Se crea una sola vez al iniciar la aplicación (la inyecta `App`).
 */
@Injectable({ providedIn: 'root' })
export class CartSessionSync {

    private readonly auth = inject(AuthService);
    private readonly cart = inject(CartService);
    private readonly transfer = inject(GuestCartTransfer);

    constructor() {
        this.auth.loggedIn$.pipe(distinctUntilChanged()).subscribe(() => this.align());

        if (typeof window !== 'undefined') {
            window.addEventListener('focus', () => this.align());
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') {
                    this.align();
                }
            });
        }
    }

    private align(): void {
        const mode = this.cart.syncMode();

        if (mode === 'account') {
            // Pasa el carrito de invitado a la cuenta (si hay) y, si no, relee el de la cuenta.
            void this.transfer.onCustomerSession();
            return;
        }

        // Invitado o personal: lo que hubiera de una cuenta se descarta.
        this.cart.clearLocalState();

        if (mode === 'guest') {
            this.cart.refresh();
        }
    }
}
