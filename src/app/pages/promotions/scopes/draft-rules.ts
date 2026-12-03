import { PromotionScopeType, PromotionType } from '../../../models/promotion';
import { fixedPriceProblem, amountOffProblem, fixedPriceScopesProblem } from '../../../shared/promotion/promotion-rules';

/** Una variante elegida al crear la promoción (todavía no existe en el backend). */
export interface DraftVariant {
    variantId: string;
    productName: string;
    attribute: string;
    /** Precio de lista. */
    price: number;
    /** Precio promocional escrito (solo en precio fijo). */
    fixedPrice: string;
}

/** Un producto, categoría o marca completos elegidos al crear la promoción. */
export interface DraftScope {
    type: PromotionScopeType;
    targetId: string;
    name: string;
}

/** El problema de una variante elegida para este tipo de promoción, o null: precio fijo válido, o descuento menor que el precio. */
export function draftVariantProblem(type: PromotionType | null, discountValue: number | null, variant: DraftVariant): string | null {
    if (type === 'FIXED_PRICE') {
        return fixedPriceProblem(variant.fixedPrice, variant.price);
    }

    return type === 'AMOUNT_OFF' ? amountOffProblem(discountValue, variant.price) : null;
}

/** Los productos, categorías y marcas completos no se pueden combinar con precio fijo. */
export function draftScopesProblem(type: PromotionType | null, scopes: readonly DraftScope[]): string | null {
    return type === 'FIXED_PRICE' ? fixedPriceScopesProblem(scopes.length) : null;
}

/** Todo lo que impide crear la promoción con los alcances elegidos (vacío si está bien). */
export function draftProblems(type: PromotionType | null, discountValue: number | null,
                              variants: readonly DraftVariant[], scopes: readonly DraftScope[]): string[] {
    const problems: string[] = [];
    const scopeProblem = draftScopesProblem(type, scopes);

    if (scopeProblem) {
        problems.push(scopeProblem);
    }

    if (variants.some(variant => draftVariantProblem(type, discountValue, variant))) {
        problems.push(type === 'FIXED_PRICE'
            ? 'Cada variante necesita un precio promocional válido, menor que su precio de lista.'
            : 'Hay variantes con un descuento por unidad que no es menor que su precio de lista.');
    }

    return problems;
}
