import {
    activeFilterCount, clearListingFilters, emptyListingFilters, hasActiveFilters, inSelection, listingFiltersToParams,
    parseListingFilters, parsePrice, priceInRange, priceRangeError, sameListingFilters, toggleSelection, withPriceRange
} from './listing-state';

const KEYS = ['categoryId', 'brandId'];
const read = (params: Record<string, string>) => (name: string) => params[name] ?? null;

describe('listing-state', () => {

    describe('parsePrice', () => {
        it('accepts finite non-negative numbers and treats anything else as no limit', () => {
            expect(parsePrice('1500')).toBe(1500);
            expect(parsePrice(0)).toBe(0);
            expect(parsePrice('12.5')).toBe(12.5);
            expect(parsePrice('')).toBeNull();
            expect(parsePrice('  ')).toBeNull();
            expect(parsePrice('abc')).toBeNull();
            expect(parsePrice('-3')).toBeNull();
            expect(parsePrice(null)).toBeNull();
            expect(parsePrice(undefined)).toBeNull();
        });
    });

    describe('address parameters', () => {
        it('reads several values per group and the price range', () => {
            const filters = parseListingFilters(read({ categoryId: 'a,b', brandId: 'c', minPrice: '1000', maxPrice: '5000' }), KEYS);

            expect(filters.selections).toEqual({ categoryId: ['a', 'b'], brandId: ['c'] });
            expect(filters.minPrice).toBe(1000);
            expect(filters.maxPrice).toBe(5000);
        });

        it('keeps working with the single-value links that already exist', () => {
            const filters = parseListingFilters(read({ categoryId: 'a3a0' }), KEYS);

            expect(filters.selections['categoryId']).toEqual(['a3a0']);
            expect(filters.selections['brandId']).toEqual([]);
            expect(listingFiltersToParams(filters)).toEqual({ categoryId: 'a3a0' });
        });

        it('ignores empty pieces and repeated values, and an invalid price', () => {
            const filters = parseListingFilters(read({ categoryId: 'a,, a ,b,', minPrice: 'x', maxPrice: '-1' }), KEYS);

            expect(filters.selections['categoryId']).toEqual(['a', 'b']);
            expect(filters.minPrice).toBeNull();
            expect(filters.maxPrice).toBeNull();
        });

        it('writes only what is set, and reading it back gives the same filters', () => {
            const filters = withPriceRange(toggleSelection(toggleSelection(emptyListingFilters(KEYS), 'categoryId', 'a'), 'categoryId', 'b'), 100, null);
            const params = listingFiltersToParams(filters);

            expect(params).toEqual({ categoryId: 'a,b', minPrice: '100' });
            expect(sameListingFilters(parseListingFilters(read(params), KEYS), filters)).toBe(true);
        });

        it('writes nothing for empty filters', () => {
            expect(listingFiltersToParams(emptyListingFilters(KEYS))).toEqual({});
        });
    });

    describe('selection', () => {
        it('toggles a value on and off without touching the original', () => {
            const empty = emptyListingFilters(KEYS);
            const one = toggleSelection(empty, 'brandId', 'x');
            const none = toggleSelection(one, 'brandId', 'x');

            expect(empty.selections['brandId']).toEqual([]);
            expect(one.selections['brandId']).toEqual(['x']);
            expect(none.selections['brandId']).toEqual([]);
        });

        it('an empty selection lets everything through; a filled one only its values', () => {
            const filters = toggleSelection(emptyListingFilters(KEYS), 'categoryId', 'a');

            expect(inSelection(filters, 'brandId', 'anything')).toBe(true);
            expect(inSelection(filters, 'categoryId', 'a')).toBe(true);
            expect(inSelection(filters, 'categoryId', 'b')).toBe(false);
        });

        it('counts each chosen value and the price range as one criterion', () => {
            let filters = emptyListingFilters(KEYS);
            expect(hasActiveFilters(filters)).toBe(false);

            filters = withPriceRange(toggleSelection(toggleSelection(filters, 'categoryId', 'a'), 'brandId', 'c'), 10, 20);

            expect(activeFilterCount(filters)).toBe(3);
            expect(hasActiveFilters(filters)).toBe(true);
        });

        it('clears everything but keeps the groups', () => {
            const cleared = clearListingFilters(withPriceRange(toggleSelection(emptyListingFilters(KEYS), 'categoryId', 'a'), 1, 2));

            expect(cleared).toEqual(emptyListingFilters(KEYS));
        });
    });

    describe('price range', () => {
        it('lets everything in without a range, even the products with no price', () => {
            expect(priceInRange(null, { minPrice: null, maxPrice: null })).toBe(true);
            expect(priceInRange(500, { minPrice: null, maxPrice: null })).toBe(true);
        });

        it('includes both limits and leaves out what has no price once there is a range', () => {
            const range = { minPrice: 1000, maxPrice: 2000 };

            expect(priceInRange(1000, range)).toBe(true);
            expect(priceInRange(2000, range)).toBe(true);
            expect(priceInRange(999, range)).toBe(false);
            expect(priceInRange(2001, range)).toBe(false);
            expect(priceInRange(null, range)).toBe(false);
            expect(priceInRange(5000, { minPrice: 1000, maxPrice: null })).toBe(true);
            expect(priceInRange(1, { minPrice: null, maxPrice: 10 })).toBe(true);
        });

        it('reports a minimum higher than the maximum', () => {
            expect(priceRangeError(500, 100)).toContain('mínimo');
            expect(priceRangeError(100, 500)).toBeNull();
            expect(priceRangeError(100, 100)).toBeNull();
            expect(priceRangeError(null, 100)).toBeNull();
        });
    });
});
