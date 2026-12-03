import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_URL } from '../config/api';
import { Promotion } from '../models/promotion';
import { PromotionService } from './promotion.service';

const backendPromotion = (overrides: Record<string, unknown> = {}) => ({
    id: 'p1',
    name: '2x1 de fin de semana',
    type: 'BUY_X_PAY_Y',
    discountValue: null,
    buyQty: 2,
    payQty: 1,
    detail: '2x1',
    startAt: '2026-12-05T00:00:00',
    endAt: '2026-12-07T23:59:00',
    active: true,
    status: 'ACTIVE',
    campaignId: null,
    campaignName: null,
    campaignSlug: null,
    scopes: [{ type: 'CATEGORY', targetId: 'cat1', targetName: 'Vinos tintos' }],
    variants: [{ variantId: 'v1', productId: 'pr1', productName: 'Malbec', attribute: '750 ml', price: 10000.5, fixedPrice: null, participating: true }],
    createdAt: '2026-11-30T08:00:00.1',
    updatedAt: '2026-11-30T08:00:00',
    ...overrides
});

describe('PromotionService', () => {
    let service: PromotionService;
    let http: HttpTestingController;
    const url = `${API_URL}/api/promotions`;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        service = TestBed.inject(PromotionService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('lists a backend page with its filters', () => {
        let result: any;

        service.list({ active: true, campaignId: 'c1', independent: false }, { page: 2, size: 50 }).subscribe(page => (result = page));

        const request = http.expectOne(req => req.url === url);
        expect(request.request.params.get('active')).toBe('true');
        expect(request.request.params.get('campaignId')).toBe('c1');
        expect(request.request.params.get('independent')).toBe('false');
        expect(request.request.params.get('page')).toBe('2');
        expect(request.request.params.get('size')).toBe('50');
        expect(request.request.params.get('sort')).toBe('id,desc');
        request.flush({ content: [backendPromotion()], page: { size: 50, number: 2, totalElements: 101, totalPages: 3 } });

        expect(result.totalElements).toBe(101);
        expect(result.items[0]).toMatchObject({
            id: 'p1', type: 'BUY_X_PAY_Y', detail: '2x1', status: 'ACTIVE', campaignId: null,
            startAt: '2026-12-05T00:00:00', createdAt: '2026-11-30T08:00:00'
        });
        expect(result.items[0].scopes).toEqual([{ type: 'CATEGORY', targetId: 'cat1', targetName: 'Vinos tintos' }]);
        expect(result.items[0].variants[0]).toMatchObject({ variantId: 'v1', price: 10000.5, fixedPrice: null, participating: true });
    });

    it('does not send filters that were not chosen', () => {
        service.list().subscribe();

        const request = http.expectOne(req => req.url === url);
        for (const name of ['active', 'campaignId', 'independent']) {
            expect(request.request.params.has(name)).toBe(false);
        }
        request.flush({ content: [], page: { size: 20, number: 0, totalElements: 0, totalPages: 0 } });
    });

    it('creates with only the fields of its type, and its initial variants and scopes', () => {
        service.create({
            name: ' 20% off ', type: 'PERCENT_OFF', discountValue: 20, buyQty: 2, payQty: 1,
            startAt: '2026-12-05T00:00', endAt: '2026-12-07T23:59', campaignId: 'c1',
            variants: [{ variantId: 'v1' }],
            scopes: [{ type: 'BRAND', targetId: 'b1' }]
        }).subscribe();

        const request = http.expectOne(url);
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({
            name: '20% off',
            type: 'PERCENT_OFF',
            startAt: '2026-12-05T00:00:00',
            endAt: '2026-12-07T23:59:00',
            campaignId: 'c1',
            discountValue: 20,
            variants: [{ variantId: 'v1' }],
            scopes: [{ type: 'BRAND', targetId: 'b1' }]
        });
        request.flush(backendPromotion());
    });

    it('sends the quantities only for BUY_X_PAY_Y and the price per variant only for FIXED_PRICE', () => {
        service.create({ name: '3x2', type: 'BUY_X_PAY_Y', buyQty: 3, payQty: 2, discountValue: 10, startAt: '2026-12-05T00:00', endAt: '2026-12-07T23:59' }).subscribe();
        const buy = http.expectOne(url);
        expect(buy.request.body).toMatchObject({ buyQty: 3, payQty: 2, campaignId: null });
        expect(buy.request.body).not.toHaveProperty('discountValue');
        buy.flush(backendPromotion());

        service.create({
            name: 'Fijo', type: 'FIXED_PRICE', discountValue: 5, buyQty: 2, payQty: 1, startAt: '2026-12-05T00:00', endAt: '2026-12-07T23:59',
            variants: [{ variantId: 'v1', fixedPrice: 800 }]
        }).subscribe();
        const fixed = http.expectOne(url);
        expect(fixed.request.body).toMatchObject({ variants: [{ variantId: 'v1', fixedPrice: 800 }] });
        for (const field of ['discountValue', 'buyQty', 'payQty']) {
            expect(fixed.request.body).not.toHaveProperty(field);
        }
        fixed.flush(backendPromotion({ type: 'FIXED_PRICE' }));
    });

    it('edits the definition only: variants and scopes are not sent', () => {
        service.update('p1', {
            name: 'Nueva', type: 'AMOUNT_OFF', discountValue: 150.5, startAt: '2026-12-05T00:00', endAt: '2026-12-07T23:59',
            variants: [{ variantId: 'v1' }], scopes: [{ type: 'BRAND', targetId: 'b1' }]
        }).subscribe();

        const request = http.expectOne(`${url}/p1`);
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).not.toHaveProperty('variants');
        expect(request.request.body).not.toHaveProperty('scopes');
        expect(request.request.body).toMatchObject({ discountValue: 150.5, campaignId: null });
        request.flush(backendPromotion());
    });

    it('activates and deactivates with POST', () => {
        service.activate('p1').subscribe();
        const activate = http.expectOne(`${url}/p1/activate`);
        expect(activate.request.method).toBe('POST');
        activate.flush(backendPromotion());

        service.deactivate('p1').subscribe();
        http.expectOne(`${url}/p1/deactivate`).flush(backendPromotion({ active: false, status: 'INACTIVE' }));
    });

    describe('campaign association', () => {
        const loaded = (): Promotion => {
            let promotion!: Promotion;
            service.getById('p1').subscribe(value => (promotion = value));
            http.expectOne(`${url}/p1`).flush(backendPromotion({ type: 'PERCENT_OFF', discountValue: 20, buyQty: null, payQty: null }));
            return promotion;
        };

        it('adds an independent promotion to a campaign with the same definition and another campaignId', () => {
            const promotion = loaded();
            let result: any;

            service.assignToCampaign(promotion, 'c9').subscribe(value => (result = value));

            const request = http.expectOne(`${url}/p1`);
            expect(request.request.method).toBe('PUT');
            expect(request.request.body).toEqual({
                name: '2x1 de fin de semana',
                type: 'PERCENT_OFF',
                discountValue: 20,
                startAt: '2026-12-05T00:00:00',
                endAt: '2026-12-07T23:59:00',
                campaignId: 'c9'
            });
            request.flush(backendPromotion({ campaignId: 'c9', campaignName: 'Hot Sale', campaignSlug: 'hot-sale' }));

            expect(result).toMatchObject({ campaignId: 'c9', campaignName: 'Hot Sale', active: true });
        });

        it('detaches a promotion from its campaign: campaignId null, and it stays active', () => {
            const promotion = { ...loaded(), campaignId: 'c9', campaignName: 'Hot Sale' };
            let result: any;

            service.detachFromCampaign(promotion).subscribe(value => (result = value));

            const request = http.expectOne(`${url}/p1`);
            expect(request.request.method).toBe('PUT');
            expect(request.request.body.campaignId).toBeNull();
            expect(request.request.body).toHaveProperty('campaignId');
            request.flush(backendPromotion({ campaignId: null }));

            expect(result).toMatchObject({ campaignId: null, active: true, status: 'ACTIVE' });
        });

        it('never calls the activation endpoints when moving a promotion between campaigns', () => {
            const promotion = loaded();

            service.assignToCampaign(promotion, 'c9').subscribe();
            service.detachFromCampaign(promotion).subscribe();

            const requests = http.match(req => req.method === 'PUT');
            expect(requests).toHaveLength(2);
            requests.forEach(request => request.flush(backendPromotion()));
            http.expectNone(req => req.url.endsWith('/activate') || req.url.endsWith('/deactivate'));
        });
    });

    describe('variants and scopes', () => {
        it('adds and removes point variants', () => {
            service.addVariants('p1', [{ variantId: 'v1', fixedPrice: 800 }, { variantId: 'v2' }]).subscribe();
            const add = http.expectOne(`${url}/p1/variants`);
            expect(add.request.method).toBe('POST');
            expect(add.request.body).toEqual({ variants: [{ variantId: 'v1', fixedPrice: 800 }, { variantId: 'v2' }] });
            add.flush(backendPromotion());

            service.removeVariant('p1', 'v1').subscribe();
            const remove = http.expectOne(`${url}/p1/variants/v1`);
            expect(remove.request.method).toBe('DELETE');
            remove.flush(backendPromotion());
        });

        it('adds every current variant of a product (a manual, one-time action)', () => {
            service.addProductVariants('p1', 'pr1').subscribe();
            const plain = http.expectOne(`${url}/p1/variants/products/pr1`);
            expect(plain.request.body).toEqual({});
            plain.flush(backendPromotion());

            service.addProductVariants('p1', 'pr1', 450).subscribe();
            http.expectOne(`${url}/p1/variants/products/pr1`).flush(backendPromotion());
        });

        it('reads, adds and removes dynamic scopes', () => {
            let scopes: any;
            service.getScopes('p1').subscribe(value => (scopes = value));
            http.expectOne(`${url}/p1/scopes`).flush([{ type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' }]);
            expect(scopes).toEqual([{ type: 'BRAND', targetId: 'b1', targetName: 'Trapiche' }]);

            service.addScopes('p1', [{ type: 'CATEGORY', targetId: 'cat1' }]).subscribe();
            const add = http.expectOne(`${url}/p1/scopes`);
            expect(add.request.method).toBe('POST');
            expect(add.request.body).toEqual({ scopes: [{ type: 'CATEGORY', targetId: 'cat1' }] });
            add.flush(backendPromotion());

            service.removeScope('p1', 'CATEGORY', 'cat1').subscribe();
            const remove = http.expectOne(`${url}/p1/scopes/CATEGORY/cat1`);
            expect(remove.request.method).toBe('DELETE');
            remove.flush(backendPromotion());
        });
    });
});
