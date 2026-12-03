import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router, UrlSegment, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { loginRedirect } from '../shared/navigation/return-url';

/**
 * Regla de acceso a la gestión interna (la misma de siempre): ADMIN o EMPLOYEE pasan; sin sesión se va al login
 * recordando la página pedida; con sesión pero sin rol de gestión se vuelve a la página principal.
 */
function managementAccess(authService: AuthService, router: Router, attemptedUrl: string): true | UrlTree {
    const isAdmin = authService.hasRole('ROLE_ADMIN');
    const isEmployee = authService.hasRole('ROLE_EMPLOYEE');

    if (isAdmin || isEmployee) {
        return true;
    }

    // Sin sesión: al login, recordando la página pedida. Con sesión pero sin
    // rol de gestión: a la página principal.
    if (!authService.isLoggedIn()) {
        return loginRedirect(router, attemptedUrl);
    }

    return router.createUrlTree(['/']);
}

export const managementGuard: CanActivateFn = (_route, state) =>
    managementAccess(inject(AuthService), inject(Router), state.url);

/**
 * Misma regla, pero ANTES de descargar las rutas de la gestión (`loadChildren`): quien no es de gestión no baja
 * ninguna pantalla administrativa. Con `canMatch` el redirect se hace igual que con `canActivate`, y la URL que se
 * recuerda para volver después del login es la completa (con su consulta), no solo el tramo que se está evaluando.
 */
export const managementMatchGuard: CanMatchFn = (_route, segments: UrlSegment[]) => {
    const router = inject(Router);
    const navigating = router.currentNavigation()?.extractedUrl;
    const attemptedUrl = navigating ? router.serializeUrl(navigating) : '/' + segments.map(segment => segment.path).join('/');

    return managementAccess(inject(AuthService), router, attemptedUrl);
};
