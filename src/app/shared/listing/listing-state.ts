/**
 * Estado de los filtros de un listado (Productos hoy, Ofertas después), sin Angular: se puede probar solo y lo comparten
 * todas las pantallas. Cada grupo de casillas se guarda por su clave (`categoryId`, `brandId`...) con los valores elegidos, y
 * el rango de precios con su mínimo y máximo. Se escribe en la dirección con parámetros simples:
 *
 *   ?categoryId=a,b&brandId=c&minPrice=1000&maxPrice=5000
 *
 * Un solo valor se escribe como siempre (`categoryId=a`), así los enlaces que ya existen (la lupa del header, los de gestión)
 * siguen funcionando. Los identificadores no contienen comas, por eso la coma separa los valores.
 */

export const MIN_PRICE_PARAM = 'minPrice';
export const MAX_PRICE_PARAM = 'maxPrice';

export interface ListingFilters {
    /** Valores elegidos de cada grupo, por clave de grupo. */
    selections: Record<string, string[]>;
    minPrice: number | null;
    maxPrice: number | null;
}

export function emptyListingFilters(keys: readonly string[] = []): ListingFilters {
    return {
        selections: Object.fromEntries(keys.map(key => [key, [] as string[]])),
        minPrice: null,
        maxPrice: null
    };
}

/** Un precio válido es un número finito y no negativo; cualquier otra cosa (texto, vacío, negativo) es «sin límite». */
export function parsePrice(value: string | number | null | undefined): number | null {
    if (value === null || value === undefined || `${value}`.trim() === '') {
        return null;
    }

    const price = Number(value);

    return Number.isFinite(price) && price >= 0 ? price : null;
}

/** Lee los filtros de una dirección. `read` devuelve el parámetro (o null), como `ParamMap.get`. */
export function parseListingFilters(read: (name: string) => string | null, keys: readonly string[]): ListingFilters {
    const filters = emptyListingFilters(keys);

    for (const key of keys) {
        const values = (read(key) ?? '').split(',').map(value => value.trim()).filter(value => value !== '');

        filters.selections[key] = Array.from(new Set(values));
    }

    filters.minPrice = parsePrice(read(MIN_PRICE_PARAM));
    filters.maxPrice = parsePrice(read(MAX_PRICE_PARAM));

    return filters;
}

/** Los parámetros de la dirección para estos filtros; lo que está vacío no se escribe. */
export function listingFiltersToParams(filters: ListingFilters): Record<string, string> {
    const params: Record<string, string> = {};

    for (const [key, values] of Object.entries(filters.selections)) {
        if (values.length > 0) {
            params[key] = values.join(',');
        }
    }

    if (filters.minPrice !== null) {
        params[MIN_PRICE_PARAM] = `${filters.minPrice}`;
    }
    if (filters.maxPrice !== null) {
        params[MAX_PRICE_PARAM] = `${filters.maxPrice}`;
    }

    return params;
}

export function hasPriceRange(filters: ListingFilters): boolean {
    return filters.minPrice !== null || filters.maxPrice !== null;
}

/** Cuántos criterios hay activos: cada valor elegido cuenta uno y el rango de precios, uno. */
export function activeFilterCount(filters: ListingFilters): number {
    const selected = Object.values(filters.selections).reduce((total, values) => total + values.length, 0);

    return selected + (hasPriceRange(filters) ? 1 : 0);
}

export function hasActiveFilters(filters: ListingFilters): boolean {
    return activeFilterCount(filters) > 0;
}

/** Mensaje si el rango no se puede aplicar, o null si está bien. */
export function priceRangeError(minPrice: number | null, maxPrice: number | null): string | null {
    return minPrice !== null && maxPrice !== null && minPrice > maxPrice
        ? 'El precio mínimo no puede ser mayor que el máximo.'
        : null;
}

/**
 * ¿Entra el precio en el rango? Sin rango, todo entra. Con rango, lo que no tiene precio no se puede ubicar y queda afuera:
 * no se inventa un precio.
 */
export function priceInRange(price: number | null, filters: Pick<ListingFilters, 'minPrice' | 'maxPrice'>): boolean {
    if (filters.minPrice === null && filters.maxPrice === null) {
        return true;
    }
    if (price === null) {
        return false;
    }

    return (filters.minPrice === null || price >= filters.minPrice) && (filters.maxPrice === null || price <= filters.maxPrice);
}

/** ¿Entra el valor en la selección de un grupo? Una selección vacía no filtra. */
export function inSelection(filters: ListingFilters, key: string, value: string): boolean {
    const selected = filters.selections[key] ?? [];

    return selected.length === 0 || selected.includes(value);
}

/** Agrega o quita un valor de un grupo, sin modificar el original. */
export function toggleSelection(filters: ListingFilters, key: string, value: string): ListingFilters {
    const current = filters.selections[key] ?? [];
    const next = current.includes(value) ? current.filter(item => item !== value) : [...current, value];

    return { ...filters, selections: { ...filters.selections, [key]: next } };
}

export function withPriceRange(filters: ListingFilters, minPrice: number | null, maxPrice: number | null): ListingFilters {
    return { ...filters, minPrice, maxPrice };
}

/** Sin ninguna selección ni rango (conserva las claves de los grupos). */
export function clearListingFilters(filters: ListingFilters): ListingFilters {
    return emptyListingFilters(Object.keys(filters.selections));
}

export function sameListingFilters(a: ListingFilters, b: ListingFilters): boolean {
    return JSON.stringify(listingFiltersToParams(a)) === JSON.stringify(listingFiltersToParams(b));
}
