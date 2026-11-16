import {
    MAX_PRICE,
    MAX_UNITS,
    VARIANT_ATTRIBUTE_MAX_LENGTH,
    VariantInput,
    validateVariantInput
} from './variant-rules';

// Los mismos casos borde que ProductVariantControllerValidationTest en el backend.
describe('validateVariantInput', () => {
    const valid: VariantInput = {
        attribute: '750 ml',
        price: 1500.5,
        stock: 10,
        wholesalePrice: 1200,
        wholesaleMinQty: 6
    };

    const errorFor = (changes: Partial<VariantInput>) =>
        validateVariantInput({ ...valid, ...changes });

    it('accepts a valid variant', () => {
        expect(validateVariantInput(valid)).toBe('');
    });

    it('accepts a variant without wholesale configuration', () => {
        expect(errorFor({ wholesalePrice: null, wholesaleMinQty: null })).toBe('');
    });

    it('accepts stock zero and the maximum allowed values', () => {
        expect(errorFor({ stock: 0 })).toBe('');
        expect(errorFor({ stock: MAX_UNITS })).toBe('');
        expect(errorFor({ price: MAX_PRICE, wholesalePrice: null, wholesaleMinQty: null })).toBe('');
    });

    it('rejects an empty or blank attribute', () => {
        expect(errorFor({ attribute: '' })).toContain('atributo');
        expect(errorFor({ attribute: '   ' })).toContain('atributo');
    });

    it('rejects an attribute longer than the backend limit', () => {
        expect(errorFor({ attribute: 'a'.repeat(VARIANT_ATTRIBUTE_MAX_LENGTH) })).toBe('');
        expect(errorFor({ attribute: 'a'.repeat(VARIANT_ATTRIBUTE_MAX_LENGTH + 1) })).toContain('255');
    });

    it.each([null, undefined, '', 0, -5])('rejects price %s', price => {
        expect(errorFor({ price: price as any })).toContain('precio de venta');
    });

    it('rejects a price with more than two decimals or out of range', () => {
        expect(errorFor({ price: 10.999 })).toContain('2 decimales');
        expect(errorFor({ price: 100_000_000 })).toContain('8 dígitos');
        expect(errorFor({ price: 10.07, wholesalePrice: null, wholesaleMinQty: null })).toBe('');
    });

    it.each([null, undefined, '', -1, 1.5])('rejects stock %s', stock => {
        expect(errorFor({ stock: stock as any })).toContain('stock');
    });

    it('rejects stock above the maximum', () => {
        expect(errorFor({ stock: MAX_UNITS + 1 })).toContain('stock');
    });

    it('requires wholesale price and minimum quantity together', () => {
        expect(errorFor({ wholesalePrice: 1200, wholesaleMinQty: null })).toContain('juntos');
        expect(errorFor({ wholesalePrice: null, wholesaleMinQty: 6 })).toContain('juntos');
    });

    it('rejects a non-positive wholesale price', () => {
        expect(errorFor({ wholesalePrice: 0 })).toContain('precio mayorista');
        expect(errorFor({ wholesalePrice: -1 })).toContain('precio mayorista');
    });

    it('rejects a wholesale minimum quantity that is not an integer of at least 1', () => {
        expect(errorFor({ wholesaleMinQty: 0 })).toContain('cantidad mínima');
        expect(errorFor({ wholesaleMinQty: 2.5 })).toContain('cantidad mínima');
        expect(errorFor({ wholesaleMinQty: MAX_UNITS + 1 })).toContain('cantidad mínima');
    });

    it('rejects a wholesale price that is not lower than the regular price', () => {
        expect(errorFor({ wholesalePrice: 1500.5 })).toContain('menor');
        expect(errorFor({ wholesalePrice: 2000 })).toContain('menor');
    });

    it('accepts numeric values that arrive as strings', () => {
        expect(errorFor({ price: '1500.50', stock: '10' })).toBe('');
    });
});
