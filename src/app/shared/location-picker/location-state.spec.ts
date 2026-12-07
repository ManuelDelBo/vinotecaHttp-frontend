import {
    choosePoint, confirmPoint, discardChange, initialLocation, locationPayload, locationStatus, needsConfirmation,
    removePoint, signature, toPoint
} from './location-state';

const text = { street: 'Colón', streetNumber: '1000', city: 'Mar del Plata', zipCode: '7600', province: 'Buenos Aires', countryCode: 'AR' };
const saved = { ...text, latitude: -38.0055, longitude: -57.5426 };
const current = signature(text);
const changed = signature({ ...text, streetNumber: '1001' });
const point = toPoint(-38.1, -57.6);

describe('location rules', () => {
    it('ignores capital letters and extra spaces in the address text, like the backend', () => {
        expect(signature({ ...text, street: '  COLÓN ', city: 'mar   del plata' })).toBe(current);
        expect(changed).not.toBe(current);
    });

    it('rounds coordinates to six decimals', () => {
        expect(toPoint(-38.00554449, -57.54260051)).toEqual({ latitude: -38.005544, longitude: -57.542601 });
    });

    it('starts without a point, and never sends anything for it', () => {
        const state = initialLocation(null);

        expect(locationStatus(state, current)).toBe('none');
        expect(locationPayload(state, current)).toEqual({});
        expect(needsConfirmation(state, current)).toBe(false);
    });

    it('a chosen point is pending: it is not sent and has to be resolved before saving', () => {
        const state = choosePoint(initialLocation(null), point);

        expect(locationStatus(state, current)).toBe('pending');
        expect(needsConfirmation(state, current)).toBe(true);
        expect(locationPayload(state, current)).toEqual({});
    });

    it('only an explicit confirmation sends the point', () => {
        const state = confirmPoint(choosePoint(initialLocation(null), point), current);

        expect(locationStatus(state, current)).toBe('confirmed');
        expect(locationPayload(state, current)).toEqual({ latitude: -38.1, longitude: -57.6, locationConfirmed: true });
    });

    it('confirming without a point does nothing', () => {
        expect(confirmPoint(initialLocation(null), current).point).toBeNull();
    });

    it('a stored point is confirmed and is not sent again', () => {
        const state = initialLocation(saved);

        expect(locationStatus(state, current)).toBe('confirmed');
        expect(locationPayload(state, current)).toEqual({});
    });

    it('changing the address makes a stored point stale: saving omits it so the backend removes it', () => {
        const state = initialLocation(saved);

        expect(locationStatus(state, changed)).toBe('stale');
        expect(needsConfirmation(state, changed)).toBe(false);
        expect(locationPayload(state, changed)).toEqual({});
        expect(locationPayload(confirmPoint(state, changed), changed)).toEqual(
            { latitude: -38.0055, longitude: -57.5426, locationConfirmed: true });
    });

    it('changing the address after confirming a new point asks to confirm again', () => {
        const state = confirmPoint(choosePoint(initialLocation(saved), point), current);

        expect(locationStatus(state, changed)).toBe('stale');
        expect(needsConfirmation(state, changed)).toBe(true);
        expect(locationPayload(state, changed)).toEqual({});
    });

    it('removing a stored point says so; removing a new one sends nothing', () => {
        expect(locationPayload(removePoint(initialLocation(saved)), current)).toEqual({ locationConfirmed: false });
        expect(locationPayload(removePoint(choosePoint(initialLocation(null), point)), current)).toEqual({});
    });

    it('a change can be discarded to return to the stored point', () => {
        const state = discardChange(choosePoint(initialLocation(saved), point));

        expect(state.point).toEqual({ latitude: -38.0055, longitude: -57.5426 });
        expect(locationStatus(state, current)).toBe('confirmed');
        expect(discardChange(choosePoint(initialLocation(null), point)).point).toBeNull();
    });
});
