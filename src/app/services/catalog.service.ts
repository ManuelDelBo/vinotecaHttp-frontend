import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { map, Observable } from 'rxjs';

import { CatalogOption } from '../models/catalog';
import { ProductVariant } from '../models/product-variant';
import { API_URL } from '../config/api';

/**
 * Lecturas públicas del catálogo. No requieren sesión, así que las usan el
 * listado y el detalle de productos tanto para visitantes como para
 * clientes. La gestión sigue usando los servicios de cada entidad.
 */
@Service()
export class CatalogService {

    private http: HttpClient = inject(HttpClient);
    private url = `${API_URL}/api/catalog`;

    getCategories(): Observable<CatalogOption[]> {
        return this.getOptions('categories');
    }

    getBrands(): Observable<CatalogOption[]> {
        return this.getOptions('brands');
    }

    getSuppliers(): Observable<CatalogOption[]> {
        return this.getOptions('suppliers');
    }

    /** Variantes activas de un producto activo. */
    getProductVariants(productId: string): Observable<ProductVariant[]> {
        return this.http.get<any[]>(`${this.url}/products/${productId}/variants`).pipe(
            map(variants => variants.map(variant => ({
                id: variant.externalId,
                attribute: variant.attribute,
                price: variant.price,
                stock: variant.stock,
                active: variant.active,
                wholesalePrice: variant.wholesalePrice,
                wholesaleMinQty: variant.wholesaleMinQty,
                productId: variant.productId,
                productName: variant.productName
            })))
        );
    }

    private getOptions(resource: string): Observable<CatalogOption[]> {
        return this.http.get<any[]>(`${this.url}/${resource}`).pipe(
            map(options => options.map(option => ({
                id: option.externalId,
                name: option.name
            })))
        );
    }
}
