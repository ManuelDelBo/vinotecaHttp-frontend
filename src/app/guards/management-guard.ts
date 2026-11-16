
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { loginRedirect } from '../shared/navigation/return-url';

export const managementGuard: CanActivateFn = (_route, state) => {
    const authService = inject(AuthService);
    const router = inject(Router);

    const isAdmin = authService.hasRole('ROLE_ADMIN');
    const isEmployee = authService.hasRole('ROLE_EMPLOYEE');

    if (isAdmin || isEmployee) {
        return true;
    }

    // Sin sesión: al login, recordando la página pedida. Con sesión pero sin
    // rol de gestión: a la página principal.
    if (!authService.isLoggedIn()) {
        return loginRedirect(router, state.url);
    }

    return router.createUrlTree(['/']);
};

