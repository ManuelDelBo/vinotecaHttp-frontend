import { discountPercent } from './offer-format';

describe('discountPercent', () => {
    it('expresses the saving of a preview as a whole percentage', () => {
        expect(discountPercent(10000, 2000)).toBe(20);
        expect(discountPercent(20000, 10000)).toBe(50);
        expect(discountPercent(30000, 10000)).toBe(33);
    });

    it('never rounds a real discount down to zero', () => {
        expect(discountPercent(100000, 1)).toBe(1);
    });

    it('never goes over 100', () => {
        expect(discountPercent(100, 150)).toBe(100);
    });

    it.each([[0, 10], [-5, 10], [10000, 0], [10000, -1], [NaN, 5], [5, NaN]])('gives null without a discount to show (%s, %s)', (original, discount) => {
        expect(discountPercent(original, discount)).toBeNull();
    });
});
