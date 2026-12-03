import { PromotionType } from '../../models/promotion';

/**
 * Reglas de validación de una promoción, iguales a las del backend (`PromotionService`) para avisar antes de enviar. El
 * backend sigue siendo quien decide: si discrepa, lo que responde se muestra tal cual.
 *
 * La vigencia (fin posterior al inicio, fin futuro, dentro de la campaña) NO está acá: ya la resuelve `periodProblem`
 * en `shared/datetime/local-datetime.ts`.
 */
export const PROMOTION_NAME_MAX = 255;
/** Mayor importe admitido (descuento por unidad o precio promocional). */
export const PROMOTION_MAX_AMOUNT = 999_999_999.99;
/** Mayor cantidad de unidades de una promoción «X por Y». */
export const PROMOTION_MAX_BUY_QTY = 100;
export const PROMOTION_MAX_PERCENT = 100;

/** Nombres de los campos del backend para los mensajes de validación (`apiErrorMessage`). */
export const PROMOTION_FIELD_LABELS: Record<string, string> = {
    name: 'nombre',
    type: 'tipo',
    discountValue: 'valor del descuento',
    buyQty: 'unidades que se llevan',
    payQty: 'unidades que se pagan',
    startAt: 'inicio',
    endAt: 'fin',
    campaignId: 'campaña',
    fixedPrice: 'precio promocional',
    variantId: 'variante'
};

// ---------------------------------------------------------------------------------------------------------------------
// Qué campos usa cada tipo
// ---------------------------------------------------------------------------------------------------------------------

export interface PromotionTypeFields {
    /** Porcentaje (PERCENT_OFF) o importe por unidad (AMOUNT_OFF). */
    discountValue: boolean;
    /** «Llevá X, pagá Y». */
    quantities: boolean;
    /** Precio promocional en cada variante. */
    variantPrice: boolean;
    /** Se pueden asociar productos, categorías y marcas completos (además de variantes). */
    dynamicScopes: boolean;
}

/**
 * Qué campos y qué alcances corresponden a cada tipo: el formulario muestra solo esos (el backend responde 400 si
 * sobra alguno). Sin tipo elegido no se muestra nada.
 */
export function promotionTypeFields(type: PromotionType | null | undefined): PromotionTypeFields {
    return {
        discountValue: type === 'PERCENT_OFF' || type === 'AMOUNT_OFF',
        quantities: type === 'BUY_X_PAY_Y',
        variantPrice: type === 'FIXED_PRICE',
        dynamicScopes: !!type && type !== 'FIXED_PRICE'
    };
}

// ---------------------------------------------------------------------------------------------------------------------
// Números
// ---------------------------------------------------------------------------------------------------------------------

type Numeric = number | string | null | undefined;

/** El número que representa lo escrito (admite coma decimal), o null si está vacío o no es un número. */
export function parseAmount(value: Numeric): number | null {
    if (value === null || value === undefined) {
        return null;
    }

    const text = typeof value === 'number' ? String(value) : value.trim().replace(',', '.');

    if (text === '') {
        return null;
    }

    const number = Number(text);

    return Number.isFinite(number) ? number : null;
}

/**
 * Cantidad de decimales significativos (sin ceros finales). Usa la representación más corta del número (la que se
 * escribió, p. ej. 999999999.99), así no lo confunde el error de redondeo de los números de punto flotante.
 */
