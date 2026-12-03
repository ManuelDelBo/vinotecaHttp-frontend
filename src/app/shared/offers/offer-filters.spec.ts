import { PublicPromotion } from '../../models/offers';
import { emptyListingFilters } from '../listing/listing-state';
import { OFFER_FILTER_KEYS, matchesOfferFilters, offerCost, offerTypeOptions } from './offer-filters';
import { OfferProduct, buildOfferProducts, offerKind } from './offer-products';

const variant = (overrides: Record<string, unknown> = {}) => ({
    variantId: 'v1', productId: 'p1', productName: 'Malbec', attribute: '750 ml', price: 10000,
    previewQuantity: 1, previewOriginalTotal: 10000, previewFinalTotal: 8000, previewDiscount: 2000, ...overrides
});

const promotion = (overrides: Record<string, unknown> = {}): PublicPromotion => ({
    id: 'pr1', name: 'x', type: 'PERCENT_OFF', detail: '20 %', startAt: '', endAt: '', campaignSlug: null, variants: [variant()], ...overrides
}) as PublicPromotion;

const filters = (selections: Record<string, string[]> = {}, minPrice: number | null = null, maxPrice: number | null = null) => ({
    ...emptyListingFilters(OFFER_FILTER_KEYS), selections: { type: [], campaign: [], ...selections }, minPrice, maxPrice
});

describe('offer filters', () => {
    describe('the kind of promotion is kept when building the products', () => {
        it('keeps the type and the campaign of each variant', () => {
            const [product] = buildOfferProducts([promotion({ campaignSlug: 'black-friday' })]);

            expect(product.variants[0].kind).toBe('percent');
            expect(product.variants[0].campaignSlug).toBe('black-friday');
        });

        it('keeps a null campaign for the independent promotions', () => {
            expect(buildOfferProducts([promotion()])[0].variants[0].campaignSlug).toBeNull();
        });

        it.each([
            ['PERCENT_OFF', '20 %', 'percent'],
            ['AMOUNT_OFF', '$2.000', 'amount'],
            ['FIXED_PRICE', 'Precio promocional', 'fixed'],
            ['BUY_X_PAY_Y', '2x1', '2x1'],
            ['BUY_X_PAY_Y', '3x2', '3x2'],
            ['BUY_X_PAY_Y', '3 x 2', '3x2'],
            ['BUY_X_PAY_Y', '4x3', '4x3']
        ])('%s with detail «%s» is %s', (type, detail, expected) => {
            expect(offerKind({ type, detail } as Pick<PublicPromotion, 'type' | 'detail'>)).toBe(expected);
        });

        it('never confuses 2x1 with 3x2, even though the backend uses the same type', () => {
            const products = buildOfferProducts([
                promotion({ type: 'BUY_X_PAY_Y', detail: '2x1', variants: [variant({ variantId: 'v1', productId: 'p1' })] }),
                promotion({ type: 'BUY_X_PAY_Y', detail: '3x2', variants: [variant({ variantId: 'v2', productId: 'p2' })] })
            ]);

            const only = (kind: string) => products.filter(product => matchesOfferFilters(product, filters({ type: [kind] }))).map(product => product.productId);

            expect(only('2x1')).toEqual(['p1']);
            expect(only('3x2')).toEqual(['p2']);
        });
    });

    describe('type options', () => {
        it('always offers the five types, in order, with their names', () => {
            expect(offerTypeOptions([])).toEqual([
                { value: 'percent', label: 'Porcentaje de descuento' },
                { value: '2x1', label: '2x1' },
                { value: '3x2', label: '3x2' },
                { value: 'amount', label: 'Descuento de importe fijo' },
                { value: 'fixed', label: 'Precio especial' }
            ]);
        });

        it('adds another «X por Y» that the backend sends, so nothing is left out', () => {
            const products = buildOfferProducts([promotion({ type: 'BUY_X_PAY_Y', detail: '4x3' })]);

            expect(offerTypeOptions(products).map(option => option.value)).toEqual(['percent', '2x1', '3x2', 'amount', 'fixed', '4x3']);
        });
    });

    describe('effective cost', () => {
        it('is the final total the backend calculated for the units the promotion needs, not a unit price', () => {
            const [product] = buildOfferProducts([promotion({
                type: 'BUY_X_PAY_Y', detail: '2x1', variants: [variant({ previewQuantity: 2, previewOriginalTotal: 20000, previewFinalTotal: 10000, previewDiscount: 10000 })]
            })]);

            expect(offerCost(product)).toBe(10000);
        });

        it('with several promoted variants is the lowest cost («Desde»)', () => {
            const [product] = buildOfferProducts([promotion({
                variants: [variant({ variantId: 'v1', previewFinalTotal: 8000 }), variant({ variantId: 'v2', previewFinalTotal: 5000 }), variant({ variantId: 'v3', previewFinalTotal: 12000 })]
            })]);

            expect(offerCost(product)).toBe(5000);
        });

        it('there is no cost without variants or with an invalid amount', () => {
            expect(offerCost({ productId: 'x', name: 'x', variants: [], badge: '', imageUrl: null })).toBeNull();
            expect(offerCost({ productId: 'x', name: 'x', variants: [{ finalTotal: NaN } as never], badge: '', imageUrl: null })).toBeNull();
        });
    });

    describe('matching', () => {
        const [cheap, dear] = [
            ...buildOfferProducts([promotion({ variants: [variant({ productId: 'cheap', variantId: 'a', previewFinalTotal: 4000 })] })]),
            ...buildOfferProducts([promotion({ type: 'FIXED_PRICE', detail: 'Precio promocional', variants: [variant({ productId: 'dear', variantId: 'b', previewFinalTotal: 9000 })] })])
        ] as OfferProduct[];

        it('lets everything in with no filters', () => {
            expect([cheap, dear].every(product => matchesOfferFilters(product, filters()))).toBe(true);
        });

        it('filters by one type and by several (any of them)', () => {
            expect(matchesOfferFilters(cheap, filters({ type: ['percent'] }))).toBe(true);
            expect(matchesOfferFilters(dear, filters({ type: ['percent'] }))).toBe(false);
            expect(matchesOfferFilters(dear, filters({ type: ['percent', 'fixed'] }))).toBe(true);
        });

        it('filters by the price range on the effective cost, with inclusive limits', () => {
            expect(matchesOfferFilters(cheap, filters({}, 4000, 4000))).toBe(true);
            expect(matchesOfferFilters(dear, filters({}, null, 8999))).toBe(false);
            expect(matchesOfferFilters(dear, filters({}, 5000, null))).toBe(true);
        });

        it('combines type and price', () => {
            expect(matchesOfferFilters(dear, filters({ type: ['fixed'] }, 5000, 10000))).toBe(true);
            expect(matchesOfferFilters(dear, filters({ type: ['fixed'] }, 9500, null))).toBe(false);
            expect(matchesOfferFilters(cheap, filters({ type: ['fixed'] }, 1000, 5000))).toBe(false);
        });
    });
});
