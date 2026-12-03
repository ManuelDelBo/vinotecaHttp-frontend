import { PublicPromotion } from '../../models/offers';
import { discountLabel } from './discount-label';
import { offersByVariant } from './variant-offers';

describe('discountLabel (cart and product detail share it)', () => {
    it('has no label without a discount', () => {
        expect(discountLabel({ priceSource: 'RETAIL', discountAmount: 0 })).toBeNull();
        expect(discountLabel({ priceSource: 'PROMOTION', promotionDetail: '2x1', discountAmount: null })).toBeNull();
    });

    it('names quantity promotions after their benefit', () => {
        expect(discountLabel({ priceSource: 'PROMOTION', promotionDetail: '2x1', discountAmount: 10 })).toBe('Promoción 2x1');
        expect(discountLabel({ priceSource: 'PROMOTION', promotionDetail: '3 x 2', discountAmount: 10 })).toBe('Promoción 3x2');
    });

    it('calls every other promotion a simple discount, never by its internal name or technical detail', () => {
        for (const detail of ['20 %', '$ 5000 menos por unidad', 'Precio promocional', null]) {
            expect(discountLabel({ priceSource: 'PROMOTION', promotionDetail: detail, discountAmount: 10 })).toBe('Descuento aplicado');
        }
    });

    it('keeps the wholesale price as such', () => {
        expect(discountLabel({ priceSource: 'WHOLESALE', discountAmount: 10 })).toBe('Precio mayorista');
    });
});

describe('offersByVariant', () => {
    const promo = (id: string, detail: string, discount: number, type: PublicPromotion['type'] = 'PERCENT_OFF'): PublicPromotion => ({
        id, name: 'interna', type, detail, startAt: '', endAt: '2026-12-07T23:59:00', campaignSlug: null,
        variants: [{
            variantId: 'v1', productId: 'p1', productName: 'Malbec', attribute: '750 ml', price: 10000, previewQuantity: 1,
            previewOriginalTotal: 10000, previewFinalTotal: 10000 - discount, previewDiscount: discount
        }]
    });

    it('gives each reached variant its badge and the end of its validity; the others get nothing', () => {
        const offers = offersByVariant([promo('a', '20 %', 2000)]);

        expect(offers.get('v1')).toEqual({ badge: '20% OFF', endAt: '2026-12-07T23:59:00' });
        expect(offers.get('v2')).toBeUndefined();
    });

    it('keeps the promotion with the greatest saving when two reach the same variant', () => {
        const offers = offersByVariant([promo('a', '10 %', 1000), promo('b', 'Precio promocional', 3000, 'FIXED_PRICE')]);

        expect(offers.get('v1')?.badge).toBe('Precio especial');
    });
});
