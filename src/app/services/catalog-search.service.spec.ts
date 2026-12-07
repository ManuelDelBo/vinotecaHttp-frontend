import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { CatalogOption } from '../models/catalog';
import { Product } from '../models/product';
import { CatalogSearchService, buildCatalogQueryParams, normalizeSearchText } from './catalog-search.service';
import { CatalogService } from './catalog.service';
import { ProductService } from './product.service';
import { pageOf } from '../testing/page-fixtures';

const product = (id: string, name: string): Product => ({
    id, name, description: null, active: true, supplierId: 's', supplierName: 'Bodega', categoryId: 'c', categoryName: 'Tintos',
    brandId: 'b', brandName: 'Marca', principalImagePath: null, images: [], minPrice: 1000, hasActiveVariants: true,
    availableStock: 5, available: true
});

const categories: CatalogOption[] = [
    { id: 'c1', name: 'Malbec' }, { id: 'c2', name: 'Blend de Malbec' }, { id: 'c3', name: 'Cabernet' }
];
const brands: CatalogOption[] = [{ id: 'b1', name: 'Catena Zapata' }, { id: 'b2', name: 'Trapiche' }, { id: 'b3', name: 'Malbeck Wines' }];

describe('normalizeSearchText', () => {
    it('ignores case, accents and extra spaces', () => {
        expect(normalizeSearchText('  Angélica   ZAPATA ')).toBe('angelica zapata');
        expect(normalizeSearchText('Torrontés')).toBe('torrontes');
        expect(normalizeSearchText(null)).toBe('');
    });
});

describe('buildCatalogQueryParams (the same parameters the Productos page reads)', () => {
    it('builds the id and context name of each entity plus the name', () => {
        expect(buildCatalogQueryParams({
            category: { id: 'c1', name: 'Malbec' }, brand: { id: 'b1', name: 'Catena' }, supplier: { id: 's1' }, name: ' malbec '
        })).toEqual({ categoryId: 'c1', categoryName: 'Malbec', brandId: 'b1', brandName: 'Catena', supplierId: 's1', name: 'malbec' });
    });

    it('leaves out whatever is empty', () => {
        expect(buildCatalogQueryParams({ category: { id: '', name: 'x' }, name: '   ' })).toEqual({});
    });
});

describe('CatalogSearchService', () => {
    let service: CatalogSearchService;
    let getCatalogProducts: ReturnType<typeof vi.fn>;
    let getCategories: ReturnType<typeof vi.fn>;
    let getBrands: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        getCatalogProducts = vi.fn().mockReturnValue(of(pageOf([product('p1', 'Angélica Zapata Malbec Alta'), product('p2', 'DV Catena Malbec')])));
        getCategories = vi.fn().mockReturnValue(of(categories));
        getBrands = vi.fn().mockReturnValue(of(brands));

        TestBed.configureTestingModule({
            providers: [
                { provide: ProductService, useValue: { getCatalogProducts } },
                { provide: CatalogService, useValue: { getCategories, getBrands } }
            ]
        });
        service = TestBed.inject(CatalogSearchService);
    });

    describe('searchProducts (also used by the Productos page)', () => {
        it('asks the public catalog with the name and the same filters, trimmed', () => {
            service.searchProducts(' malbec ', { categoryId: 'c1', brandId: '', supplierId: 's1' }).subscribe();

            expect(getCatalogProducts).toHaveBeenCalledWith({ name: 'malbec', categoryId: 'c1', brandId: '', supplierId: 's1' }, {});
        });

        it('with no text it asks without a name filter', () => {
            service.searchProducts('   ').subscribe();

            expect(getCatalogProducts).toHaveBeenCalledWith(expect.objectContaining({ name: undefined }), {});
        });
    });

    describe('searchAll', () => {
        const run = (term: string) => {
            let result: any;
            service.searchAll(term).subscribe(value => (result = value));
            return result;
        };

        it('groups categories, products and brands, each matching the text', () => {
            const result = run('malbec');

            expect(result.categories.map((c: CatalogOption) => c.name)).toEqual(['Malbec', 'Blend de Malbec']);
            expect(result.products.map((p: Product) => p.name)).toEqual(['Angélica Zapata Malbec Alta', 'DV Catena Malbec']);
            expect(result.brands.map((b: CatalogOption) => b.name)).toEqual(['Malbeck Wines']);
            expect(result.failed).toBe(false);
        });

        it('finds categories and brands by a partial match, ignoring case and accents', () => {
            expect(run('CATENA').brands.map((b: CatalogOption) => b.name)).toEqual(['Catena Zapata']);
            expect(run('cabérn').categories.map((c: CatalogOption) => c.name)).toEqual(['Cabernet']);
            expect(run('cabern').categories.map((c: CatalogOption) => c.name)).toEqual(['Cabernet']);
        });

        it('puts the options that start with the text before the ones that only contain it', () => {
            const result = run('mal');

            expect(result.categories.map((c: CatalogOption) => c.name)).toEqual(['Malbec', 'Blend de Malbec']);
        });

        it('limits each group and reports how many products there were in total', () => {
            getCatalogProducts.mockReturnValue(of(pageOf(Array.from({ length: 12 }, (_, index) => product(`p${index}`, `Malbec ${index}`)), { page: 0, size: 5 })));

            const result = run('malbec');

            expect(result.products).toHaveLength(CatalogSearchService.GROUP_LIMIT);
            expect(result.totalProducts).toBe(12);
        });

        it('does not search with fewer letters than the minimum', () => {
            const result = run('m');

            expect(result.categories).toEqual([]);
            expect(getCatalogProducts).not.toHaveBeenCalled();
            expect(getCategories).not.toHaveBeenCalled();
        });

        it('asks for categories and brands once and reuses them, but asks for products every time', () => {
            run('malbec');
            run('catena');

            expect(getCategories).toHaveBeenCalledTimes(1);
            expect(getBrands).toHaveBeenCalledTimes(1);
            expect(getCatalogProducts).toHaveBeenCalledTimes(2);
        });

        it('still answers with the products when the categories and brands cannot be loaded, and retries them next time', () => {
            getCategories.mockReturnValueOnce(throwError(() => new Error('falla')));

            const first = run('malbec');

            expect(first.products).toHaveLength(2);
            expect(first.categories).toEqual([]);
            expect(first.failed).toBe(false);

            expect(run('malbec').categories).toHaveLength(2);
        });

        it('reports failure only when nothing could be answered', () => {
            getCatalogProducts.mockReturnValue(throwError(() => new Error('falla')));
            getCategories.mockReturnValue(throwError(() => new Error('falla')));

            const result = run('malbec');

            expect(result.failed).toBe(true);
            expect(result.products).toEqual([]);
        });
    });
});
