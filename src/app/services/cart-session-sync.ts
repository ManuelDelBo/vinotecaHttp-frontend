import { Injectable, inject } from '@angular/core';
import { distinctUntilChanged } from 'rxjs';

import { AuthService } from './auth.service';
import { CartService } from './cart.service';

/**
 * Mantiene el carrito en memoria (y el contador del header) alineado con la sesión:
 *
 *  - Al haber una sesión de cliente, lee el carrito de la cuenta.
 *  - Al cerrarse la sesión (voluntariamente, por vencimiento o desde otra pestaña) lo limpia por completo,
 *    para no mostrar jamás información de la cuenta anterior.
 *  - Al volver a la pestaña lo relee, así el contador refleja los cambios hechos en otra pestaña.
 *
 * Se crea una sola vez al iniciar la aplicación (la inyecta `App`).
 */
@Injectable({ providedIn: 'root' })
export class CartSessionSync {

    private readonly auth = inject(AuthService);
    private readonly cart = inject(CartService);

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

    /** Con sesión de cliente: relee el carrito. Sin sesión (o sin ser cliente): limpia todo. */
    private align(): void {
        if (this.auth.isLoggedIn() && this.auth.hasRole('ROLE_CUSTOMER')) {
            this.cart.refresh();
        } else {
            this.cart.clearLocalState();
        }
    }
}
