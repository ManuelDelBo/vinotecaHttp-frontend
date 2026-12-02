import { fromBackendPage, pageItems, pageParams, paginate } from './page-utils';

describe('page utils', () => {
    describe('fromBackendPage', () => {
        it('maps the Spring page and each element', () => {
            const page = fromBackendPage({ content: [1, 2, 3], page: { size: 3, number: 2, totalElements: 8, totalPages: 3 } },
                item => `n${item}`);

            expect(page).toEqual({ items: ['n1', 'n2', 'n3'], page: 2, size: 3, totalElements: 8, totalPages: 3 });
        });

        it('copes with an empty or malformed body', () => {
            expect(fromBackendPage({} as never, item => item)).toEqual({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
            expect(fromBackendPage(null as never, item => item).items).toEqual([]);
        });
    });

    describe('paginate (client side)', () => {
        const items = Array.from({ length: 45 }, (_, i) => i + 1);

        it('returns the requested slice and the totals', () => {
            const page = paginate(items, { page: 1, size: 20 });

            expect(page.items[0]).toBe(21);
            expect(page.items).toHaveLength(20);
            expect(page).toMatchObject({ page: 1, size: 20, totalElements: 45, totalPages: 3 });
        });

        it('gives a short last page', () => {
            expect(paginate(items, { page: 2, size: 20 }).items).toEqual([41, 42, 43, 44, 45]);
        });

        it('moves an out-of-range page to the last one', () => {
            expect(paginate(items, { page: 9, size: 20 }).page).toBe(2);
            expect(paginate(items, { page: -3, size: 20 }).page).toBe(0);
        });

        it('uses the default size and handles an empty list', () => {
            expect(paginate(items).size).toBe(20);
            expect(paginate([])).toEqual({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
        });

        it('never divides by zero', () => {
            expect(paginate(items, { size: 0 }).size).toBe(1);
        });
    });

    describe('pageParams', () => {
        it('builds the query of a backend page', () => {
            expect(pageParams({ page: 2, size: 10 }, 'id,desc')).toEqual({ page: '2', size: '10', sort: 'id,desc' });
            expect(pageParams()).toEqual({ page: '0', size: '20' });
            expect(pageParams({ page: -1, size: 0 })).toEqual({ page: '0', size: '1' });
        });
    });

    describe('pageItems', () => {
        it('shows every page when there are few', () => {
            expect(pageItems(0, 3)).toEqual([0, 1, 2]);
            expect(pageItems(1, 1)).toEqual([0]);
            expect(pageItems(0, 0)).toEqual([]);
        });

        it('collapses distant pages into a gap', () => {
            expect(pageItems(5, 12)).toEqual([0, 'gap', 4, 5, 6, 'gap', 11]);
            expect(pageItems(0, 12)).toEqual([0, 1, 'gap', 11]);
            expect(pageItems(11, 12)).toEqual([0, 'gap', 10, 11]);
        });

        it('does not hide a single page behind a gap', () => {
            expect(pageItems(3, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        });
    });
});
