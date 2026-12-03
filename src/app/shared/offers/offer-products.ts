import { PublicPromotion, PublicPromotionVariant } from '../../models/offers';
import { Product } from '../../models/product';
import { formatMoney } from '../money/money';
import { discountPercent } from './offer-format';

/**
 * Las ofertas vistas como un catálogo: una tarjeta por PRODUCTO, con las variantes que hoy están en promoción. Todo sale de
 * lo que devuelve el backend (vista previa del motor de precios); acá solo se ordena, se agrupa y se le da formato.
 */

/**
 * Qué tipo de promoción alcanza a una variante, para filtrar. El backend manda 2x1 y 3x2 con el mismo tipo (`BUY_X_PAY_Y`) y
 * los distingue en `detail` («2x1», «3x2»): acá se distinguen por ese texto, sin confundirlos. Cualquier otra combinación («4x3»)
 * conserva su propio texto como tipo.
 */
export type OfferKind = 'percent' | 'amount' | 'fixed' | '2x1' | '3x2' | string;

/** Una variante en oferta dentro de la tarjeta de su producto. */
export interface OfferVariantView {
    variantId: string;
    /** Presentación: «750 ml», «1 L»... */
    attribute: string;
    /** Precio de lista de una unidad. */
    price: number;
    /** Unidades de la vista previa (más de una en promociones X por Y). */
    quantity: number;
    originalTotal: number;
    finalTotal: number;
    /** El backend informa un ahorro: solo entonces se muestra el precio anterior tachado. */
    hasSaving: boolean;
    percent: number | null;
    /** Beneficio de esta variante («20% OFF», «2x1»...). */
    badge: string;
    /** Tipo de la promoción que la alcanza (la de mayor ahorro, la misma del beneficio). */
    kind: OfferKind;
    /** Campaña de esa promoción, o null si es independiente. */
    campaignSlug: string | null;
}

/** Lo que el catálogo público sabe del producto y las ofertas no mandan: para filtrar por categoría, marca, proveedor y stock. */
export interface OfferCatalogInfo {
    categoryId: string;
    categoryName: string;
    brandId: string;
    brandName: string;
    supplierId: string;
    supplierName: string;
    available: boolean;
}

export interface OfferProduct {
    productId: string;
    name: string;
    variants: OfferVariantView[];
    /** Beneficio destacado de la tarjeta: el de la variante con mayor ahorro. */
    badge: string;
    imageUrl: string | null;
    /** Datos del catálogo público; ausente si el catálogo no se pudo cargar o no trae el producto. */
    catalog?: OfferCatalogInfo | null;
}

/**
 * Completa los productos con la imagen y los datos del catálogo público (categoría, marca, proveedor, stock). Un producto que el
 * catálogo no trae queda sin imagen ni datos: no se inventa nada.
 */
export function withCatalogData(products: readonly OfferProduct[], catalog: ReadonlyMap<string, Product>): OfferProduct[] {
    return products.map(product => {
        const item = catalog.get(product.productId);

        return {
            ...product,
            imageUrl: item?.principalImagePath ?? null,
            catalog: item
                ? {
                    categoryId: item.categoryId, categoryName: item.categoryName, brandId: item.brandId, brandName: item.brandName,
                    supplierId: item.supplierId, supplierName: item.supplierName, available: item.available
                }
                : null
        };
    });
}

/** Importe para las tarjetas: «$10.000», y con centavos solo si los tiene («$7.000,50»). Es el criterio único de shared/money. */
export function formatOfferPrice(amount: number): string {
    return formatMoney(amount);
}

/**
 * El beneficio corto de una promoción para el cliente, sin nombres internos ni explicaciones: «20% OFF», «2x1», «$2.000
 * OFF» o «Precio especial». Sale del texto y de los importes que mandó el backend; no se inventa ningún porcentaje.
 */
export function offerBadge(promotion: Pick<PublicPromotion, 'type' | 'detail'>, variant: PublicPromotionVariant): string {
    switch (promotion.type) {
        case 'PERCENT_OFF':
            return `${promotion.detail.replace(/\s+/g, '')} OFF`;
        case 'AMOUNT_OFF':
            // Con un descuento por unidad la vista previa es de una unidad: su ahorro es el importe de la promoción.
            return variant.previewQuantity === 1 && variant.previewDiscount > 0
                ? `${formatOfferPrice(variant.previewDiscount)} OFF`
                : 'Descuento';
        case 'BUY_X_PAY_Y':
            return promotion.detail;
        case 'FIXED_PRICE':
            return 'Precio especial';
    }
}

/** El tipo de una promoción para filtrar. */
export function offerKind(promotion: Pick<PublicPromotion, 'type' | 'detail'>): OfferKind {
    switch (promotion.type) {
        case 'PERCENT_OFF':
            return 'percent';
        case 'AMOUNT_OFF':
            return 'amount';
        case 'FIXED_PRICE':
            return 'fixed';
        case 'BUY_X_PAY_Y':
            return promotion.detail.replace(/\s+/g, '').toLowerCase();
    }
}

const percentOf = (view: OfferVariantView): number => view.percent ?? 0;

/**
 * Agrupa las variantes de las promociones por producto. Una variante alcanzada por más de una promoción aparece una sola
 * vez, con la de mayor ahorro (el carrito es quien define el precio final). El orden es el de aparición: productos y
 * variantes, tal como los entregó el backend. No se pierde ninguna variante en promoción.
 */
export function buildOfferProducts(promotions: readonly PublicPromotion[]): OfferProduct[] {
    const products = new Map<string, { name: string; variants: Map<string, OfferVariantView> }>();

    for (const promotion of promotions) {
        for (const variant of promotion.variants) {
            let product = products.get(variant.productId);

            if (!product) {
                product = { name: variant.productName, variants: new Map() };
                products.set(variant.productId, product);
            }

            const view: OfferVariantView = {
                variantId: variant.variantId,
                attribute: variant.attribute,
                price: variant.price,
                quantity: variant.previewQuantity,
                originalTotal: variant.previewOriginalTotal,
                finalTotal: variant.previewFinalTotal,
                hasSaving: variant.previewFinalTotal < variant.previewOriginalTotal,
                percent: discountPercent(variant.previewOriginalTotal, variant.previewDiscount),
                badge: offerBadge(promotion, variant),
                kind: offerKind(promotion),
                campaignSlug: promotion.campaignSlug ?? null
            };
            const current = product.variants.get(variant.variantId);

            if (!current || percentOf(view) > percentOf(current)) {
                product.variants.set(variant.variantId, view);
            }
        }
    }

    return Array.from(products.entries()).map(([productId, product]) => {
        const variants = Array.from(product.variants.values());
        const best = variants.reduce((top, candidate) => (percentOf(candidate) > percentOf(top) ? candidate : top), variants[0]);

        return { productId, name: product.name, variants, badge: best.badge, imageUrl: null };
    });
}
