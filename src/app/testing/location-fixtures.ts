import * as L from 'leaflet';
import { DebugElement } from '@angular/core';
import { By } from '@angular/platform-browser';

import { GeocodingResult } from '../models/geocoding';
import { Leaflet, LeafletLoader } from '../shared/location-picker/leaflet-loader';
import { LocationMap } from '../shared/location-picker/location-map';

/** Leaflet real (sin red: jsdom no descarga las imágenes del mapa), disponible sin esperar la descarga diferida. */
export const leafletProvider = {
    provide: LeafletLoader,
    useValue: { load: () => Promise.resolve(((L as unknown as { default?: Leaflet }).default ?? L) as Leaflet) }
};

export const geocodingResult = (changes: Partial<GeocodingResult> = {}): GeocodingResult => ({
    formatted: 'Avenida Colón 1000, Mar del Plata',
    street: 'Avenida Colón',
    streetNumber: '1000',
    city: 'Mar del Plata',
    province: 'Buenos Aires',
    zipCode: 'B7600',
    countryCode: 'AR',
    latitude: -38.011045,
    longitude: -57.535133,
    precision: 'building',
    ...changes
});

/** El mapa que está en pantalla, para simular toques y arrastres. */
export function mapOf(root: DebugElement): LocationMap {
    return root.query(By.directive(LocationMap)).componentInstance as LocationMap;
}

export function tapMap(map: LocationMap, latitude: number, longitude: number): void {
    map.map!.fire('click', { latlng: L.latLng(latitude, longitude) });
}

export function dragMarker(map: LocationMap, latitude: number, longitude: number): void {
    map.marker!.setLatLng([latitude, longitude]);
    map.marker!.fire('dragend');
}
