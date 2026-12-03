/**
 * Formato de los importes de una oferta. No calcula precios: el backend los entrega ya resueltos (vista previa del motor de
 * precios) y acá solo se expresan de otra forma.
 */

/**
 * Porcentaje de ahorro de una vista previa («20» para $ 10.000 → $ 8.000), redondeado al entero más cercano y nunca menor
 * que 1 si hay descuento. Nulo si no hay un descuento que mostrar.
 */
export function discountPercent(originalTotal: number, discount: number): number | null {
    if (!(originalTotal > 0) || !(discount > 0)) {
        return null;
    }

    return Math.min(100, Math.max(1, Math.round((discount / originalTotal) * 100)));
}
