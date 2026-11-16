import { Router, UrlTree } from '@angular/router';

/**
 * Página a la que el usuario quería ir antes de que se le pidiera iniciar
 * sesión. Viaja como parámetro `returnUrl` entre los guards, el login y el
 * registro.
 */
export const RETURN_URL_PARAM = 'returnUrl';

const DEFAULT_URL = '/';

/**
 * Devuelve la URL de retorno si es una ruta interna de la aplicación; si no,
 * la página principal. Evita redirigir a sitios externos mediante un enlace
 * armado a mano (`//otro-sitio`, `https://...`).
 */
export function safeReturnUrl(value: string | null | undefined): string {
    if (!value) {
        return DEFAULT_URL;
    }

    const isInternalPath = value.startsWith('/')
        && !value.startsWith('//')
        && !value.includes('\\')
        && !value.includes('://');

    if (!isInternalPath) {
        return DEFAULT_URL;
    }

    // Volver al login o al registro no tiene sentido una vez iniciada la sesión.
    const path = value.split(/[?#]/)[0];

    if (path === '/login' || path === '/register') {
        return DEFAULT_URL;
    }

    return value;
}

/** Parámetros para conservar la URL de retorno al pasar entre login y registro. */
export function returnUrlParams(value: string | null | undefined): Record<string, string> {
    const url = safeReturnUrl(value);

    return url === DEFAULT_URL ? {} : { [RETURN_URL_PARAM]: url };
}

/** Redirección al login que recuerda la página que se intentó abrir. */
export function loginRedirect(router: Router, attemptedUrl: string): UrlTree {
    return router.createUrlTree(['/login'], {
        queryParams: returnUrlParams(attemptedUrl)
    });
}
