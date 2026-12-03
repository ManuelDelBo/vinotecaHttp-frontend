import { ScheduleStatus } from './campaign';

/** PERCENT_OFF: porcentaje; AMOUNT_OFF: descuento fijo POR UNIDAD; FIXED_PRICE: precio promocional por variante; BUY_X_PAY_Y: 2x1, 3x2. */
export type PromotionType = 'PERCENT_OFF' | 'AMOUNT_OFF' | 'FIXED_PRICE' | 'BUY_X_PAY_Y';

/** Alcances dinámicos. Las variantes puntuales no son un alcance de este tipo: tienen su propia lista. */
export type PromotionScopeType = 'PRODUCT' | 'CATEGORY' | 'BRAND';

export interface PromotionScope {
    type: PromotionScopeType;
    targetId: string;
    targetName: string;
}

/** Variante puntual de una promoción. `participating` es falso si la variante o su producto están inactivos hoy. */
export interface PromotionVariant {
    variantId: string;
    productId: string;
    productName: string;
    attribute: string;
    price: number;
    /** Solo en FIXED_PRICE. */
    fixedPrice: number | null;
    participating: boolean;
}

/** Promoción para la administración. Las fechas son hora local de Argentina (ver Campaign). */
export interface Promotion {
    id: string;
    name: string;
    type: PromotionType;
    /** Porcentaje (PERCENT_OFF) o importe por unidad (AMOUNT_OFF); nulo en los demás tipos. */
    discountValue: number | null;
    buyQty: number | null;
    payQty: number | null;
    /** Texto corto de la ventaja que arma el backend: «20 %», «2x1», «Precio promocional»... */
    detail: string;
    startAt: string;
    endAt: string;
    active: boolean;
    status: ScheduleStatus;
    /** Nulos si es una promoción independiente. */
    campaignId: string | null;
    campaignName: string | null;
    campaignSlug: string | null;
    scopes: PromotionScope[];
    variants: PromotionVariant[];
    createdAt: string;
    updatedAt: string;
}

export interface PromotionVariantRequest {
    variantId: string;
    /** Obligatorio en FIXED_PRICE y debe omitirse en los demás tipos. */
    fixedPrice?: number | null;
}

export interface PromotionScopeRequest {
    type: PromotionScopeType;
    targetId: string;
}

/**
 * Alta o edición. En la edición el backend NO toca variantes ni alcances (tienen sus propios endpoints); `variants` y
 * `scopes` solo se envían al crear.
 */
export interface PromotionRequest {
    name: string;
    type: PromotionType;
    discountValue?: number | null;
    buyQty?: number | null;
    payQty?: number | null;
    startAt: string;
    endAt: string;
    campaignId?: string | null;
    variants?: PromotionVariantRequest[];
    scopes?: PromotionScopeRequest[];
}

export interface PromotionFilters {
    active?: boolean | null;
    campaignId?: string | null;
    /** true = solo independientes; false = solo con campaña; nulo = todas. */
    independent?: boolean | null;
}
