import { apiErrorMessage, invalidFields } from './api-error';

describe('apiErrorMessage', () => {
    const fallback = 'No se pudo guardar.';
    const labels = { price: 'precio de venta', stock: 'stock' };

    it('returns the backend text when the body is a plain message', () => {
        const error = { status: 409, error: 'Product variant already exists' };

        expect(apiErrorMessage(error, fallback)).toBe('Product variant already exists');
    });

    it('lists the rejected fields when the backend returns a validation map', () => {
        const error = {
            status: 400,
            error: { price: 'Price must be positive', stock: 'Stock cannot be negative' }
        };

        expect(apiErrorMessage(error, fallback, labels))
            .toBe('Revisá los siguientes datos: precio de venta, stock.');
    });

    it('uses the field name when it has no label', () => {
        const error = { status: 400, error: { attribute: 'Attribute is required' } };

        expect(apiErrorMessage(error, fallback, labels))
            .toBe('Revisá los siguientes datos: attribute.');
    });

    it('does not treat the generic Spring error body as a validation map', () => {
        const error = {
            status: 400,
            error: { timestamp: '2026-01-01', status: 400, error: 'Bad Request', path: '/api' }
        };

        expect(invalidFields(error)).toEqual([]);
        expect(apiErrorMessage(error, fallback)).toBe(fallback);
    });

    it('uses the message property of an error object when present', () => {
        const error = { status: 500, error: { message: 'Detalle' } };

        expect(apiErrorMessage(error, fallback)).toBe('Detalle');
    });

    it('falls back when there is no usable body', () => {
        expect(apiErrorMessage({ status: 0, error: null }, fallback)).toBe(fallback);
        expect(apiErrorMessage(undefined, fallback)).toBe(fallback);
        expect(apiErrorMessage({ status: 500, error: '   ' }, fallback)).toBe(fallback);
    });
});
