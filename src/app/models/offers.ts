import { PromotionType } from './promotion';

/**
 * Ofertas para el público (`/api/catalog/campaigns` y `/api/catalog/promotions`, sin sesión). El backend solo devuelve lo
 * que HOY está vigente, activo y con descuento real: nada se vuelve a filtrar por fecha en el frontend. Las fechas son
 * «fecha y hora local de Argentina» sin zona, con la forma `AAAA-MM-DDTHH:mm:ss`.
 */

/** Una variante en oferta, con la vista previa que calculó el motor de precios del backend. */
export interface PublicPromotionVariant {
    variantId: string;
    productId: string;
    productName: string;
    attribute: string;
    /** Precio de lista (minorista) de una unidad. */
    price: number;
    /** Unidades de la vista previa: las que dispara la promoción (en X por Y, las que se llevan; en los demás tipos, una). */
    previewQuantity: number;
    previewOriginalTotal: number;
    previewFinalTotal: number;
    previewDiscount: number;
}

export interface PublicPromotion {
    id: string;
    name: string;
    type: PromotionType;
    /** Texto corto de la ventaja que arma el backend: «20 %», «2x1», «Precio promocional»... */
    detail: string;
    startAt: string;
    endAt: string;
    /** Nulo si es una promoción independiente. */
    campaignSlug: string | null;
    variants: PublicPromotionVariant[];
}

export interface PublicCampaign {
    id: string;
    name: string;
    description: string | null;
    slug: string;
    /** URL absoluta de la portada, o null si no tiene. */
    coverImageUrl: string | null;
    startAt: string;
    endAt: string;
    /** Promociones VISIBLES hoy (con descuento real), no las asociadas. */
    promotionCount: number;
    /** Vacío en el listado; completo en el detalle. */
    promotions: PublicPromotion[];
}

/** Cómo va la carga compartida de ofertas. */
export type OffersStatus = 'idle' | 'loading' | 'ready' | 'error';
