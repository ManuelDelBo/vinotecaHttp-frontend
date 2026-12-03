import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../services/auth.service';
import { loginRedirect } from '../shared/navigation/return-url';

/** Clave de `route.data` con los permisos que habilitan la pantalla (alcanza con tener UNO de ellos). */
export const PERMISSIONS_DATA_KEY = 'permissions';

/**
 * Habilita una ruta según los permisos del token (no según el rol): `data: { permissions: ['CAMPAIGN_LIST'] }`. Alcanza
 * con tener alguno de los permisos indicados.
 *
 *   - Sin sesión: va al inicio de sesión recordando la página pedida.
 *   - Con sesión pero sin el permiso: vuelve a la gestión interna.
 *   - Una ruta sin permisos declarados se rechaza (es un error de configuración: ante la duda, no se abre).
 *
 * Es una comodidad de la pantalla: el backend vuelve a exigir cada permiso en cada pedido. Los permisos del token se
 * fijan al iniciar sesión: tras un cambio de permisos hay que volver a ingresar.
 */
export const permissionGuard: CanActivateFn = (route: ActivatedRouteSnapshot, state) => {
    const authService = inject(AuthService);
    const router = inject(Router);

    if (!authService.isLoggedIn()) {
        return loginRedirect(router, state.url);
    }

    const required = route.data?.[PERMISSIONS_DATA_KEY] as string[] | undefined;

    if (Array.isArray(required) && required.length > 0 && authService.hasAnyPermission(required)) {
        return true;
    }

    return router.createUrlTree(['/management']);
};
