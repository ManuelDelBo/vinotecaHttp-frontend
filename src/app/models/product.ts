import { DisabledVariant } from './product-variant';
import { ProductImage } from './product-image';

export interface Product {
    id: string;
    name: string;
    description: string | null;
    active: boolean;
    supplierId: string;
    supplierName: string;
    categoryId: string;
    categoryName: string;
    brandId: string;
    brandName: string;
    principalImagePath: string | null;
    images: ProductImage[];
    /**
     * Precio "desde": la variante activa con stock más económica o, si no hay
     * stock, la variante activa más económica. null si no tiene variantes activas.
     */
    minPrice: number | null;
    /** true si tiene al menos una variante activa. */
    hasActiveVariants: boolean;
    /** Unidades disponibles entre todas sus variantes activas. */
    availableStock: number;
    /** true si availableStock es mayor a cero. */
    available: boolean;
}

export interface ProductRequest {
    name: string;
    description?: string | null;
    supplierId: string;
    categoryId: string;
    brandId: string;
}

/** Variante que se crea junto con su producto (todavía no existe su id). */
export interface NewVariantRequest {
    attribute: string;
    price: number;
    stock: number;
    wholesalePrice: number | null;
    wholesaleMinQty: number | null;
    /** Solo lo envía quien administra costos. */
    initialCost?: number;
}

export interface ProductDeleteResponse {
    productId: string;
    productName: string;
    active: boolean;
    disabledVariants: DisabledVariant[];
}
