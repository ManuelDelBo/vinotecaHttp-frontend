import { Injectable } from '@angular/core';

const PRODUCTS = '/management/products';

/** La última dirección del listado de productos de gestión (filtros, orden y página), para volver desde el detalle. */
@Injectable({ providedIn: 'root' })
export class ManagementListMemory {

    private url = PRODUCTS;

    get productsUrl(): string {
        return this.url;
    }

    rememberProducts(params: Record<string, string>): void {
        const query = Object.entries(params).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');

        this.url = query ? `${PRODUCTS}?${query}` : PRODUCTS;
    }
}
