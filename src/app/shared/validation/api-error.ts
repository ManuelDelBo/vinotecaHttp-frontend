/**
 * Convierte un error HTTP del backend en un mensaje para mostrar.
 *
 * El backend responde de tres formas (ver GlobalExceptionHandler):
 *  - texto plano (reglas de negocio, 404, 409): se muestra tal cual;
 *  - un objeto `{ campo: mensaje }` cuando falla la validación (400): se
 *    arma un mensaje en español con los campos a revisar;
 *  - un objeto `{ code, message, ... }` en los errores que la pantalla distingue por `code`: se usa `message`.
 * Los 401 (`{ error, status, path }`) no se leen acá: el interceptor cierra la sesión por el código.
 */
export function apiErrorMessage(
    error: any,
    fallback: string,
    fieldLabels: Record<string, string> = {}
): string {
    const body = error?.error;

    if (typeof body === 'string' && body.trim()) {
        return body;
    }

    const fields = invalidFields(error);

    if (fields.length > 0) {
        const labels = fields.map(field => fieldLabels[field] ?? field);

        return `Revisá los siguientes datos: ${labels.join(', ')}.`;
    }

    return body?.message || fallback;
}

/** Campos rechazados por la validación del backend, o una lista vacía. */
export function invalidFields(error: any): string[] {
    const body = error?.error;

    if (error?.status !== 400 || !body || typeof body !== 'object' || Array.isArray(body)) {
        return [];
    }

    // El cuerpo de error genérico de Spring no es un mapa de campos.
    if ('timestamp' in body || 'status' in body) {
        return [];
    }

    return Object.keys(body).filter(field => typeof body[field] === 'string');
}
