/**
 * Reglas de validación de productos y variantes.
 *
 * Son el espejo de las anotaciones de ProductRequestDTO y
 * ProductVariantRequestDTO en el backend: si cambia un límite, hay que
 * cambiarlo en los dos lados.
 */

export const PRODUCT_NAME_MAX_LENGTH = 255;
export const PRODUCT_DESCRIPTION_MAX_LENGTH = 255;
export const VARIANT_ATTRIBUTE_MAX_LENGTH = 255;

/** Tope de unidades por variante (stock y cantidad mínima mayorista). */
export const MAX_UNITS = 1_000_000;

/** Hasta 8 dígitos enteros y 2 decimales. */
export const MAX_PRICE = 99_999_999.99;

export interface VariantInput {
    attribute: string;
    price: number | string | null | undefined;
    stock: number | string | null | undefined;
    wholesalePrice?: number | string | null;
    wholesaleMinQty?: number | string | null;
}

/** Nombres legibles de los campos, para mostrar los errores 400 del backend. */
export const VARIANT_FIELD_LABELS: Record<string, string> = {
    attribute: 'atributo',
    price: 'precio de venta',
    stock: 'stock',
    wholesalePrice: 'precio mayorista',
    wholesaleMinQty: 'cantidad mínima mayorista',
    initialCost: 'costo unitario',
    productId: 'producto'
};

export const PRODUCT_FIELD_LABELS: Record<string, string> = {
    name: 'nombre',
    description: 'descripción',
    supplierId: 'proveedor',
    categoryId: 'categoría',
    brandId: 'marca'
};

/**
 * Valida los datos de una variante. Devuelve el mensaje del primer error
 * encontrado, o una cadena vacía si todo es válido.
 */
export function validateVariantInput(input: VariantInput): string {
    const attribute = (input.attribute ?? '').trim();

    if (!attribute) {
        return 'Ingresá el atributo o descripción de la variante.';
    }

    if (attribute.length > VARIANT_ATTRIBUTE_MAX_LENGTH) {
        return `El atributo no puede superar los ${VARIANT_ATTRIBUTE_MAX_LENGTH} caracteres.`;
    }

    const price = toNumber(input.price);

    if (price === null || !Number.isFinite(price) || price <= 0) {
        return 'El precio de venta debe ser mayor a cero.';
    }

    if (price > MAX_PRICE || !hasAtMostTwoDecimals(price)) {
        return 'El precio de venta admite hasta 8 dígitos enteros y 2 decimales.';
    }

    const stock = toNumber(input.stock);

    if (stock === null || !Number.isInteger(stock) || stock < 0) {
        return 'El stock debe ser un número entero mayor o igual a cero.';
    }

    if (stock > MAX_UNITS) {
        return `El stock no puede superar las ${MAX_UNITS.toLocaleString('es-AR')} unidades.`;
    }

    const wholesalePrice = toNumber(input.wholesalePrice);
    const wholesaleMinQty = toNumber(input.wholesaleMinQty);

    if ((wholesalePrice === null) !== (wholesaleMinQty === null)) {
        return 'Completá el precio mayorista y la cantidad mínima mayorista juntos.';
    }

    if (wholesalePrice !== null && wholesaleMinQty !== null) {
        if (!Number.isFinite(wholesalePrice) || wholesalePrice <= 0) {
            return 'El precio mayorista debe ser mayor a cero.';
        }

        if (wholesalePrice > MAX_PRICE || !hasAtMostTwoDecimals(wholesalePrice)) {
            return 'El precio mayorista admite hasta 8 dígitos enteros y 2 decimales.';
        }

        if (!Number.isInteger(wholesaleMinQty) || wholesaleMinQty < 1) {
            return 'La cantidad mínima mayorista debe ser un entero mayor o igual a 1.';
        }

        if (wholesaleMinQty > MAX_UNITS) {
            return `La cantidad mínima mayorista no puede superar las ${MAX_UNITS.toLocaleString('es-AR')} unidades.`;
        }

        if (wholesalePrice >= price) {
            return 'El precio mayorista debe ser menor que el precio de venta.';
        }
    }

    return '';
}

function toNumber(value: number | string | null | undefined): number | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }

    return Number(value);
}

function hasAtMostTwoDecimals(value: number): boolean {
    const cents = value * 100;

    return Math.abs(cents - Math.round(cents)) < 1e-6;
}
