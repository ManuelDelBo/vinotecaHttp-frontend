import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { loginRedirect } from '../shared/navigation/return-url';

export const authGuard: CanActivateFn = (_route, state) => {
    const authService = inject(AuthService);
    const router = inject(Router);

    return authService.isLoggedIn()
        ? true
        : loginRedirect(router, state.url);
};
