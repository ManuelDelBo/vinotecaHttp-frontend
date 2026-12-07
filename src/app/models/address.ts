export interface Address {
    externalId: string;
    street: string;
    streetNumber: string;
    floor: string | null;
    apartmentNumber: string | null;
    city: string;
    zipCode: string;
    userExternalId: string;
    /** Nulos en las direcciones guardadas antes de que la ubicación fuera obligatoria. */
    province?: string | null;
    countryCode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    locationConfirmedAt?: string | null;
}

/** Solo se envía a direcciones de Argentina con la ubicación confirmada (el backend aplica la misma regla). */
export function isDeliverable(address: Address): boolean {
    return address.countryCode === 'AR' && address.latitude != null && address.longitude != null
        && !!address.locationConfirmedAt;
}

export interface AddressRequest {
    street: string;
    streetNumber: string;
    floor: string | null;
    apartmentNumber: string | null;
    city: string;
    zipCode: string;
    /** Ausente: el backend conserva lo guardado. Cadena vacía: lo borra. */
    province?: string;
    countryCode?: string;
    /** Viajan juntos y con `locationConfirmed: true`; ausentes, el backend conserva el punto guardado. */
    latitude?: number;
    longitude?: number;
    locationConfirmed?: boolean;
}
