import { Campaign, ScheduleStatus } from '../../models/campaign';
import { Promotion, PromotionScopeType, PromotionType } from '../../models/promotion';

/** Nombres que ve quien administra, en el orden en que se ofrecen en el formulario. */
export const PROMOTION_TYPES: readonly PromotionType[] = ['PERCENT_OFF', 'AMOUNT_OFF', 'FIXED_PRICE', 'BUY_X_PAY_Y'];

export const PROMOTION_TYPE_LABELS: Record<PromotionType, string> = {
    PERCENT_OFF: 'Porcentaje de descuento',
    AMOUNT_OFF: 'Descuento fijo por unidad',
    FIXED_PRICE: 'Precio fijo',
    BUY_X_PAY_Y: 'Llevá X y pagá Y (2x1, 3x2)'
};

export const PROMOTION_TYPE_HINTS: Record<PromotionType, string> = {
    PERCENT_OFF: 'Descuenta un porcentaje del precio de lista.',
    AMOUNT_OFF: 'Descuenta un importe fijo por cada unidad (no es el precio final).',
    FIXED_PRICE: 'Cada variante tiene su precio promocional. Solo admite variantes específicas.',
    BUY_X_PAY_Y: 'Se cuentan las unidades de la misma variante: 2x1, 3x2...'
};

export const SCHEDULE_STATUS_LABELS: Record<ScheduleStatus, string> = {
    INACTIVE: 'Inactiva',
    SCHEDULED: 'Programada',
    ACTIVE: 'Vigente',
    EXPIRED: 'Vencida'
};

/** `FIXED_PRICE` fija el precio por variante, así que solo admite variantes específicas (el backend responde 400 si no). */
export const supportsDynamicScopes = (type: PromotionType | null | undefined): boolean => type !== 'FIXED_PRICE';

/** `FIXED_PRICE` necesita un precio promocional en cada variante. */
export const needsVariantPrice = (type: PromotionType | null | undefined): boolean => type === 'FIXED_PRICE';

// ---------------------------------------------------------------------------------------------------------------------
// Estado efectivo
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Lo que de verdad pasa con una promoción en la tienda, que no es lo mismo que «estar activa»:
 *
 *   - APPLYING: vigente ahora y nada la frena; los precios la usan.
 *   - NOT_APPLYING: está activa y vigente, pero NO se aplica (su campaña no está publicada o vigente, o ninguna de sus
 *     variantes está activa). Es el caso que más confunde: el interruptor dice «activa» y no hay descuento.
 *   - SCHEDULED / EXPIRED / INACTIVE: todavía no empezó, ya terminó o está desactivada.
 *   - UNKNOWN: es una promoción de campaña y todavía no se conoce el estado de esa campaña.
 */
export type EffectiveCode = 'APPLYING' | 'NOT_APPLYING' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE' | 'UNKNOWN';

export interface EffectiveState {
    code: EffectiveCode;
    label: string;
    /** true / false, o null si no se puede saber (campaña no cargada). */
    applies: boolean | null;
    /** Por qué una promoción activa no se aplica, para mostrar debajo de la insignia. */
    reason: string | null;
}

export const EFFECTIVE_LABELS: Record<EffectiveCode, string> = {
    APPLYING: 'Aplicándose',
    NOT_APPLYING: 'Activa, no se aplica',
    SCHEDULED: 'Programada',
    EXPIRED: 'Vencida',
    INACTIVE: 'Inactiva',
    UNKNOWN: 'Activa (campaña sin verificar)'
};

/** Lo mínimo que hace falta saber de la campaña de una promoción. */
export type CampaignStatusInfo = Pick<Campaign, 'name' | 'status'>;

const state = (code: EffectiveCode, applies: boolean | null, reason: string | null = null): EffectiveState =>
    ({ code, label: EFFECTIVE_LABELS[code], applies, reason });

