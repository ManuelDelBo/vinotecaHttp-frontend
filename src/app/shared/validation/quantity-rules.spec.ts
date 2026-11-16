import { validateItemQuantity } from './quantity-rules';

// Los mismos casos que CartControllerValidationTest en el backend.
describe('validateItemQuantity', () => {
    it('accepts integers of at least 1', () => {
        expect(validateItemQuantity(1)).toBe('');
        expect(validateItemQuantity(25)).toBe('');
        expect(validateItemQuantity('3')).toBe('');
    });

    it.each([-3, -1, 0, '-3', '0'])('rejects %s because the minimum is 1', value => {
        expect(validateItemQuantity(value)).toBe('La cantidad mínima es 1.');
    });

    it.each([2.5, '2.5', 1.01])('rejects the decimal %s instead of truncating it', value => {
        expect(validateItemQuantity(value)).toBe('La cantidad debe ser un número entero.');
    });

    it.each([null, undefined, ''])('asks for a quantity when the field is empty (%s)', value => {
        expect(validateItemQuantity(value)).toBe('Ingresá una cantidad.');
    });

    it('rejects text that is not a number', () => {
        expect(validateItemQuantity('abc')).toBe('La cantidad debe ser un número.');
    });

    it('rejects more units than the available stock', () => {
        expect(validateItemQuantity(5, 5)).toBe('');
        expect(validateItemQuantity(6, 5)).toBe('Solo hay 5 unidad(es) disponibles.');
        expect(validateItemQuantity(1, 0)).toBe('No hay unidades disponibles.');
    });

    it('does not limit the quantity when the stock is unknown', () => {
        expect(validateItemQuantity(999)).toBe('');
        expect(validateItemQuantity(999, null)).toBe('');
    });
});
