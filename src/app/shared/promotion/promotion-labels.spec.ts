import { Promotion } from '../../models/promotion';
import {
    formatMoney,
    needsVariantPrice,
    promotionConditions,
    promotionEffectiveState,
    scopeSummary,
    supportsDynamicScopes
} from './promotion-labels';

type Info = Pick<Promotion, 'status' | 'campaignId' | 'scopes' | 'variants'>;

const variant = (participating = true) => ({
    variantId: 'v', productId: 'p', productName: 'Malbec', attribute: '750 ml', price: 100, fixedPrice: null, participating
});

const scope = (type: 'PRODUCT' | 'CATEGORY' | 'BRAND') => ({ type, targetId: 't', targetName: 'x' });

const promotion = (overrides: Partial<Info> = {}): Info => ({
    status: 'ACTIVE', campaignId: null, scopes: [], variants: [variant()], ...overrides
});

describe('promotion labels and effective state', () => {
    describe('promotionEffectiveState', () => {
        it('applies an independent promotion that is current', () => {
            expect(promotionEffectiveState(promotion())).toMatchObject({ code: 'APPLYING', applies: true, reason: null });
        });

        it.each([
            ['INACTIVE', 'INACTIVE'],
            ['SCHEDULED', 'SCHEDULED'],
            ['EXPIRED', 'EXPIRED']
        ] as const)('does not apply a %s promotion, whatever its campaign', (status, code) => {
            const result = promotionEffectiveState(promotion({ status, campaignId: 'c' }), { name: 'Hot Sale', status: 'ACTIVE' });

            expect(result).toMatchObject({ code, applies: false });
        });

        it('applies a campaign promotion when the campaign is published and current', () => {
            const result = promotionEffectiveState(promotion({ campaignId: 'c' }), { name: 'Hot Sale', status: 'ACTIVE' });

            expect(result).toMatchObject({ code: 'APPLYING', applies: true });
        });

        it.each([
            ['INACTIVE', 'no está publicada'],
            ['SCHEDULED', 'todavía no empezó'],
            ['EXPIRED', 'ya terminó']
        ] as const)('tells an active promotion apart from one that applies: campaign %s', (status, reason) => {
            const result = promotionEffectiveState(promotion({ campaignId: 'c' }), { name: 'Hot Sale', status });

            expect(result.code).toBe('NOT_APPLYING');
            expect(result.applies).toBe(false);
            expect(result.reason).toContain('Hot Sale');
            expect(result.reason).toContain(reason);
        });

        it('does not guess when the campaign of the promotion is not loaded', () => {
            expect(promotionEffectiveState(promotion({ campaignId: 'c' }))).toMatchObject({ code: 'UNKNOWN', applies: null });
            expect(promotionEffectiveState(promotion({ campaignId: 'c' }), null).code).toBe('UNKNOWN');
        });

        it('does not apply a promotion whose only variants are inactive', () => {
            const result = promotionEffectiveState(promotion({ variants: [variant(false), variant(false)] }));

            expect(result.code).toBe('NOT_APPLYING');
            expect(result.reason).toContain('variantes');
        });

        it('keeps applying when at least one variant is active', () => {
            expect(promotionEffectiveState(promotion({ variants: [variant(false), variant(true)] })).code).toBe('APPLYING');
        });

        it('cannot count what a dynamic scope reaches, so it does not block the state', () => {
            expect(promotionEffectiveState(promotion({ variants: [], scopes: [scope('CATEGORY')] })).code).toBe('APPLYING');
        });

        it('does not apply a promotion with nothing associated', () => {
            expect(promotionEffectiveState(promotion({ variants: [], scopes: [] })).code).toBe('NOT_APPLYING');
        });

        it('always has a label', () => {
            expect(promotionEffectiveState(promotion()).label).toBe('Aplicándose');
            expect(promotionEffectiveState(promotion({ status: 'INACTIVE' })).label).toBe('Inactiva');
        });
    });

    describe('scope rules', () => {
        it('FIXED_PRICE only admits point variants and needs a price on each', () => {
            expect(supportsDynamicScopes('FIXED_PRICE')).toBe(false);
            expect(needsVariantPrice('FIXED_PRICE')).toBe(true);
        });

        it.each(['PERCENT_OFF', 'AMOUNT_OFF', 'BUY_X_PAY_Y'] as const)('%s admits dynamic scopes and no variant price', type => {
            expect(supportsDynamicScopes(type)).toBe(true);
            expect(needsVariantPrice(type)).toBe(false);
        });
    });

    describe('scopeSummary', () => {
        it('lists what is associated with the right plural', () => {
            expect(scopeSummary({ variants: [variant(), variant()], scopes: [scope('PRODUCT'), scope('CATEGORY'), scope('BRAND'), scope('BRAND')] }))
                .toBe('2 variantes · 1 producto · 1 categoría · 2 marcas');
            expect(scopeSummary({ variants: [variant()], scopes: [] })).toBe('1 variante');
            expect(scopeSummary({ variants: [], scopes: [] })).toBe('');
        });
    });

    describe('promotionConditions', () => {
        it('explains each type', () => {
            expect(promotionConditions({ type: 'PERCENT_OFF', discountValue: 20, buyQty: null, payQty: null }))
                .toBe('20 % de descuento sobre el precio de lista de cada unidad.');
            expect(promotionConditions({ type: 'AMOUNT_OFF', discountValue: 1500, buyQty: null, payQty: null }))
                .toBe('$ 1.500,00 de descuento por cada unidad.');
            expect(promotionConditions({ type: 'FIXED_PRICE', discountValue: null, buyQty: null, payQty: null }))
                .toBe('Cada variante se vende a su precio promocional.');
            expect(promotionConditions({ type: 'BUY_X_PAY_Y', discountValue: null, buyQty: 3, payQty: 2 }))
                .toBe('Llevando 3 unidades de la misma variante se pagan 2.');
        });

        it('does not break with missing values', () => {
            expect(promotionConditions({ type: 'PERCENT_OFF', discountValue: null, buyQty: null, payQty: null })).toContain('? %');
            expect(promotionConditions({ type: 'BUY_X_PAY_Y', discountValue: null, buyQty: null, payQty: null })).toContain('Llevando ? unidades');
        });
    });

    describe('formatMoney', () => {
        it('uses the Argentine format', () => {
            expect(formatMoney(1234.5)).toBe('$ 1.234,50');
            expect(formatMoney('10')).toBe('$ 10,00');
            expect(formatMoney(null)).toBe('$ 0,00');
        });
    });
});
