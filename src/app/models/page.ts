/** Una página de resultados, con el mismo formato para los listados del backend y los que se paginan en el cliente. */
export interface Page<T> {
    items: T[];
    /** Número de página, desde 0. */
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
}

/** Tamaño de página por defecto de todos los listados de gestión (el mismo que usa el backend). */
export const DEFAULT_PAGE_SIZE = 20;

/** Tamaños que ofrece el paginador. */
export const PAGE_SIZE_OPTIONS: readonly number[] = [10, 20, 50];

/** Lo que se envía al backend para pedir una página (`page` desde 0). */
export interface PageRequest {
    page: number;
    size: number;
}
