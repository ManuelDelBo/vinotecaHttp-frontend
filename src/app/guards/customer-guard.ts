import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { loginRedirect } from '../shared/navigation/return-url';

export const customerGuard: CanActivateFn = (_route, state) => {
    const authService = inject(AuthService);
    const router = inject(Router);

    if (authService.hasRole('ROLE_CUSTOMER')) {
        return true;
    }

    if (!authService.isLoggedIn()) {
        // Recuerda la página pedida para volver a ella después de ingresar.
        return loginRedirect(router, state.url);
    }

    return router.createUrlTree(['/']);
};
