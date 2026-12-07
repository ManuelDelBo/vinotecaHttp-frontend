import { Page, PageRequest } from '../models/page';

/** La página que devolvería el servidor al cortar `items`. */
export const pageOf = <T>(items: T[], request: Partial<PageRequest> = {}, size = 12): Page<T> => {
    const pageSize = request.size ?? size;
    const page = request.page ?? 0;

    return {
        items: items.slice(page * pageSize, (page + 1) * pageSize),
        page,
        size: pageSize,
        totalElements: items.length,
        totalPages: Math.ceil(items.length / pageSize)
    };
};
