import { Pipe, PipeTransform } from '@angular/core';

/**
 * Criterio único para mostrar importes en pesos en toda la aplicación (el del catálogo): «$10.000», y con centavos solo si el
 * importe los tiene («$7.000,50»). Solo da formato: no redondea ni calcula nada (los precios y totales los calcula el backend).
 */
export function formatMoney(amount: number | string | null | undefined): string {
    const number = amount === null || amount === undefined || amount === '' ? NaN : Number(amount);
    const value = Number.isFinite(number) ? number : 0;
    const whole = Number.isInteger(value);

    const digits = Math.abs(value).toLocaleString('es-AR', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
    // El signo va antes del símbolo («-$2.200»), salvo que al redondear quede en cero.
    const sign = value < 0 && /[1-9]/.test(digits) ? '-' : '';

    return `${sign}$${digits}`;
}

/** `{{ importe | money }}`: el mismo formato que `formatMoney`. */
@Pipe({ name: 'money', standalone: true })
export class MoneyPipe implements PipeTransform {
    transform(amount: number | string | null | undefined): string {
        return formatMoney(amount);
    }
}
