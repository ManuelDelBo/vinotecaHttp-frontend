import {
    PROMOTION_FIELD_LABELS,
    PROMOTION_MAX_AMOUNT,
    PROMOTION_MAX_BUY_QTY,
    amountOffProblem,
    decimalPlaces,
    discountValueProblem,
    fixedPriceProblem,
    moneyProblem,
    parseAmount,
    promotionTypeFields,
    quantitiesProblems,
    typeChangeImpact,
    typeFieldsProblems
} from './promotion-rules';
import { supportsDynamicScopes, needsVariantPrice, PROMOTION_TYPES } from './promotion-labels';

describe('promotion rules', () => {
    describe('promotionTypeFields', () => {
        it('shows only the fields of each type', () => {
            expect(promotionTypeFields('PERCENT_OFF')).toEqual({ discountValue: true, quantities: false, variantPrice: false, dynamicScopes: true });
            expect(promotionTypeFields('AMOUNT_OFF')).toEqual({ discountValue: true, quantities: false, variantPrice: false, dynamicScopes: true });
            expect(promotionTypeFields('FIXED_PRICE')).toEqual({ discountValue: false, quantities: false, variantPrice: true, dynamicScopes: false });
            expect(promotionTypeFields('BUY_X_PAY_Y')).toEqual({ discountValue: false, quantities: true, variantPrice: false, dynamicScopes: true });
        });

        it('shows nothing before a type is chosen', () => {
            expect(promotionTypeFields(null)).toEqual({ discountValue: false, quantities: false, variantPrice: false, dynamicScopes: false });
            expect(promotionTypeFields(undefined).quantities).toBe(false);
        });

        it('agrees with the scope and price helpers that already exist', () => {
            for (const type of PROMOTION_TYPES) {
                expect(promotionTypeFields(type).dynamicScopes).toBe(supportsDynamicScopes(type));
                expect(promotionTypeFields(type).variantPrice).toBe(needsVariantPrice(type));
            }
        });
    });

    describe('numbers', () => {
        it('reads numbers and texts, accepting a decimal comma', () => {
            expect(parseAmount(10)).toBe(10);
            expect(parseAmount(' 12,5 ')).toBe(12.5);
            expect(parseAmount('0.25')).toBe(0.25);
            expect(parseAmount('')).toBeNull();
            expect(parseAmount('   ')).toBeNull();
            expect(parseAmount(null)).toBeNull();
            expect(parseAmount(undefined)).toBeNull();
            expect(parseAmount('abc')).toBeNull();
            expect(parseAmount(NaN)).toBeNull();
            expect(parseAmount(Infinity)).toBeNull();
        });

        it('counts decimals as they were written', () => {
            expect(decimalPlaces(10)).toBe(0);
            expect(decimalPlaces(10.5)).toBe(1);
            expect(decimalPlaces(10.25)).toBe(2);
            expect(decimalPlaces(10.255)).toBe(3);
            expect(decimalPlaces(999999999.99)).toBe(2);
            expect(decimalPlaces(1e-7)).toBe(7);
            expect(decimalPlaces(1.1)).toBe(1);
        });
    });

    describe('moneyProblem', () => {
        it.each([1, 0.01, '15,50', 999999999.99, '20', 99.9])('accepts %s', value => {
            expect(moneyProblem(value, 'el precio')).toBeNull();
        });

        it('asks for the value when it is empty', () => {
            expect(moneyProblem(null, 'el precio promocional')).toBe('Indicá el precio promocional.');
            expect(moneyProblem('', 'el precio promocional')).toBe('Indicá el precio promocional.');
            expect(moneyProblem(undefined, 'el porcentaje')).toBe('Indicá el porcentaje.');
        });

        it('rejects text that is not a number', () => {
            expect(moneyProblem('abc', 'el precio')).toBe('El precio tiene que ser un número.');
        });

        it.each([0, -1, '-5', '0,00'])('rejects %s because it must be greater than 0', value => {
            expect(moneyProblem(value, 'el importe')).toBe('El importe debe ser mayor que 0.');
        });

        it('allows up to 2 decimals', () => {
            expect(moneyProblem(1.005, 'el importe')).toBe('El importe admite hasta 2 decimales.');
            expect(moneyProblem('10,123', 'el importe')).toBe('El importe admite hasta 2 decimales.');
            expect(moneyProblem('10,10', 'el importe')).toBeNull();
        });

        it('has a maximum', () => {
            expect(moneyProblem(PROMOTION_MAX_AMOUNT, 'el importe')).toBeNull();
            expect(moneyProblem(PROMOTION_MAX_AMOUNT + 1, 'el importe')).toBe('El importe es demasiado grande.');
        });
    });

    describe('discountValueProblem', () => {
        it('requires a percentage greater than 0 and at most 100', () => {
            expect(discountValueProblem('PERCENT_OFF', 20)).toBeNull();
            expect(discountValueProblem('PERCENT_OFF', 100)).toBeNull();
            expect(discountValueProblem('PERCENT_OFF', 0.5)).toBeNull();
            expect(discountValueProblem('PERCENT_OFF', 100.01)).toBe('El porcentaje no puede superar 100.');
            expect(discountValueProblem('PERCENT_OFF', 0)).toBe('El porcentaje debe ser mayor que 0.');
            expect(discountValueProblem('PERCENT_OFF', null)).toBe('Indicá el porcentaje.');
            expect(discountValueProblem('PERCENT_OFF', 12.345)).toBe('El porcentaje admite hasta 2 decimales.');
        });

        it('requires an amount per unit greater than 0 (not bounded by 100)', () => {
            expect(discountValueProblem('AMOUNT_OFF', 500)).toBeNull();
            expect(discountValueProblem('AMOUNT_OFF', 100000)).toBeNull();
            expect(discountValueProblem('AMOUNT_OFF', -1)).toBe('El importe a descontar por unidad debe ser mayor que 0.');
            expect(discountValueProblem('AMOUNT_OFF', '')).toBe('Indicá el importe a descontar por unidad.');
        });

        it('does not apply to the types that have no discount value', () => {
            expect(discountValueProblem('FIXED_PRICE', null)).toBeNull();
            expect(discountValueProblem('BUY_X_PAY_Y', 'x')).toBeNull();
            expect(discountValueProblem(null, null)).toBeNull();
        });
    });

    describe('quantitiesProblems', () => {
        it.each([[2, 1], [3, 2], [3, 1], [100, 99], ['2', '1']])('accepts %s x %s', (buy, pay) => {
            expect(quantitiesProblems(buy, pay)).toEqual({ buyQty: null, payQty: null });
        });

        it('asks for both quantities', () => {
            expect(quantitiesProblems(null, null)).toEqual({
                buyQty: 'Indicá cuántas unidades se llevan.',
                payQty: 'Indicá cuántas unidades se pagan.'
            });
            expect(quantitiesProblems('', 1).buyQty).toBe('Indicá cuántas unidades se llevan.');
        });

        it('requires whole numbers', () => {
            expect(quantitiesProblems(2.5, 1).buyQty).toBe('Tiene que ser un número entero.');
            expect(quantitiesProblems(3, 1.5).payQty).toBe('Tiene que ser un número entero.');
        });

        it('takes between 2 and the maximum units', () => {
            expect(quantitiesProblems(1, 1).buyQty).toBe(`Las unidades que se llevan van de 2 a ${PROMOTION_MAX_BUY_QTY}.`);
            expect(quantitiesProblems(PROMOTION_MAX_BUY_QTY + 1, 1).buyQty).toContain('van de 2 a 100');
            expect(quantitiesProblems(0, 1).buyQty).toContain('van de 2 a 100');
        });

        it('pays at least 1 and fewer than it takes', () => {
            expect(quantitiesProblems(3, 0).payQty).toBe('Se paga al menos 1 unidad.');
            expect(quantitiesProblems(3, 3).payQty).toBe('Se pagan menos unidades de las que se llevan (2x1, 3x2).');
            expect(quantitiesProblems(2, 5).payQty).toBe('Se pagan menos unidades de las que se llevan (2x1, 3x2).');
        });

        it('does not compare against a quantity that is itself invalid', () => {
            expect(quantitiesProblems(1, 5)).toEqual({
                buyQty: `Las unidades que se llevan van de 2 a ${PROMOTION_MAX_BUY_QTY}.`,
                payQty: 'Se pagan menos unidades de las que se llevan (2x1, 3x2).'
            });
            expect(quantitiesProblems(null, 5).payQty).toBeNull();
        });
    });

    describe('typeFieldsProblems', () => {
        it('checks only the fields of the chosen type', () => {
            expect(typeFieldsProblems('PERCENT_OFF', { discountValue: 150, buyQty: 1, payQty: 9 }))
                .toEqual({ discountValue: 'El porcentaje no puede superar 100.' });
            expect(typeFieldsProblems('BUY_X_PAY_Y', { discountValue: 'basura', buyQty: 2, payQty: 2 }))
                .toEqual({ payQty: 'Se pagan menos unidades de las que se llevan (2x1, 3x2).' });
            expect(typeFieldsProblems('FIXED_PRICE', { discountValue: -1, buyQty: 0, payQty: 0 })).toEqual({});
        });

        it('is empty when everything is right, and for no type', () => {
            expect(typeFieldsProblems('AMOUNT_OFF', { discountValue: 250 })).toEqual({});
            expect(typeFieldsProblems('BUY_X_PAY_Y', { buyQty: 3, payQty: 2 })).toEqual({});
            expect(typeFieldsProblems(null, {})).toEqual({});
        });

        it('reports every missing field', () => {
            expect(typeFieldsProblems('BUY_X_PAY_Y', {})).toEqual({
                buyQty: 'Indicá cuántas unidades se llevan.',
                payQty: 'Indicá cuántas unidades se pagan.'
            });
            expect(typeFieldsProblems('PERCENT_OFF', {})).toEqual({ discountValue: 'Indicá el porcentaje.' });
        });
    });

    describe('prices against the list price', () => {
        it('requires a fixed price lower than the list price', () => {
            expect(fixedPriceProblem(900, 1000)).toBeNull();
            expect(fixedPriceProblem('999,99', 1000)).toBeNull();
            expect(fixedPriceProblem(1000, 1000)).toBe('Tiene que ser menor que el precio de lista (1000).');
            expect(fixedPriceProblem(1200, 1000)).toBe('Tiene que ser menor que el precio de lista (1000).');
            expect(fixedPriceProblem(null, 1000)).toBe('Indicá el precio promocional.');
            expect(fixedPriceProblem(0, 1000)).toBe('El precio promocional debe ser mayor que 0.');
        });

        it('validates only the format when the list price is not known', () => {
            expect(fixedPriceProblem(5000, null)).toBeNull();
            expect(fixedPriceProblem(5000, undefined)).toBeNull();
        });

        it('requires the discount per unit to be lower than the price', () => {
            expect(amountOffProblem(200, 1000)).toBeNull();
            expect(amountOffProblem(1000, 1000)).toBe('El descuento por unidad tiene que ser menor que el precio de lista (1000).');
            expect(amountOffProblem(1500, 1000)).toContain('menor que el precio de lista');
            expect(amountOffProblem(null, 1000)).toBeNull();
            expect(amountOffProblem(1500, null)).toBeNull();
        });
    });

    describe('typeChangeImpact', () => {
        const contents = (overrides: Partial<{ variants: number; variantsWithFixedPrice: number; dynamicScopes: number }> = {}) =>
            ({ variants: 0, variantsWithFixedPrice: 0, dynamicScopes: 0, ...overrides });

        it('has no consequences when the type does not change or is not known', () => {
            const full = contents({ variants: 3, variantsWithFixedPrice: 3, dynamicScopes: 2 });

            expect(typeChangeImpact('FIXED_PRICE', 'FIXED_PRICE', full)).toEqual({ warnings: [], blocked: null });
            expect(typeChangeImpact(null, 'FIXED_PRICE', full)).toEqual({ warnings: [], blocked: null });
            expect(typeChangeImpact('PERCENT_OFF', undefined, full)).toEqual({ warnings: [], blocked: null });
        });

        it('warns that leaving fixed price deletes the promotional prices', () => {
            const impact = typeChangeImpact('FIXED_PRICE', 'PERCENT_OFF', contents({ variants: 2, variantsWithFixedPrice: 2 }));

            expect(impact.blocked).toBeNull();
            expect(impact.warnings).toEqual(['Al dejar de ser de precio fijo se borran los precios promocionales de 2 variantes.']);
        });

        it('uses the singular for one variant, and says nothing when there are no prices to lose', () => {
            expect(typeChangeImpact('FIXED_PRICE', 'AMOUNT_OFF', contents({ variants: 1, variantsWithFixedPrice: 1 })).warnings[0])
                .toContain('de 1 variante.');
            expect(typeChangeImpact('FIXED_PRICE', 'AMOUNT_OFF', contents({ variants: 4 })).warnings).toEqual([]);
        });

        it('blocks a change to fixed price while there are whole products, categories or brands', () => {
            const impact = typeChangeImpact('PERCENT_OFF', 'FIXED_PRICE', contents({ dynamicScopes: 1 }));

            expect(impact.blocked).toContain('solo admite variantes específicas');
            expect(impact.blocked).toContain('1 producto, categoría o marca completo');
            expect(typeChangeImpact('BUY_X_PAY_Y', 'FIXED_PRICE', contents({ dynamicScopes: 3 })).blocked).toContain('3 productos, categorías o marcas completos');
        });

        it('warns that existing variants will need a promotional price before activating', () => {
            const impact = typeChangeImpact('PERCENT_OFF', 'FIXED_PRICE', contents({ variants: 2 }));

            expect(impact.blocked).toBeNull();
            expect(impact.warnings).toEqual([expect.stringContaining('precio promocional de 2 variantes')]);
            expect(impact.warnings[0]).toContain('no se puede activar');
        });

        it('can both block and warn at once', () => {
            const impact = typeChangeImpact('PERCENT_OFF', 'FIXED_PRICE', contents({ variants: 1, dynamicScopes: 1 }));

            expect(impact.blocked).not.toBeNull();
            expect(impact.warnings).toHaveLength(1);
        });

        it('does not affect changes between types that do not use fixed prices', () => {
            expect(typeChangeImpact('PERCENT_OFF', 'AMOUNT_OFF', contents({ variants: 3, dynamicScopes: 2 })))
                .toEqual({ warnings: [], blocked: null });
            expect(typeChangeImpact('AMOUNT_OFF', 'BUY_X_PAY_Y', contents({ variants: 3, dynamicScopes: 2 })))
                .toEqual({ warnings: [], blocked: null });
        });
    });

    it('names every backend field for the validation messages', () => {
        for (const field of ['name', 'type', 'discountValue', 'buyQty', 'payQty', 'startAt', 'endAt', 'campaignId', 'fixedPrice']) {
            expect(PROMOTION_FIELD_LABELS[field]).toBeTruthy();
        }
    });
});
