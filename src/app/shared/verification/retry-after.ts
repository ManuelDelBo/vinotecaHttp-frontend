import { HttpErrorResponse } from '@angular/common/http';

/** Segundos de espera que indica el backend en un 429 (cabecera Retry-After), o null. */
export function retryAfterSeconds(error: unknown): number | null {
    if (!(error instanceof HttpErrorResponse) || error.status !== 429) {
        return null;
    }

    const seconds = Number(error.headers?.get('Retry-After'));

    return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}

/** Código con el que el backend rechaza el login de una cuenta sin correo verificado (403). */
export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

/** Código con el que el backend avisa que el enlace es de una cuenta que ya confirmó su correo (409). */
export const EMAIL_ALREADY_VERIFIED = 'EMAIL_ALREADY_VERIFIED';

export function isEmailAlreadyVerified(error: unknown): boolean {
    return error instanceof HttpErrorResponse
        && error.status === 409
        && error.error?.code === EMAIL_ALREADY_VERIFIED;
}

export function isEmailNotVerified(error: unknown): boolean {
    return error instanceof HttpErrorResponse
        && error.status === 403
        && error.error?.code === EMAIL_NOT_VERIFIED;
}
