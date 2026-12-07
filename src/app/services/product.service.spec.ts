import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ProductService } from './product.service';

describe('ProductService listings', () => {
    let service: ProductService;
    let http: HttpTestingController;

    const body = (total: number) => ({ content: [], page: { number: 0, size: 12, totalElements: total, totalPages: 1 } });

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        service = TestBed.inject(ProductService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('sends filters, order and page, leaving out the empty ones, and reads the totals', () => {
        let total = 0;
        service.getCatalogProducts({ name: '', categoryId: ['a', 'b'], inStock: true, minPrice: 0, order: 'price-asc' }, { page: 2, size: 24 })
            .subscribe(page => total = page.totalElements);

        const request = http.expectOne(req => req.url.endsWith('/catalog/products'));
        const params = request.request.params;

        expect(params.keys().sort()).toEqual(['categoryId', 'inStock', 'minPrice', 'order', 'page', 'size']);
        expect(params.get('categoryId')).toBe('a,b');
        expect(params.get('page')).toBe('2');
        expect(params.get('size')).toBe('24');

        request.flush(body(57));
        expect(total).toBe(57);
    });

    it('asks for products by id in batches of 100, and for nothing when there are no ids', () => {
        service.getCatalogProductsByIds([]).subscribe();
        service.getCatalogProductsByIds(Array.from({ length: 130 }, (_, index) => `p${index}`)).subscribe();

        const requests = http.match(req => req.url.endsWith('/catalog/products'));

        expect(requests.map(item => item.request.params.get('ids')!.split(',').length)).toEqual([100, 30]);
        requests.forEach(item => item.flush(body(0)));
    });
});
