import { PromotionScopeType } from '../../../models/promotion';

/** Los cuatro tipos de alcance: la variante puntual y los tres dinámicos (producto, categoría y marca completos). */
export type ScopeKind = 'VARIANT' | PromotionScopeType;

export const SCOPE_KINDS: readonly ScopeKind[] = ['VARIANT', 'PRODUCT', 'CATEGORY', 'BRAND'];

/** Nombre corto del tipo de alcance, para las insignias. */
export const SCOPE_KIND_LABELS: Record<ScopeKind, string> = {
    VARIANT: 'Variante',
    PRODUCT: 'Producto',
    CATEGORY: 'Categoría',
    BRAND: 'Marca'
};

/** Título de cada solapa del selector. */
export const SCOPE_KIND_TABS: Record<ScopeKind, string> = {
    VARIANT: 'Variantes específicas',
    PRODUCT: 'Productos completos',
    CATEGORY: 'Categorías completas',
    BRAND: 'Marcas completas'
};

/** Qué abarca cada tipo, para explicarlo donde se elige. */
export const SCOPE_KIND_HINTS: Record<ScopeKind, string> = {
    VARIANT: 'Solo las variantes que elijas (por ejemplo, el Malbec de 750 ml).',
    PRODUCT: 'Todas las variantes del producto, también las que se creen después.',
    CATEGORY: 'Todos los productos de la categoría, también los que se agreguen después.',
    BRAND: 'Todos los productos de la marca, también los que se agreguen después.'
};

/** Los tres tipos dinámicos. */
export const DYNAMIC_KINDS: readonly PromotionScopeType[] = ['PRODUCT', 'CATEGORY', 'BRAND'];

/** Cuántos resultados de una búsqueda se muestran como máximo (se avisa si hay más). */
export const SEARCH_RESULT_LIMIT = 40;

/** Mínimo de letras para buscar variantes o productos. */
export const SEARCH_MIN_LENGTH = 2;
