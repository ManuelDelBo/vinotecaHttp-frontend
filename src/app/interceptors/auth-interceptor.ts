import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { AuthService } from '../services/auth.service';
import { CartService } from '../services/cart.service';
import { ModalService } from '../shared/modal/modal.service';
import { returnUrlParams } from '../shared/navigation/return-url';
import { API_URL } from '../config/api';


const TOKEN_KEY = 'token';

/** Parámetro con el que el login sabe que debe avisar que la sesión terminó. */
export const SESSION_EXPIRED_PARAM = 'sessionExpired';

/**
 * Para pedidos que ya muestran su propio mensaje ante un 403 y no quieren el
 * aviso general: `context: new HttpContext().set(SKIP_FORBIDDEN_NOTICE, true)`.
 */
export const SKIP_FORBIDDEN_NOTICE = new HttpContextToken<boolean>(() => false);

// Varios pedidos pueden fallar a la vez: el aviso se muestra una sola vez.
let forbiddenNoticeOpen = false;

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const isApiRequest = req.url.startsWith(API_URL);

  // Endpoints públicos de autenticación: nunca llevan el token guardado (uno vencido
  // o de otra cuenta no debe cerrar la sesión ni alterar el resultado).
  const isAuthRequest = ['/api/auth/login', '/api/auth/register', '/api/auth/verify-email', '/api/auth/resend-verification',
    '/api/auth/forgot-password', '/api/auth/reset-password', '/api/auth/password-recovery']
    .some(path => req.url.includes(path));

  const token = localStorage.getItem(TOKEN_KEY)

  if(!isApiRequest || !token || isAuthRequest){
    return next(req)
  }

  // Se resuelven acá porque inject() solo funciona mientras corre el interceptor.
  const authService = inject(AuthService);
  const cartService = inject(CartService);
  const modal = inject(ModalService);
  const router = inject(Router);

  const authenticatedRequest = req.clone({
    setHeaders: {
      Authorization: `Bearer ${token}`
    }
  })

  return next(authenticatedRequest).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        if (error.status === 401) {
          endSession(token, authService, cartService, router);
        } else if (error.status === 403 && !req.context.get(SKIP_FORBIDDEN_NOTICE)) {
          notifyForbidden(modal);
        }
      }

      // El error sigue su camino: cada pantalla decide qué mostrar.
      return throwError(() => error);
    })
  );
};

/**
 * El backend rechazó el token (venció, o la cuenta fue deshabilitada): se
 * cierra la sesión local y se pide ingresar de nuevo, recordando la página.
 */
function endSession(
  rejectedToken: string,
  authService: AuthService,
  cartService: CartService,
  router: Router
): void {
  // Si el token guardado ya no es el rechazado, otro pedido ya cerró la
  // sesión (o el usuario volvió a ingresar): no hay nada que hacer.
  if (localStorage.getItem(TOKEN_KEY) !== rejectedToken) {
    return;
  }

  authService.logout();
  cartService.clearLocalState();

  const currentUrl = router.url;

  if (currentUrl.startsWith('/login')) {
    return;
  }

  router.navigate(['/login'], {
    queryParams: {
      ...returnUrlParams(currentUrl),
      [SESSION_EXPIRED_PARAM]: '1'
    }
  });
}

/** La sesión es válida pero no alcanza para esa acción: se avisa sin cerrarla. */
function notifyForbidden(modal: ModalService): void {
  if (forbiddenNoticeOpen) {
    return;
  }

  forbiddenNoticeOpen = true;

  modal.warning(
    'Sin permisos',
    'No tenés permisos para realizar esta acción.'
  ).finally(() => {
    forbiddenNoticeOpen = false;
  });
}
