import { PublicPromotion, PublicPromotionVariant } from '../../models/offers';
import { buildOfferProducts, formatOfferPrice, offerBadge } from './offer-products';

const variant = (overrides: Partial<PublicPromotionVariant> = {}): PublicPromotionVariant => ({
    variantId: 'v1', productId: 'p1', productName: 'Malbec Reserva', attribute: '750 ml', price: 10000,
    previewQuantity: 1, previewOriginalTotal: 10000, previewFinalTotal: 8000, previewDiscount: 2000, ...overrides
});

const promotion = (overrides: Partial<PublicPromotion> = {}): PublicPromotion => ({
    id: 'pr1', name: 'Nombre interno', type: 'PERCENT_OFF', detail: '20 %', startAt: '2026-12-01T00:00:00',
    endAt: '2026-12-31T23:59:00', campaignSlug: null, variants: [variant()], ...overrides
});

describe('formatOfferPrice', () => {
    it('shows whole amounts without decimals and thousands separators', () => {
        expect(formatOfferPrice(10000)).toBe('$10.000');
        expect(formatOfferPrice(500)).toBe('$500');
        expect(formatOfferPrice(1234567)).toBe('$1.234.567');
    });

    it('keeps the cents when there are any, so no amount is rounded away', () => {
        expect(formatOfferPrice(7000.5)).toBe('$7.000,50');
        expect(formatOfferPrice(99.99)).toBe('$99,99');
    });

    it('does not break with a value that is not a number', () => {
        expect(formatOfferPrice(NaN)).toBe('$0');
    });
});

describe('offerBadge', () => {
    it('shows a percentage as «20% OFF», taking it from the text of the backend', () => {
        expect(offerBadge(promotion(), variant())).toBe('20% OFF');
        expect(offerBadge(promotion({ detail: '12.5 %' }), variant())).toBe('12.5% OFF');
    });

    it('shows a buy-and-pay promotion as the backend names it, without explaining it', () => {
        expect(offerBadge(promotion({ type: 'BUY_X_PAY_Y', detail: '2x1' }), variant({ previewQuantity: 2 }))).toBe('2x1');
        expect(offerBadge(promotion({ type: 'BUY_X_PAY_Y', detail: '3x2' }), variant({ previewQuantity: 3 }))).toBe('3x2');
    });

    it('shows the amount off per unit using the saving of the one-unit preview', () => {
        expect(offerBadge(promotion({ type: 'AMOUNT_OFF', detail: '$ 2000 menos por unidad' }), variant({ previewDiscount: 2000 }))).toBe('$2.000 OFF');
        expect(offerBadge(promotion({ type: 'AMOUNT_OFF', detail: '$ 5000 menos por unidad' }), variant({ previewDiscount: 5000 }))).toBe('$5.000 OFF');
    });

    it('does not invent an amount when the preview has no saving for one unit', () => {
        expect(offerBadge(promotion({ type: 'AMOUNT_OFF' }), variant({ previewQuantity: 2, previewDiscount: 4000 }))).toBe('Descuento');
        expect(offerBadge(promotion({ type: 'AMOUNT_OFF' }), variant({ previewDiscount: 0 }))).toBe('Descuento');
    });

    it('labels a fixed price without making up a percentage', () => {
        expect(offerBadge(promotion({ type: 'FIXED_PRICE', detail: 'Precio promocional' }), variant())).toBe('Precio especial');
    });

    it('never shows the internal name of the promotion', () => {
        for (const type of ['PERCENT_OFF', 'AMOUNT_OFF', 'FIXED_PRICE', 'BUY_X_PAY_Y'] as const) {
            expect(offerBadge(promotion({ type, name: 'descuento vino sin ventas' }), variant())).not.toContain('descuento vino sin ventas');
        }
    });
});