export function decimalPlaces(value: number): number {
    const text = String(value);
    const plain = /e/i.test(text) ? value.toFixed(12) : text;
    const decimals = plain.split('.')[1] ?? '';

    return decimals.replace(/0+$/, '').length;
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Importe válido: mayor que 0, con hasta 2 decimales y no mayor que el máximo. `subject` lleva su artículo («el
 * porcentaje», «el precio promocional») y arma los mensajes.
 */
export function moneyProblem(value: Numeric, subject: string): string | null {
    const amount = parseAmount(value);

    if (amount === null) {
        return typeof value === 'string' && value.trim() !== ''
            ? `${capitalize(subject)} tiene que ser un número.`
            : `Indicá ${subject}.`;
    }
    if (amount <= 0) {
        return `${capitalize(subject)} debe ser mayor que 0.`;
    }
    if (decimalPlaces(amount) > 2) {
        return `${capitalize(subject)} admite hasta 2 decimales.`;
    }
    if (amount > PROMOTION_MAX_AMOUNT) {
        return `${capitalize(subject)} es demasiado grande.`;
    }

    return null;
}

/** Valor del descuento de PERCENT_OFF (no mayor que 100) o AMOUNT_OFF. Los demás tipos no lo usan: sin problema. */
export function discountValueProblem(type: PromotionType | null | undefined, value: Numeric): string | null {
    if (type === 'PERCENT_OFF') {
        const problem = moneyProblem(value, 'el porcentaje');

        if (problem) {
            return problem;
        }

        return (parseAmount(value) as number) > PROMOTION_MAX_PERCENT ? `El porcentaje no puede superar ${PROMOTION_MAX_PERCENT}.` : null;
    }

    return type === 'AMOUNT_OFF' ? moneyProblem(value, 'el importe a descontar por unidad') : null;
}

const isWhole = (value: number): boolean => Number.isInteger(value);

export interface QuantityProblems {
    buyQty: string | null;
    payQty: string | null;
}

/** «Llevá X, pagá Y»: se llevan de 2 a 100 unidades y se paga al menos 1 y menos de las que se llevan. */
export function quantitiesProblems(buyQty: Numeric, payQty: Numeric): QuantityProblems {
    const buy = parseAmount(buyQty);
    const pay = parseAmount(payQty);
    const result: QuantityProblems = { buyQty: null, payQty: null };

    if (buy === null) {
        result.buyQty = 'Indicá cuántas unidades se llevan.';
    } else if (!isWhole(buy)) {
        result.buyQty = 'Tiene que ser un número entero.';
    } else if (buy < 2 || buy > PROMOTION_MAX_BUY_QTY) {
        result.buyQty = `Las unidades que se llevan van de 2 a ${PROMOTION_MAX_BUY_QTY}.`;
    }

    if (pay === null) {
        result.payQty = 'Indicá cuántas unidades se pagan.';
    } else if (!isWhole(pay)) {
        result.payQty = 'Tiene que ser un número entero.';
    } else if (pay < 1) {
        result.payQty = 'Se paga al menos 1 unidad.';
    } else if (buy !== null && isWhole(buy) && pay >= buy) {
        result.payQty = 'Se pagan menos unidades de las que se llevan (2x1, 3x2).';
    }

    return result;
}

export interface TypeFieldValues {
    discountValue?: Numeric;
    buyQty?: Numeric;
    payQty?: Numeric;
}

export interface TypeFieldProblems {
    discountValue?: string;
    buyQty?: string;
    payQty?: string;
}

/** Problemas de los campos propios del tipo elegido; los campos de otros tipos se ignoran. Vacío si todo está bien. */
export function typeFieldsProblems(type: PromotionType | null | undefined, values: TypeFieldValues): TypeFieldProblems {
    const problems: TypeFieldProblems = {};
    const fields = promotionTypeFields(type);

    if (fields.discountValue) {
        const problem = discountValueProblem(type, values.discountValue);

        if (problem) {
            problems.discountValue = problem;
        }
    }

    if (fields.quantities) {
        const quantities = quantitiesProblems(values.buyQty, values.payQty);

        if (quantities.buyQty) {
            problems.buyQty = quantities.buyQty;
        }
        if (quantities.payQty) {
            problems.payQty = quantities.payQty;
        }
    }

    return problems;
}

/** El precio promocional de una variante: importe válido y menor que su precio de lista. */
export function fixedPriceProblem(fixedPrice: Numeric, listPrice: number | null | undefined): string | null {
    const problem = moneyProblem(fixedPrice, 'el precio promocional');

    if (problem) {
        return problem;
    }

    return listPrice !== null && listPrice !== undefined && (parseAmount(fixedPrice) as number) >= listPrice
        ? `Tiene que ser menor que el precio de lista (${listPrice}).`
        : null;
}

/** El descuento por unidad de AMOUNT_OFF tiene que ser menor que el precio de cada variante. */
export function amountOffProblem(discount: Numeric, listPrice: number | null | undefined): string | null {
    const amount = parseAmount(discount);

    return amount !== null && listPrice !== null && listPrice !== undefined && amount >= listPrice
        ? `El descuento por unidad tiene que ser menor que el precio de lista (${listPrice}).`
        : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Cambio de tipo
// ---------------------------------------------------------------------------------------------------------------------

/** Lo que la promoción ya tiene y puede verse afectado por un cambio de tipo. */
export interface PromotionContents {
    /** Variantes puntuales. */
    variants: number;
    /** De ellas, las que ya tienen precio promocional. */
    variantsWithFixedPrice: number;
    /** Productos, categorías y marcas completos. */
    dynamicScopes: number;
}

export interface TypeChangeImpact {
    /** Consecuencias que se deben avisar y confirmar antes de guardar. */
    warnings: string[];
    /** Si no es nulo, el cambio no se puede guardar y esto explica por qué. */
    blocked: string | null;
}

/** El motivo por el que una promoción de precio fijo no puede tener productos, categorías ni marcas completos, o null. */
export function fixedPriceScopesProblem(dynamicScopes: number): string | null {
    return dynamicScopes > 0
        ? `Una promoción de precio fijo solo admite variantes específicas. Quitá ${plural(dynamicScopes, 'producto, categoría o marca completo', 'productos, categorías o marcas completos')} antes de elegir este tipo.`
        : null;
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/**
 * Qué provoca cambiar el tipo de una promoción que ya tiene variantes o alcances (el backend borra precios fijos,
 * rechaza alcances dinámicos en precio fijo y deja sin precio a las variantes al pasar a precio fijo).
 */
export function typeChangeImpact(from: PromotionType | null | undefined, to: PromotionType | null | undefined,
                                 contents: PromotionContents): TypeChangeImpact {
    const impact: TypeChangeImpact = { warnings: [], blocked: null };

    if (!from || !to || from === to) {
        return impact;
    }

    if (from === 'FIXED_PRICE' && contents.variantsWithFixedPrice > 0) {
        impact.warnings.push(
            `Al dejar de ser de precio fijo se borran los precios promocionales de ${plural(contents.variantsWithFixedPrice, 'variante', 'variantes')}.`);
    }

    if (to === 'FIXED_PRICE') {
        impact.blocked = fixedPriceScopesProblem(contents.dynamicScopes);
        if (contents.variants > 0) {
            impact.warnings.push(
                `Después de cambiar el tipo tenés que indicar el precio promocional de ${plural(contents.variants, 'variante', 'variantes')}; hasta entonces no se puede activar.`);
        }
    }

    return impact;
}
