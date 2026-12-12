import { PublicPromotion } from '../../models/offers';
import { discountPercent } from './offer-format';
import { offerBadge } from './offer-products';

/** La oferta que hoy alcanza a una variante, para mostrarla junto a ella. */
export interface VariantOffer {
    /** Beneficio corto: «20% OFF», «2x1», «$2.000 OFF», «Precio especial». */
    badge: string;
    /** Fin de la vigencia de la promoción (fecha local del backend). */
    endAt: string | null;
    /** Solo en las promociones por cantidad (2x1, 3x2): cuántas se llevan y cuántas se pagan, tal como las informa el backend. */
    bundle?: { buy: number; pay: number; detail: string };
}

function bundleOf(promotion: PublicPromotion): Pick<VariantOffer, 'bundle'> {
    const match = promotion.type === 'BUY_X_PAY_Y' ? /^(\d+)x(\d+)$/.exec(promotion.detail) : null;

    return match ? { bundle: { buy: Number(match[1]), pay: Number(match[2]), detail: promotion.detail } } : {};
}

/**
 * Para cada variante alcanzada por alguna promoción vigente, la de mayor ahorro (el carrito define el precio final). Una
 * variante sin promoción no aparece: no se le asigna ninguna. Todo sale de lo que informó el backend.
 */
export function offersByVariant(promotions: readonly PublicPromotion[]): Map<string, VariantOffer> {
    const best = new Map<string, { offer: VariantOffer; percent: number }>();

    for (const promotion of promotions) {
        for (const variant of promotion.variants) {
            const percent = discountPercent(variant.previewOriginalTotal, variant.previewDiscount) ?? 0;
            const current = best.get(variant.variantId);

            if (!current || percent > current.percent) {
                best.set(variant.variantId, {
                    percent,
                    offer: { badge: offerBadge(promotion, variant), endAt: promotion.endAt || null, ...bundleOf(promotion) }
                });
            }
        }
    }

    return new Map(Array.from(best.entries()).map(([id, entry]) => [id, entry.offer]));
}
