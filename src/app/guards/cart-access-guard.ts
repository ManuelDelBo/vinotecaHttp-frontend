import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/**
 * El carrito se puede ver sin iniciar sesión (carrito de invitado) y con sesión de cliente. El personal de
 * gestión no tiene carrito: se lo lleva al inicio. Finalizar la compra (`/checkout`) sigue exigiendo sesión.
 */
export const cartAccessGuard: CanActivateFn = () => {
    const authService = inject(AuthService);

    if (!authService.isLoggedIn() || authService.hasRole('ROLE_CUSTOMER')) {
        return true;
    }

    return inject(Router).createUrlTree(['/']);
};
