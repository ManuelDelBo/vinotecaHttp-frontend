import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { map, Observable } from 'rxjs';

import { ProductVariant, ProductVariantRequest } from '../models/product-variant';
import { StockMovementRequest } from '../models/stock-movement';
import { API_URL } from '../config/api';
import { Page, PageRequest } from '../models/page';
import { BackendPage, fromBackendPage, pageParams } from '../shared/pagination/page-utils';

export interface StockQuery {
    search?: string;
    /** Parte del ID de la variante. */
    id?: string;
    categoryId?: string;
    brandId?: string;
    supplierId?: string;
    sort?: 'asc' | 'desc';
}

export interface StockRow {
    variant: ProductVariant;
    productName: string;
    categoryId: string;
    categoryName: string;
    brandId: string;
    brandName: string;
    supplierId: string;
    supplierName: string;
}

export interface StockPage extends Page<StockRow> {
    /** Variantes activas y cuántas tienen stock bajo, sin contar los filtros. */
    totalVariants: number;
    lowStockCount: number;
    /** Stock mínimo general: con estas unidades o menos, el stock es bajo. */
    lowStockThreshold: number;
}

@Service()
export class ProductVariantService {

    private http: HttpClient = inject(HttpClient);
    private url = `${API_URL}/api/product-variants`;

    private mapVariant(variant: any): ProductVariant {
        return {
            id: variant.externalId,
            attribute: variant.attribute,
            price: variant.price,
            stock: variant.stock,
            active: variant.active,
            wholesalePrice: variant.wholesalePrice,
            wholesaleMinQty: variant.wholesaleMinQty,
            productId: variant.productId,
            productName: variant.productName
        };
    }

    getVariantsByProduct(productId: string) {
        const params = new HttpParams().set('productId', productId);

        return this.http.get<any[]>(`${this.url}/search`, { params }).pipe(
            map(variants => variants.map(variant => this.mapVariant(variant)))
        );
    }

    searchVariants(filters?: {
        attribute?: string;
        minStock?: number;
        productId?: string;
        categoryId?: string;
        brandId?: string;
        productName?: string;
    }) {
        let params = new HttpParams();

        if (filters?.attribute) params = params.set('attribute', filters.attribute);
        if (filters?.minStock != null) params = params.set('minStock', filters.minStock);
        if (filters?.productId) params = params.set('productId', filters.productId);
        if (filters?.categoryId) params = params.set('categoryId', filters.categoryId);
        if (filters?.brandId) params = params.set('brandId', filters.brandId);
        if (filters?.productName) params = params.set('productName', filters.productName);

        return this.http.get<any[]>(`${this.url}/search`, { params }).pipe(
            map(variants => variants.map(variant => this.mapVariant(variant)))
        );
    }

    /** Una página de la pantalla de stock, filtrada y ordenada por el servidor. */
    getStock(query: StockQuery, request: Partial<PageRequest> = {}): Observable<StockPage> {
        let params = new HttpParams({ fromObject: pageParams(request) });

        for (const [key, value] of Object.entries(query)) {
            if (value) {
                params = params.set(key, value);
            }
        }

        return this.http.get<any>(`${this.url}/stock`, { params }).pipe(
            map(body => ({
                ...fromBackendPage(body as BackendPage<any>, row => ({
                    variant: this.mapVariant(row.variant),
                    productName: row.variant.productName,
                    categoryId: row.categoryId,
                    categoryName: row.categoryName,
                    brandId: row.brandId,
                    brandName: row.brandName,
                    supplierId: row.supplierId,
                    supplierName: row.supplierName
                })),
                totalVariants: body.totalVariants ?? 0,
                lowStockCount: body.lowStockCount ?? 0,
                lowStockThreshold: body.lowStockThreshold
            }))
        );
    }

    /** Cambia el stock mínimo general (solo administradores). */
    updateStockMinimum(lowStockThreshold: number) {
        return this.http.put<{ lowStockThreshold: number }>(`${API_URL}/api/stock-settings`, { lowStockThreshold });
    }

    adjustStock(request: StockMovementRequest) {
        return this.http.post<any>(`${this.url}/stock/adjustment`, request).pipe(
            map(response => this.mapVariant(response))
        );
    }

    getInactiveVariantsByProduct(productId: string) {
        const params = new HttpParams().set('productId', productId);

        return this.http.get<any[]>(`${this.url}/inactive`, { params }).pipe(
            map(variants => variants.map(variant => this.mapVariant(variant)))
        );
    }

    getVariantById(id: string) {
        return this.http.get<any>(`${this.url}/${id}`).pipe(
            map(variant => this.mapVariant(variant))
        );
    }

    createVariant(variant: ProductVariantRequest) {
        return this.http.post<any>(this.url, variant).pipe(
            map(response => this.mapVariant(response))
        );
    }

    updateVariant(id: string, variant: ProductVariantRequest) {
        return this.http.put<any>(`${this.url}/${id}`, variant).pipe(
            map(response => this.mapVariant(response))
        );
    }

    deleteVariant(id: string) {
        return this.http.delete<void>(`${this.url}/${id}`);
    }

    activateVariant(id: string) {
        return this.http.patch<void>(`${this.url}/${id}/activate`, {});
    }
}
