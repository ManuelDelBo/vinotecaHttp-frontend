/** Contrato de `GET /api/geocoding/autocomplete`, `/search` y `/reverse`. Puede faltar cualquier dato salvo las coordenadas. */
export interface GeocodingResult {
    formatted: string | null;
    street: string | null;
    streetNumber: string | null;
    city: string | null;
    province: string | null;
    zipCode: string | null;
    countryCode: string | null;
    latitude: number;
    longitude: number;
    /** Tipo de resultado: building, amenity, street, city... */
    precision: string | null;
}

export interface GeocodingResponse {
    results: GeocodingResult[];
    /** Texto que hay que mostrar junto a los resultados. */
    attribution: string;
}
