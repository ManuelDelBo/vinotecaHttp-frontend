/**
 * Aviso entre pestañas de que un correo acaba de confirmarse.
 *
 * Cuando alguien confirma su correo en `/verify-email` (otra pestaña del mismo navegador), esa
 * pestaña deja una marca en localStorage. La pantalla de login que sigue abierta con el aviso de
 * «cuenta pendiente» la lee al recibir el evento `storage` o al volver a primer plano, y avisa que
 * ya se puede ingresar. No hace pedidos al backend, no consulta periódicamente y no inicia sesión:
 * la marca solo contiene la dirección y la hora, nunca el token de sesión.
 *
 * Limitación: solo cubre pestañas del mismo navegador. Si el correo se confirma desde otro
 * dispositivo, el aviso se actualiza cuando la persona vuelve a intentar ingresar.
 */
export const EMAIL_VERIFIED_KEY = 'vinoteca.emailVerified';

export interface EmailVerifiedMark {
    email: string;
    at: number;
}

/** Deja la marca (la llama la página de confirmación cuando termina bien). */
export function announceEmailVerified(email: string | undefined): void {
    if (!email) {
        return;
    }

    try {
        const mark: EmailVerifiedMark = { email: email.trim().toLowerCase(), at: Date.now() };
        localStorage.setItem(EMAIL_VERIFIED_KEY, JSON.stringify(mark));
    } catch {
        // Sin almacenamiento disponible (modo privado, bloqueado): el aviso entre pestañas no aplica.
    }
}

export function readEmailVerified(): EmailVerifiedMark | null {
    try {
        const raw = localStorage.getItem(EMAIL_VERIFIED_KEY);
        const mark = raw ? JSON.parse(raw) : null;

        return mark && typeof mark.email === 'string' && typeof mark.at === 'number' ? mark : null;
    } catch {
        return null;
    }
}

/** true si esa cuenta confirmó su correo después de `since` (milisegundos). */
export function wasVerifiedSince(email: string, since: number): boolean {
    const mark = readEmailVerified();

    return !!mark && mark.at >= since && mark.email === email.trim().toLowerCase();
}
