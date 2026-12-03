/**
 * Ordenamiento de un listado (Productos y Ofertas), sin Angular. Se guarda en la dirección como `?sort=price-asc`; el orden
 * predeterminado no se escribe.
 */

export const SORT_PARAM = 'sort';

export type SortKey = 'default' | 'price-asc' | 'price-desc' | 'name-asc' | 'name-desc';

export const SORT_OPTIONS: ReadonlyArray<{ value: SortKey; label: string }> = [
    { value: 'default', label: 'Predeterminado' },
    { value: 'price-asc', label: 'Precio: menor a mayor' },
    { value: 'price-desc', label: 'Precio: mayor a menor' },
    { value: 'name-asc', label: 'Nombre: A-Z' },
    { value: 'name-desc', label: 'Nombre: Z-A' }
];

/** Lee el orden de la dirección; cualquier valor desconocido es el predeterminado. */
export function parseSort(value: string | null | undefined): SortKey {
    return SORT_OPTIONS.some(option => option.value === value) ? (value as SortKey) : 'default';
}

/** El parámetro de la dirección para este orden (nada si es el predeterminado). */
export function sortToParams(sort: SortKey): Record<string, string> {
    return sort === 'default' ? {} : { [SORT_PARAM]: sort };
}

/**
 * Ordena una copia de la lista. `default` la deja como llegó. Lo que no tiene precio (`null`) va siempre al final, sea cual sea
 * la dirección: no se le inventa uno. Los empates se desempatan por nombre, para que el orden sea estable y predecible.
 */
export function sortItems<T>(items: readonly T[], sort: SortKey, name: (item: T) => string, price: (item: T) => number | null): T[] {
    const copy = [...items];
    const byName = (a: T, b: T) => name(a).localeCompare(name(b), 'es');

    switch (sort) {
        case 'name-asc':
            return copy.sort(byName);
        case 'name-desc':
            return copy.sort((a, b) => byName(b, a));
        case 'price-asc':
        case 'price-desc': {
            const direction = sort === 'price-asc' ? 1 : -1;

            return copy.sort((a, b) => {
                const priceA = price(a);
                const priceB = price(b);

                if (priceA === null || priceB === null) {
                    return priceA === priceB ? byName(a, b) : priceA === null ? 1 : -1;
                }

                return priceA === priceB ? byName(a, b) : (priceA - priceB) * direction;
            });
        }
        default:
            return copy;
    }
}
