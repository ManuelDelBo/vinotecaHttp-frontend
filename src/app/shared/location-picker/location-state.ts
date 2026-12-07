/**
 * Reglas de la ubicación de un domicilio en el formulario. Un punto solo viaja como confirmado si la persona tocó
 * «Confirmar ubicación», y esa confirmación vale para el texto de domicilio que tenía en ese momento (las mismas
 * comparaciones que hace el backend: calle, altura, ciudad, código postal, provincia y país; mayúsculas y espacios no
 * cuentan; piso y departamento no intervienen).
 */
export interface GeoPoint {
    latitude: number;
    longitude: number;
}

export interface LocationFields {
    street?: string | null;
    streetNumber?: string | null;
    city?: string | null;
    zipCode?: string | null;
    province?: string | null;
    countryCode?: string | null;
}

export interface LocationState {
    point: GeoPoint | null;
    /** Texto del domicilio al confirmar; null = punto sin confirmar. */
    confirmedFor: string | null;
    /** true si el punto confirmado es el que ya estaba guardado (no hace falta volver a enviarlo). */
    fromServer: boolean;
    /** El punto guardado del domicilio que se edita, si tenía. */
    stored: { point: GeoPoint; signature: string } | null;
}

export type LocationStatus = 'none' | 'pending' | 'confirmed' | 'stale';

export interface LocationPayload {
    latitude?: number;
    longitude?: number;
    locationConfirmed?: boolean;
}

export function signature(fields: LocationFields): string {
    return [fields.street, fields.streetNumber, fields.city, fields.zipCode, fields.province, fields.countryCode]
        .map(value => (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase())
        .join('|');
}

export function toPoint(latitude: number, longitude: number): GeoPoint {
    const round = (value: number) => Math.round(value * 1e6) / 1e6;

    return { latitude: round(latitude), longitude: round(longitude) };
}

export function initialLocation(address: (LocationFields & { latitude?: number | null; longitude?: number | null }) | null): LocationState {
    if (address?.latitude == null || address.longitude == null) {
        return { point: null, confirmedFor: null, fromServer: false, stored: null };
    }

    const point = toPoint(address.latitude, address.longitude);
    const stored = { point, signature: signature(address) };

    return { point, confirmedFor: stored.signature, fromServer: true, stored };
}

/** Elegir una sugerencia, arrastrar o tocar el mapa: siempre queda sin confirmar. */
export function choosePoint(state: LocationState, point: GeoPoint): LocationState {
    return { ...state, point, confirmedFor: null, fromServer: false };
}

export function confirmPoint(state: LocationState, current: string): LocationState {
    return state.point ? { ...state, confirmedFor: current, fromServer: false } : state;
}

export function removePoint(state: LocationState): LocationState {
    return { ...state, point: null, confirmedFor: null, fromServer: false };
}

/** Descarta el punto elegido y vuelve al guardado (o a ninguno). */
export function discardChange(state: LocationState): LocationState {
    return state.stored
        ? { ...state, point: state.stored.point, confirmedFor: state.stored.signature, fromServer: true }
        : removePoint(state);
}

export function locationStatus(state: LocationState, current: string): LocationStatus {
    if (!state.point) {
        return 'none';
    }

    if (state.confirmedFor === null) {
        return 'pending';
    }

    return state.confirmedFor === current ? 'confirmed' : 'stale';
}

/** Hay un cambio de ubicación hecho por la persona que todavía no está confirmado: no se guarda sin resolverlo. */
export function needsConfirmation(state: LocationState, current: string): boolean {
    const status = locationStatus(state, current);

    return status === 'pending' || (status === 'stale' && !state.fromServer);
}

/** Campos geográficos del pedido. Vacío = el backend conserva (o invalida, si cambió el domicilio) lo guardado. */
export function locationPayload(state: LocationState, current: string): LocationPayload {
    if (!state.point) {
        return state.stored ? { locationConfirmed: false } : {};
    }

    if (locationStatus(state, current) === 'confirmed' && !state.fromServer) {
        return { latitude: state.point.latitude, longitude: state.point.longitude, locationConfirmed: true };
    }

    return {};
}
