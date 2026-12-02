import { DEFAULT_PAGE_SIZE, Page, PageRequest } from '../../models/page';

/**
 * Respuesta paginada del backend (`PagedModel` de Spring Data): `{ content, page: { size, number, totalElements, totalPages } }`.
 */
export interface BackendPage<T> {
    content: T[];
    page: {
        size: number;
        number: number;
        totalElements: number;
        totalPages: number;
    };
}

/** Convierte una página del backend en la `Page` del frontend, transformando cada elemento. */
export function fromBackendPage<S, T>(body: BackendPage<S>, map: (item: S) => T): Page<T> {
    return {
        items: (body?.content ?? []).map(map),
        page: body?.page?.number ?? 0,
        size: body?.page?.size ?? DEFAULT_PAGE_SIZE,
        totalElements: body?.page?.totalElements ?? 0,
        totalPages: body?.page?.totalPages ?? 0
    };
}

/**
 * Pagina en el cliente una lista que el backend devuelve completa (categorías, marcas, productos...). Una página fuera
 * de rango se corrige a la última disponible.
 */
export function paginate<T>(items: readonly T[], request: Partial<PageRequest> = {}): Page<T> {
    const size = Math.max(1, Math.floor(request.size ?? DEFAULT_PAGE_SIZE));
    const totalPages = Math.ceil(items.length / size);
    const page = Math.min(Math.max(0, Math.floor(request.page ?? 0)), Math.max(0, totalPages - 1));

    return {
        items: items.slice(page * size, page * size + size),
        page,
        size,
        totalElements: items.length,
        totalPages
    };
}

/** Parámetros de consulta de una página del backend: `page` desde 0, `size` y, si se indica, `sort` (por ejemplo `id,desc`). */
export function pageParams(request: Partial<PageRequest> = {}, sort?: string): Record<string, string> {
    const params: Record<string, string> = {
        page: String(Math.max(0, Math.floor(request.page ?? 0))),
        size: String(Math.max(1, Math.floor(request.size ?? DEFAULT_PAGE_SIZE)))
    };

    if (sort) {
        params['sort'] = sort;
    }

    return params;
}

/** Un elemento del paginador: un número de página (desde 0) o puntos suspensivos. */
export type PageItem = number | 'gap';

/**
 * Números de página a mostrar: siempre la primera, la última y las cercanas a la actual, con «gap» donde se saltea. Por
 * ejemplo, en la página 5 de 12: 0 gap 4 5 6 gap 11.
 */
export function pageItems(current: number, totalPages: number, around = 1): PageItem[] {
    if (totalPages <= 0) {
        return [];
    }

    const wanted = new Set<number>([0, totalPages - 1]);

    for (let page = current - around; page <= current + around; page++) {
        if (page >= 0 && page < totalPages) {
            wanted.add(page);
        }
    }

    const sorted = [...wanted].sort((a, b) => a - b);
    const result: PageItem[] = [];

    sorted.forEach((page, index) => {
        if (index > 0) {
            const previous = sorted[index - 1];

            if (page - previous === 2) {
                // Un solo número salteado: se muestra en lugar de los puntos suspensivos.
                result.push(previous + 1);
            } else if (page - previous > 2) {
                result.push('gap');
            }
        }

        result.push(page);
    });

    return result;
}
