import { MAX_PRICE } from './variant-rules';

/** Mensaje de error de un costo unitario, o cadena vacía si es válido (mayor que cero, hasta 2 decimales). */
export function validateCost(value: number | string | null | undefined): string {
    const cost = value === null || value === undefined || value === '' ? NaN : Number(value);

    if (!Number.isFinite(cost) || cost <= 0) {
        return 'El costo unitario es obligatorio y debe ser mayor a cero.';
    }

    if (cost > MAX_PRICE || Math.abs(cost * 100 - Math.round(cost * 100)) > 1e-6) {
        return 'El costo admite hasta 8 dígitos enteros y 2 decimales.';
    }

    return '';
}