/**
 * Estado efectivo de una promoción a partir de su estado y del de su campaña, resuelto en el frontend con lo que ya
 * devuelve el backend (no consulta nada más). `campaign` es la campaña de la promoción: si la promoción es de una campaña
 * y no se la pasa, el resultado es UNKNOWN.
 *
 * Una promoción solo se aplica si ella está vigente, su campaña (si tiene) está publicada y vigente, y alcanza al menos
 * una variante activa. Para las variantes puntuales se sabe en el acto; los alcances dinámicos (producto, categoría,
 * marca) se resuelven al calcular el precio y no se pueden contar sin un endpoint nuevo, así que no frenan el estado.
 */
export function promotionEffectiveState(
    promotion: Pick<Promotion, 'status' | 'campaignId' | 'scopes' | 'variants'>,
    campaign?: CampaignStatusInfo | null
): EffectiveState {
    switch (promotion.status) {
        case 'INACTIVE': return state('INACTIVE', false);
        case 'EXPIRED': return state('EXPIRED', false);
        case 'SCHEDULED': return state('SCHEDULED', false);
    }

    if (promotion.campaignId) {
        if (!campaign) {
            return state('UNKNOWN', null);
        }

        const blocked = campaignBlocksReason(campaign);

        if (blocked) {
            return state('NOT_APPLYING', false, blocked);
        }
    }

    const onlyPointVariants = promotion.scopes.length === 0 && promotion.variants.length > 0;

    if (onlyPointVariants && promotion.variants.every(variant => !variant.participating)) {
        return state('NOT_APPLYING', false, 'Ninguna de sus variantes está activa hoy (o su producto está inactivo).');
    }

    if (promotion.scopes.length === 0 && promotion.variants.length === 0) {
        return state('NOT_APPLYING', false, 'No tiene variantes, productos, categorías ni marcas asociados.');
    }

    return state('APPLYING', true);
}

function campaignBlocksReason(campaign: CampaignStatusInfo): string | null {
    switch (campaign.status) {
        case 'ACTIVE': return null;
        case 'INACTIVE': return `La campaña «${campaign.name}» no está publicada.`;
        case 'SCHEDULED': return `La campaña «${campaign.name}» todavía no empezó.`;
        case 'EXPIRED': return `La campaña «${campaign.name}» ya terminó.`;
    }
}

/** Resumen de los alcances para tarjetas: «2 variantes · 1 producto · 1 categoría». Vacío si no tiene. */
export function scopeSummary(promotion: Pick<Promotion, 'scopes' | 'variants'>): string {
    const count = (type: PromotionScopeType): number => promotion.scopes.filter(scope => scope.type === type).length;
    const parts: string[] = [];

    const add = (amount: number, singular: string, plural: string): void => {
        if (amount > 0) {
            parts.push(`${amount} ${amount === 1 ? singular : plural}`);
        }
    };

    add(promotion.variants.length, 'variante', 'variantes');
    add(count('PRODUCT'), 'producto', 'productos');
    add(count('CATEGORY'), 'categoría', 'categorías');
    add(count('BRAND'), 'marca', 'marcas');

    return parts.join(' · ');
}

/** Importe en pesos con el formato argentino: «$ 1.500,00». */
export function formatMoney(amount: number | string | null | undefined): string {
    const value = Number(amount);

    return `$ ${(Number.isFinite(value) ? value : 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * La condición de la promoción explicada con todas las letras («20 % de descuento sobre el precio de lista», «Llevando 3
 * unidades se pagan 2»), a partir de lo que ya devuelve el backend. `detail` es el texto corto para tarjetas.
 */
export function promotionConditions(promotion: Pick<Promotion, 'type' | 'discountValue' | 'buyQty' | 'payQty'>): string {
    switch (promotion.type) {
        case 'PERCENT_OFF':
            return `${promotion.discountValue ?? '?'} % de descuento sobre el precio de lista de cada unidad.`;
        case 'AMOUNT_OFF':
            return `${promotion.discountValue === null ? '?' : formatMoney(promotion.discountValue)} de descuento por cada unidad.`;
        case 'FIXED_PRICE':
            return 'Cada variante se vende a su precio promocional.';
        case 'BUY_X_PAY_Y':
            return `Llevando ${promotion.buyQty ?? '?'} unidades de la misma variante se pagan ${promotion.payQty ?? '?'}.`;
    }
}
