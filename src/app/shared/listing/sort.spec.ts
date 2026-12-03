import { SORT_OPTIONS, parseSort, sortItems, sortToParams } from './sort';

interface Item { name: string; price: number | null }

const items: Item[] = [
    { name: 'Merlot', price: 3000 },
    { name: 'Malbec', price: 1000 },
    { name: 'Sin precio', price: null },
    { name: 'Chardonnay', price: 2000 },
    { name: 'Álamos', price: 2000 }
];
const sort = (key: Parameters<typeof sortItems>[1]) => sortItems(items, key, item => item.name, item => item.price).map(item => item.name);

describe('sort', () => {
    it('offers the five criteria, the default first', () => {
        expect(SORT_OPTIONS.map(option => option.value)).toEqual(['default', 'price-asc', 'price-desc', 'name-asc', 'name-desc']);
    });

    it('default leaves the list as it came, without touching the original', () => {
        expect(sort('default')).toEqual(['Merlot', 'Malbec', 'Sin precio', 'Chardonnay', 'Álamos']);
        expect(items[0].name).toBe('Merlot');
    });

    it('sorts by price ascending, with what has no price always last and ties by name', () => {
        expect(sort('price-asc')).toEqual(['Malbec', 'Álamos', 'Chardonnay', 'Merlot', 'Sin precio']);
    });

    it('sorts by price descending, with what has no price still last', () => {
        expect(sort('price-desc')).toEqual(['Merlot', 'Álamos', 'Chardonnay', 'Malbec', 'Sin precio']);
    });

    it('sorts by name A-Z and Z-A in Spanish (accents do not break the order)', () => {
        expect(sort('name-asc')).toEqual(['Álamos', 'Chardonnay', 'Malbec', 'Merlot', 'Sin precio']);
        expect(sort('name-desc')).toEqual(['Sin precio', 'Merlot', 'Malbec', 'Chardonnay', 'Álamos']);
    });

    it('reads the order from the address and treats anything unknown as the default', () => {
        expect(parseSort('price-desc')).toBe('price-desc');
        expect(parseSort('nada')).toBe('default');
        expect(parseSort(null)).toBe('default');
    });

    it('writes the order to the address only when it is not the default', () => {
        expect(sortToParams('default')).toEqual({});
        expect(sortToParams('name-desc')).toEqual({ sort: 'name-desc' });
    });
});
