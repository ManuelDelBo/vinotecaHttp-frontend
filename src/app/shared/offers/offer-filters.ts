import { FilterGroup, FilterOption } from '../listing/filter-panel';
import { ListingFilters, inSelection, priceInRange } from '../listing/listing-state';
import { OfferKind, OfferProduct } from './offer-products';

/**
 * Filtros del catálogo de ofertas (`/offers` y `/campaigns/:slug`). Todo se apoya en lo que ya devolvió el backend (importes de
 * la vista previa, tipo de promoción y datos del catálogo público): acá solo se elige y se compara, no se calcula ningún precio
 * ni regla comercial.
 */

/** Claves de los grupos del panel y de los parámetros de la dirección (`?type=2x1,percent&categoryId=...&campaign=...`). */
export const OFFER_TYPE_KEY = 'type';
export const OFFER_CAMPAIGN_KEY = 'campaign';
export const CATEGORY_KEY = 'categoryId';
export const BRAND_KEY = 'brandId';
export const SUPPLIER_KEY = 'supplierId';
export const AVAILABILITY_KEY = 'availability';
export const IN_STOCK = 'stock';
export const OFFER_FILTER_KEYS = [OFFER_TYPE_KEY, OFFER_CAMPAIGN_KEY, CATEGORY_KEY, BRAND_KEY, SUPPLIER_KEY, AVAILABILITY_KEY] as const;

/** Valor del grupo «Campaña» para las promociones que no pertenecen a ninguna campaña. */
export const INDEPENDENT_VALUE = '_independientes';

export interface CampaignOption {
    slug: string;
    name: string;
}

const KIND_LABELS: Record<string, string> = {
    percent: 'Porcentaje de descuento',
    '2x1': '2x1',
    '3x2': '3x2',
    amount: 'Descuento de importe fijo',
    fixed: 'Precio especial'
};

/** Los tipos que siempre se ofrecen, en este orden. */
const BASE_KINDS: OfferKind[] = ['percent', '2x1', '3x2', 'amount', 'fixed'];

/**
 * Las opciones del grupo «Tipo de promoción»: las cinco de siempre y, si el backend mandó otra combinación de «X por Y»
 * («4x3»), también esa (con su propio texto): así nada de lo que hay queda sin poder filtrarse.
 */
export function offerTypeOptions(products: readonly OfferProduct[]): FilterOption[] {
    const extras = new Set<string>();

    for (const product of products) {
        for (const variant of product.variants) {
            if (!BASE_KINDS.includes(variant.kind)) {
                extras.add(variant.kind);
            }
        }
    }

    return [...BASE_KINDS, ...Array.from(extras).sort()].map(kind => ({ value: kind, label: KIND_LABELS[kind] ?? kind }));
}

/** Opciones distintas (id y nombre) que salen de los productos en oferta, ordenadas por nombre. */
function catalogOptions(products: readonly OfferProduct[], pick: (info: NonNullable<OfferProduct['catalog']>) => FilterOption): FilterOption[] {
    const options = new Map<string, FilterOption>();

    for (const product of products) {
        if (product.catalog) {
            const option = pick(product.catalog);

            options.set(option.value, option);
        }
    }

    return Array.from(options.values()).sort((a, b) => a.label.localeCompare(b.label, 'es'));
}

/**
 * Los grupos del panel de las ofertas: tipo de promoción, campaña (solo con más de una), y los habituales de Productos
 * (categorías, marcas, disponibilidad y proveedores) con las opciones que hay entre los productos en oferta. Los que dependen
 * del catálogo no aparecen si este no trajo nada. El rango de precios lo agrega el panel.
 */
