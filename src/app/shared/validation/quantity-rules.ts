/**
 * Regla de cantidad de un ítem del carrito.
 *
 * Es el espejo de CartItemRequestDTO y CartItemQuantityUpdateDTO en el
 * backend: entero, mínimo 1. Un valor inválido se informa; nunca se
 * convierte en otra cantidad.
 */

export const MIN_ITEM_QUANTITY = 1;

/**
 * Valida la cantidad ingresada. Devuelve el mensaje de error o una cadena
 * vacía si es válida.
 *
 * @param value lo que ingresó el usuario (número, texto o vacío)
 * @param availableStock tope de unidades disponibles, si se conoce
 */
export function validateItemQuantity(
    value: unknown,
    availableStock?: number | null
): string {
    if (value === null || value === undefined || value === '') {
        return 'Ingresá una cantidad.';
    }

    const quantity = typeof value === 'number' ? value : Number(String(value).trim());

    if (!Number.isFinite(quantity)) {
        return 'La cantidad debe ser un número.';
    }

    if (!Number.isInteger(quantity)) {
        return 'La cantidad debe ser un número entero.';
    }

    if (quantity < MIN_ITEM_QUANTITY) {
        return `La cantidad mínima es ${MIN_ITEM_QUANTITY}.`;
    }

    if (availableStock != null && quantity > availableStock) {
        return availableStock > 0
            ? `Solo hay ${availableStock} unidad(es) disponibles.`
            : 'No hay unidades disponibles.';
    }

    return '';
}
