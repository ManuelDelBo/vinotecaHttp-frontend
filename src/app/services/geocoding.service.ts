import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { Observable } from 'rxjs';

import { API_URL } from '../config/api';
import { GeocodingResponse } from '../models/geocoding';

/** Búsqueda de direcciones a través del backend: el frontend nunca habla con el proveedor ni conoce su clave. */
@Service()
export class GeocodingService {

    private http = inject(HttpClient);
    private url = `${API_URL}/api/geocoding`;

    search(query: string, limit = 5): Observable<GeocodingResponse> {
        const params = new HttpParams().set('q', query).set('limit', limit);

        return this.http.get<GeocodingResponse>(`${this.url}/search`, { params });
    }

    /** Sugerencias mientras se escribe: Argentina, primero Mar del Plata; con "calle, localidad", en esa localidad. */
    autocomplete(query: string, limit = 5): Observable<GeocodingResponse> {
        const params = new HttpParams().set('q', query).set('limit', limit);

        return this.http.get<GeocodingResponse>(`${this.url}/autocomplete`, { params });
    }

    reverse(latitude: number, longitude: number): Observable<GeocodingResponse> {
        const params = new HttpParams().set('lat', latitude).set('lon', longitude);

        return this.http.get<GeocodingResponse>(`${this.url}/reverse`, { params });
    }
}
