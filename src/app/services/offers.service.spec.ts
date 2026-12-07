import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_URL } from '../config/api';
import { OffersService } from './offers.service';

const backendVariant = (overrides: Record<string, unknown> = {}) => ({
    variantId: 'v1', productId: 'p1', productName: 'Malbec Reserva', attribute: '750 ml', price: 10000,
    previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000, ...overrides
});

const backendPromotion = (overrides: Record<string, unknown> = {}) => ({
    id: 'pr1', name: '2x1 de fin de semana', type: 'BUY_X_PAY_Y', detail: '2x1',
    startAt: '2026-12-05T00:00:00', endAt: '2026-12-07T23:59:00.123456', campaignSlug: null, variants: [backendVariant()], ...overrides
});

const backendCampaign = (overrides: Record<string, unknown> = {}) => ({
    id: 'c1', name: 'Hot Sale', description: 'Descuentos de verano', slug: 'hot-sale', coverImageUrl: '/uploads/campaigns/a.jpg',
    startAt: '2026-12-01T00:00:00', endAt: '2026-12-31T23:59:00', promotionCount: 2, promotions: [], ...overrides
});

describe('OffersService', () => {
    let service: OffersService;
    let http: HttpTestingController;
    const base = `${API_URL}/api/catalog`;

    /** Responde las dos consultas de una carga. */
    const answer = (campaigns: any, promotions: any) => {
        const campaignsRequest = http.expectOne(`${base}/campaigns`);
        const promotionsRequest = http.expectOne(`${base}/promotions`);

        if (campaigns instanceof Error) {
            campaignsRequest.flush('Falla', { status: 500, statusText: 'Server Error' });
        } else {
            campaignsRequest.flush(campaigns);
        }
        if (promotions instanceof Error) {
            promotionsRequest.flush('Falla', { status: 500, statusText: 'Server Error' });
        } else {
            promotionsRequest.flush(promotions);
        }
    };

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        service = TestBed.inject(OffersService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
        http.verify();
        vi.restoreAllMocks();
    });

    describe('loading', () => {
        it('starts idle and without offers', () => {
            expect(service.status()).toBe('idle');
            expect(service.campaigns()).toEqual([]);
            expect(service.independentPromotions()).toEqual([]);
            expect(service.hasOffers()).toBe(false);
            expect(service.featuredCampaign()).toBeNull();
        });

        it('asks for the campaigns and the independent promotions, and only when subscribed', () => {
            service.load();
            http.expectNone(`${base}/campaigns`);

            service.load().subscribe();

            expect(http.expectOne(`${base}/campaigns`).request.method).toBe('GET');
            expect(http.expectOne(`${base}/promotions`).request.method).toBe('GET');
            http.match(() => true).forEach(request => request.flush([]));
        });

        it('goes from idle to loading to ready', () => {
            service.load().subscribe();
            expect(service.status()).toBe('loading');

            answer([backendCampaign()], []);

            expect(service.status()).toBe('ready');
        });

        it('completes without a value when it finishes', () => {
            let completed = false;
            let emissions = 0;

            service.load().subscribe({ next: () => emissions++, complete: () => (completed = true) });
            answer([], []);

            expect(completed).toBe(true);
            expect(emissions).toBe(1);
        });

        it('sends no credentials: it only reads public endpoints', () => {
            service.load().subscribe();

            const request = http.expectOne(`${base}/campaigns`);
            expect(request.request.headers.has('Authorization')).toBe(false);
            http.expectOne(`${base}/promotions`);
            http.match(() => true).forEach(pending => pending.flush([]));
            request.flush([]);
        });
    });

    describe('one shared load', () => {
        it('shares a request that is already in progress between everyone who asks', () => {
            let finished = 0;

            service.load().subscribe(() => finished++);
            service.load().subscribe(() => finished++);
            service.load().subscribe(() => finished++);

            answer([backendCampaign()], []);

            expect(finished).toBe(3);
            http.expectNone(`${base}/campaigns`);
        });

        it('asks again after something was changed in the administration', () => {
            service.load().subscribe();
            answer([], []);

            service.invalidate();
            service.load().subscribe();
            answer([backendCampaign()], []);

            expect(service.campaigns()).toHaveLength(1);
        });

        it('reuses a recent load instead of asking again', () => {
            service.load().subscribe();
            answer([backendCampaign()], []);

            let reused = false;
            service.load().subscribe(() => (reused = true));

            expect(reused).toBe(true);
            http.expectNone(`${base}/campaigns`);
            http.expectNone(`${base}/promotions`);
        });

        it('asks again once the cache has expired', () => {
            const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
            service.load().subscribe();
            answer([backendCampaign()], []);

            now.mockReturnValue(1_000_000 + OffersService.CACHE_MS - 1);
            service.load().subscribe();
            http.expectNone(`${base}/campaigns`);

            now.mockReturnValue(1_000_000 + OffersService.CACHE_MS);
            service.load().subscribe();
            answer([backendCampaign({ name: 'Nueva' })], []);

            expect(service.campaigns()[0].name).toBe('Nueva');
        });

        it('asks again when forced', () => {
            service.load().subscribe();
            answer([], []);

            service.load(true).subscribe();
            answer([backendCampaign()], []);

            expect(service.campaigns()).toHaveLength(1);
        });

        it('does not keep the old answer for whoever asks later', () => {
            service.load().subscribe();
            answer([], []);
            service.load(true).subscribe();

            expect(service.status()).toBe('ready');
            answer([], []);
        });
    });

    describe('what it exposes', () => {
        it('maps the campaigns: absolute cover, dates without fractions and the visible promotion count', () => {
            service.load().subscribe();
            answer([backendCampaign({ endAt: '2026-12-31T23:59:00.987654' })], []);

            expect(service.campaigns()).toEqual([{
                id: 'c1', name: 'Hot Sale', description: 'Descuentos de verano', slug: 'hot-sale',
                coverImageUrl: `${API_URL}/uploads/campaigns/a.jpg`,
                startAt: '2026-12-01T00:00:00', endAt: '2026-12-31T23:59:00', promotionCount: 2, promotions: []
            }]);
        });

        it('keeps an absolute cover and gives null when there is no cover or description', () => {
            service.load().subscribe();
            answer([
                backendCampaign({ coverImageUrl: 'https://cdn.example.com/x.jpg' }),
                backendCampaign({ id: 'c2', slug: 'otra', coverImageUrl: null, description: null })
            ], []);

            expect(service.campaigns()[0].coverImageUrl).toBe('https://cdn.example.com/x.jpg');
            expect(service.campaigns()[1].coverImageUrl).toBeNull();
            expect(service.campaigns()[1].description).toBeNull();
        });

        it('maps the independent promotions with their preview amounts as numbers', () => {
            service.load().subscribe();
            answer([], [backendPromotion({ variants: [backendVariant({ price: '10000.00', previewFinalTotal: '10000.00', previewDiscount: '10000.00' })] })]);

            const [promotion] = service.independentPromotions();

            expect(promotion).toMatchObject({
                id: 'pr1', name: '2x1 de fin de semana', type: 'BUY_X_PAY_Y', detail: '2x1', campaignSlug: null,
                startAt: '2026-12-05T00:00:00', endAt: '2026-12-07T23:59:00'
            });
            expect(promotion.variants[0]).toEqual({
                variantId: 'v1', productId: 'p1', productName: 'Malbec Reserva', attribute: '750 ml', price: 10000,
                previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000
            });
        });

        it('keeps the order of the backend: the most recent campaign first', () => {
            service.load().subscribe();
            answer([backendCampaign({ id: 'a', slug: 'a' }), backendCampaign({ id: 'b', slug: 'b' })], []);

            expect(service.campaigns().map(campaign => campaign.slug)).toEqual(['a', 'b']);
            expect(service.featuredCampaign()?.slug).toBe('a');
        });

        it('shows at most three campaigns in the header menu, but keeps all of them', () => {
            service.load().subscribe();
            answer(['a', 'b', 'c', 'd', 'e'].map(slug => backendCampaign({ id: slug, slug })), []);

            expect(service.headerCampaigns().map(campaign => campaign.slug)).toEqual(['a', 'b', 'c']);
            expect(service.campaigns()).toHaveLength(5);
        });

        it('has offers with only campaigns, only independent promotions, or both', () => {
            service.load().subscribe();
            answer([backendCampaign()], []);
            expect(service.hasOffers()).toBe(true);

            service.load(true).subscribe();
            answer([], [backendPromotion()]);
            expect(service.hasOffers()).toBe(true);
            expect(service.featuredCampaign()).toBeNull();
        });

        it('has nothing when there are no offers, and that is not an error', () => {
            service.load().subscribe();
            answer([], []);

            expect(service.status()).toBe('ready');
            expect(service.hasOffers()).toBe(false);
            expect(service.featuredCampaign()).toBeNull();
            expect(service.headerCampaigns()).toEqual([]);
            expect(service.campaignsFailed()).toBe(false);
            expect(service.promotionsFailed()).toBe(false);
        });

        it('tolerates empty bodies and missing optional fields', () => {
            service.load().subscribe();
            answer(null, [{ id: 'x', name: 'Sin variantes', type: 'PERCENT_OFF', startAt: '2026-12-05T00:00:00', endAt: '2026-12-07T00:00:00' }]);

            expect(service.campaigns()).toEqual([]);
            expect(service.independentPromotions()[0]).toMatchObject({ detail: '', campaignSlug: null, variants: [] });
        });

        it('does not filter by date or by promotion count on its own: the backend decides what is visible', () => {
            service.load().subscribe();
            answer([backendCampaign({ promotionCount: 0, endAt: '2020-01-01T00:00:00' })], []);

            expect(service.campaigns()).toHaveLength(1);
        });
    });

    describe('errors', () => {
        it('never fails for who asks: with nothing answered there are no offers and the status is error', () => {
            let failed = false;
            let completed = false;

            service.load().subscribe({ error: () => (failed = true), complete: () => (completed = true) });
            answer(new Error('x'), new Error('y'));

            expect(failed).toBe(false);
            expect(completed).toBe(true);
            expect(service.status()).toBe('error');
            expect(service.hasOffers()).toBe(false);
            expect(service.campaignsFailed()).toBe(true);
            expect(service.promotionsFailed()).toBe(true);
        });

        it('does not remember a failure: the next load tries again', () => {
            service.load().subscribe();
            answer(new Error('x'), new Error('y'));

            service.load().subscribe();
            answer([backendCampaign()], []);

            expect(service.status()).toBe('ready');
            expect(service.campaignsFailed()).toBe(false);
            expect(service.campaigns()).toHaveLength(1);
        });

        it('keeps the promotions when only the campaigns fail, and says which part failed', () => {
            service.load().subscribe();
            answer(new Error('x'), [backendPromotion()]);

            expect(service.status()).toBe('ready');
            expect(service.campaignsFailed()).toBe(true);
            expect(service.promotionsFailed()).toBe(false);
            expect(service.campaigns()).toEqual([]);
            expect(service.independentPromotions()).toHaveLength(1);
        });

        it('keeps the campaigns when only the promotions fail', () => {
            service.load().subscribe();
            answer([backendCampaign()], new Error('y'));

            expect(service.status()).toBe('ready');
            expect(service.promotionsFailed()).toBe(true);
            expect(service.campaigns()).toHaveLength(1);
            expect(service.featuredCampaign()?.slug).toBe('hot-sale');
        });

        it('does not reuse a partial load: the part that failed is asked for again', () => {
            service.load().subscribe();
            answer([backendCampaign()], new Error('y'));

            service.load().subscribe();
            answer([backendCampaign()], [backendPromotion()]);

            expect(service.promotionsFailed()).toBe(false);
            expect(service.independentPromotions()).toHaveLength(1);
        });

        it('keeps what it already had when a refresh fails', () => {
            service.load().subscribe();
            answer([backendCampaign()], [backendPromotion()]);

            service.load(true).subscribe();
            answer(new Error('x'), new Error('y'));

            expect(service.status()).toBe('ready');
            expect(service.campaigns()).toHaveLength(1);
            expect(service.independentPromotions()).toHaveLength(1);
        });
    });

    describe('campaign detail', () => {
        it('asks for the campaign by slug and maps it with its promotions', () => {
            let campaign: any;

            service.getCampaign('hot-sale').subscribe(value => (campaign = value));
            http.expectOne(`${base}/campaigns/hot-sale`).flush(backendCampaign({
                promotionCount: 1, promotions: [backendPromotion({ campaignSlug: 'hot-sale' })]
            }));

            expect(campaign.slug).toBe('hot-sale');
            expect(campaign.promotionCount).toBe(1);
            expect(campaign.coverImageUrl).toBe(`${API_URL}/uploads/campaigns/a.jpg`);
            expect(campaign.promotions[0]).toMatchObject({ name: '2x1 de fin de semana', campaignSlug: 'hot-sale' });
            expect(campaign.promotions[0].variants[0].previewFinalTotal).toBe(10000);
        });

        it('encodes the slug so it cannot change the address', () => {
            service.getCampaign('a/b?c').subscribe();

            http.expectOne(`${base}/campaigns/a%2Fb%3Fc`).flush(backendCampaign());
        });

        it('lets the 404 reach the caller (an expired or unknown campaign)', () => {
            let status = 0;

            service.getCampaign('vencida').subscribe({ error: error => (status = error.status) });
            http.expectOne(`${base}/campaigns/vencida`).flush('No existe', { status: 404, statusText: 'Not Found' });

            expect(status).toBe(404);
        });

        it('does not touch the shared offers', () => {
            service.getCampaign('hot-sale').subscribe();
            http.expectOne(`${base}/campaigns/hot-sale`).flush(backendCampaign());

            expect(service.campaigns()).toEqual([]);
            expect(service.status()).toBe('idle');
        });
    });

    describe('promotions of a variant', () => {
        it('asks for the promotions that reach a variant and maps them', () => {
            let promotions: any[] = [];

            service.getPromotionsForVariant('v1').subscribe(value => (promotions = value));
            http.expectOne(`${base}/promotions/variants/v1`).flush([backendPromotion({ campaignSlug: 'hot-sale' })]);

            expect(promotions).toHaveLength(1);
            expect(promotions[0]).toMatchObject({ type: 'BUY_X_PAY_Y', campaignSlug: 'hot-sale' });
            expect(promotions[0].variants[0].previewQuantity).toBe(2);
        });

        it('gives an empty list when no promotion reaches the variant', () => {
            let promotions: any[] | null = null;

            service.getPromotionsForVariant('v1').subscribe(value => (promotions = value));
            http.expectOne(`${base}/promotions/variants/v1`).flush([]);

            expect(promotions).toEqual([]);
        });

        it('lets the error reach the caller (an unknown variant is a 404)', () => {
            let status = 0;

            service.getPromotionsForVariant('nope').subscribe({ error: error => (status = error.status) });
            http.expectOne(`${base}/promotions/variants/nope`).flush('No existe', { status: 404, statusText: 'Not Found' });

            expect(status).toBe(404);
        });
    });

    describe('promotions for the catalog', () => {
        const detail = () => ({ ...backendCampaign(), promotions: [backendPromotion({ id: 'in-campaign', campaignSlug: 'hot-sale' })] });

        it('gathers the independent promotions and those of every current campaign', () => {
            service.loadCatalogPromotions().subscribe();
            answer([backendCampaign()], [backendPromotion({ id: 'independent' })]);
            http.expectOne(`${base}/campaigns/hot-sale`).flush(detail());

            expect(service.catalogPromotions().map(promotion => promotion.id)).toEqual(['independent', 'in-campaign']);
        });

        it('makes no campaign request when there are no campaigns', () => {
            service.loadCatalogPromotions().subscribe();
            answer([], [backendPromotion({ id: 'independent' })]);

            expect(service.catalogPromotions().map(promotion => promotion.id)).toEqual(['independent']);
        });

        it('shares one load among simultaneous callers and reuses it while it is recent', () => {
            service.loadCatalogPromotions().subscribe();
            service.loadCatalogPromotions().subscribe();
            answer([backendCampaign()], []);
            http.expectOne(`${base}/campaigns/hot-sale`).flush(detail());

            service.loadCatalogPromotions().subscribe();

            http.expectNone(`${base}/campaigns`);
            expect(service.catalogPromotions()).toHaveLength(1);
        });

        it('reuses the shared load of the header (no repeated /campaigns or /promotions)', () => {
            service.load().subscribe();
            service.loadCatalogPromotions().subscribe();
            answer([backendCampaign()], []);
            http.expectOne(`${base}/campaigns/hot-sale`).flush(detail());

            expect(service.catalogPromotions()).toHaveLength(1);
        });

        it('shows what it could get when a campaign detail fails, and asks again next time', () => {
            service.loadCatalogPromotions().subscribe();
            answer([backendCampaign()], [backendPromotion({ id: 'independent' })]);
            http.expectOne(`${base}/campaigns/hot-sale`).flush('Falla', { status: 500, statusText: 'Server Error' });

            expect(service.catalogPromotions().map(promotion => promotion.id)).toEqual(['independent']);

            service.loadCatalogPromotions().subscribe();
            http.expectOne(`${base}/campaigns/hot-sale`).flush(detail());

            expect(service.catalogPromotions()).toHaveLength(2);
        });

        it('leaves no promotions (no stale badges) and does not fail when nothing can be loaded', () => {
            service.loadCatalogPromotions().subscribe({ error: () => { throw new Error('no debe fallar'); } });
            answer(new Error('x'), new Error('x'));

            expect(service.catalogPromotions()).toEqual([]);
        });
    });
});