export function offerFilterGroups(products: readonly OfferProduct[], campaigns: readonly CampaignOption[]): FilterGroup[] {
    const groups: FilterGroup[] = [{ key: OFFER_TYPE_KEY, label: 'Tipo de promoción', options: offerTypeOptions(products) }];

    if (campaigns.length > 1) {
        const options = campaigns.map(campaign => ({ value: campaign.slug, label: campaign.name }));

        if (products.some(product => product.variants.some(variant => !variant.campaignSlug))) {
            options.push({ value: INDEPENDENT_VALUE, label: 'Otras promociones' });
        }

        groups.push({ key: OFFER_CAMPAIGN_KEY, label: 'Campaña', options });
    }

    const categories = catalogOptions(products, info => ({ value: info.categoryId, label: info.categoryName }));
    const brands = catalogOptions(products, info => ({ value: info.brandId, label: info.brandName }));
    const suppliers = catalogOptions(products, info => ({ value: info.supplierId, label: info.supplierName }));

    if (categories.length > 0) {
        groups.push({ key: CATEGORY_KEY, label: 'Categorías', options: categories });
    }
    if (brands.length > 0) {
        groups.push({ key: BRAND_KEY, label: 'Marcas', options: brands });
    }
    if (products.some(product => product.catalog)) {
        groups.push({ key: AVAILABILITY_KEY, label: 'Disponibilidad', options: [{ value: IN_STOCK, label: 'Solo productos con stock' }] });
    }
    if (suppliers.length > 0) {
        groups.push({ key: SUPPLIER_KEY, label: 'Proveedores', options: suppliers, collapsed: true });
    }

    return groups;
}

/**
 * Lo que cuesta llevarse el producto, «Desde»: el menor costo efectivo entre sus variantes en oferta, tal como lo calculó el
 * backend (`finalTotal`). En 2x1 y 3x2 es el costo de la cantidad necesaria para la promoción (nunca un precio unitario). Sin
 * variantes o con un importe inválido no hay precio.
 */
export function offerCost(product: OfferProduct): number | null {
    const costs = product.variants.map(variant => variant.finalTotal).filter(cost => Number.isFinite(cost));

    return costs.length === 0 ? null : Math.min(...costs);
}

/** Minúsculas y sin tildes, para comparar nombres. */
function normalize(text: string): string {
    return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** ¿Contiene el nombre del producto lo buscado? (sin importar mayúsculas ni tildes; vacío = todo). */
export function matchesOfferName(product: OfferProduct, term: string): boolean {
    const wanted = normalize(term);

    return wanted === '' || normalize(product.name).includes(wanted);
}

/**
 * ¿Entra el producto en los filtros? Todos se combinan (hay que cumplir cada grupo con algo elegido): tipo, campaña (si
 * `withCampaign`), categoría, marca, proveedor, stock y rango de precios. Lo que depende del catálogo (categoría, marca,
 * proveedor, stock) no se cumple si el catálogo no trajo el producto: no se inventa el dato.
 */
export function matchesOfferFilters(product: OfferProduct, filters: ListingFilters, withCampaign = true): boolean {
    const selected = (key: string) => filters.selections[key] ?? [];
    const types = selected(OFFER_TYPE_KEY);
    const campaigns = selected(OFFER_CAMPAIGN_KEY);
    const info = product.catalog ?? null;

    if (types.length > 0 && !product.variants.some(variant => types.includes(variant.kind))) {
        return false;
    }
    if (withCampaign && campaigns.length > 0 && !product.variants.some(variant => campaigns.includes(variant.campaignSlug ?? INDEPENDENT_VALUE))) {
        return false;
    }
    if (selected(CATEGORY_KEY).length > 0 && !(info && inSelection(filters, CATEGORY_KEY, info.categoryId))) {
        return false;
    }
    if (selected(BRAND_KEY).length > 0 && !(info && inSelection(filters, BRAND_KEY, info.brandId))) {
        return false;
    }
    if (selected(SUPPLIER_KEY).length > 0 && !(info && inSelection(filters, SUPPLIER_KEY, info.supplierId))) {
        return false;
    }
    if (selected(AVAILABILITY_KEY).includes(IN_STOCK) && !info?.available) {
        return false;
    }

    return priceInRange(offerCost(product), filters);
}