describe('buildOfferProducts', () => {
    it('makes one card per product, in the order the backend gave them', () => {
        const products = buildOfferProducts([
            promotion({ variants: [variant({ productId: 'a', productName: 'Alfa' }), variant({ variantId: 'v2', productId: 'b', productName: 'Beta' })] }),
            promotion({ id: 'pr2', variants: [variant({ variantId: 'v3', productId: 'c', productName: 'Gamma' })] })
        ]);

        expect(products.map(product => product.name)).toEqual(['Alfa', 'Beta', 'Gamma']);
        expect(products.map(product => product.productId)).toEqual(['a', 'b', 'c']);
        expect(products.every(product => product.imageUrl === null)).toBe(true);
    });

    it('keeps every promoted variant of a product inside its single card', () => {
        const [product, ...rest] = buildOfferProducts([promotion({ variants: [
            variant({ variantId: 'v1', attribute: '750 ml' }),
            variant({ variantId: 'v2', attribute: '1 L', price: 15000, previewOriginalTotal: 15000, previewFinalTotal: 12000, previewDiscount: 3000 })
        ] })]);

        expect(rest).toHaveLength(0);
        expect(product.variants.map(view => view.attribute)).toEqual(['750 ml', '1 L']);
    });

    it('carries the amounts of the backend untouched', () => {
        const [product] = buildOfferProducts([promotion({ variants: [variant({ previewQuantity: 2, previewOriginalTotal: 777, previewFinalTotal: 111, previewDiscount: 666 })] })]);

        expect(product.variants[0]).toMatchObject({ price: 10000, quantity: 2, originalTotal: 777, finalTotal: 111, hasSaving: true });
    });

    it('marks no saving when the backend informs none (so no strike-through is drawn)', () => {
        const [product] = buildOfferProducts([promotion({ variants: [variant({ previewFinalTotal: 10000, previewDiscount: 0 })] })]);

        expect(product.variants[0].hasSaving).toBe(false);
        expect(product.variants[0].percent).toBeNull();
    });

    it('does not repeat a variant reached by two promotions: it keeps the one with the larger saving', () => {
        const [product] = buildOfferProducts([
            promotion({ id: 'a', detail: '10 %', variants: [variant({ previewFinalTotal: 9000, previewDiscount: 1000 })] }),
            promotion({ id: 'b', detail: '30 %', variants: [variant({ previewFinalTotal: 7000, previewDiscount: 3000 })] })
        ]);

        expect(product.variants).toHaveLength(1);
        expect(product.variants[0].badge).toBe('30% OFF');
        expect(product.variants[0].finalTotal).toBe(7000);
    });

    it('keeps the first one when two promotions save the same', () => {
        const [product] = buildOfferProducts([
            promotion({ id: 'a', detail: '20 %' }),
            promotion({ id: 'b', type: 'FIXED_PRICE', detail: 'Precio promocional' })
        ]);

        expect(product.variants[0].badge).toBe('20% OFF');
    });

    it('highlights on the card the benefit of the variant with the larger saving', () => {
        const [product] = buildOfferProducts([
            promotion({ id: 'a', detail: '10 %', variants: [variant({ variantId: 'v1', previewFinalTotal: 9000, previewDiscount: 1000 })] }),
            promotion({ id: 'b', detail: '40 %', variants: [variant({ variantId: 'v2', attribute: '1 L', previewFinalTotal: 6000, previewDiscount: 4000 })] })
        ]);

        expect(product.badge).toBe('40% OFF');
        expect(product.variants.map(view => view.badge)).toEqual(['10% OFF', '40% OFF']);
    });

    it('gives nothing for no promotions or for promotions without variants', () => {
        expect(buildOfferProducts([])).toEqual([]);
        expect(buildOfferProducts([promotion({ variants: [] })])).toEqual([]);
    });

    it('never carries the internal name of a promotion', () => {
        const products = buildOfferProducts([promotion({ name: 'descuento vino sin ventas' })]);

        expect(JSON.stringify(products)).not.toContain('descuento vino sin ventas');
    });
});
