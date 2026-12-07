export interface Address {
    externalId: string;
    street: string;
    streetNumber: string;
    floor: string | null;
    apartmentNumber: string | null;
    city: string;
    zipCode: string;
    userExternalId: string;
    /** Datos geográficos opcionales (nulos en las direcciones sin ubicación). */
    province?: string | null;
    countryCode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    locationConfirmedAt?: string | null;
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
    /** Solo viajan juntos y con `locationConfirmed: true`; `false` sin coordenadas quita el punto. */
    latitude?: number;
    longitude?: number;
    locationConfirmed?: boolean;
}
