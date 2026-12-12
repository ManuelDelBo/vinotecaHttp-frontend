import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { forkJoin, map, Observable, of } from 'rxjs';

import { NewVariantRequest, Product, ProductRequest, ProductDeleteResponse } from '../models/product';
import { API_URL } from '../config/api';
import { Page, PageRequest } from '../models/page';
import { BackendPage, fromBackendPage, pageParams } from '../shared/pagination/page-utils';

/** Tamaño de página del catálogo y de los productos de gestión. */
export const CATALOG_PAGE_SIZE = 12;
/** Máximo que acepta el servidor por página. */
const MAX_PAGE_SIZE = 100;

/** Filtros y orden de un listado de productos. `minPrice`, `maxPrice`, `inStock` e `ids` solo los usa el catálogo. */
export interface ProductQuery {
    name?: string;
    supplierId?: string | string[];
    categoryId?: string | string[];
    brandId?: string | string[];
    ids?: string[];
    minPrice?: number;
    maxPrice?: number;
    inStock?: boolean;
    order?: string;
}

/** Cómo responde el backend: el identificador llega como `externalId` y se traduce a `id` solo acá (`mapProduct`). */
interface ProductImageResponse {
    externalId: string;
    imagePath: string;
    url?: string | null;
    principal: boolean;
}

interface ProductResponse {
    externalId: string;
    name: string;
    description: string;
    active: boolean;
    supplierId: string;
    supplierName: string;
    categoryId: string;
    categoryName: string;
    brandId: string;
    brandName: string;
    principalImagePath?: string | null;
    images?: ProductImageResponse[] | null;
    minPrice?: number | string | null;
    hasActiveVariants?: boolean;
    availableStock?: number;
    available?: boolean;
}

interface ProductDeleteBackendResponse {
    productExternalId: string;
    productName: string;
    active: boolean;
    disabledVariants?: { externalId: string; attribute: string }[] | null;
}

@Service()
export class ProductService {

    private http: HttpClient = inject(HttpClient);
    private apiUrl = API_URL;
    private url = `${this.apiUrl}/api/products`;
    private catalogUrl = `${this.apiUrl}/api/catalog/products`;

    private toAbsoluteUrl(url: string | null | undefined): string | null {
        if (!url) {
            return null;
        }

        return url.startsWith('http') ? url : `${this.apiUrl}${url}`;
    }

    private mapProduct(product: ProductResponse): Product {
        return {
            id: product.externalId,
            name: product.name,
            description: product.description,
            active: product.active,
            supplierId: product.supplierId,
            supplierName: product.supplierName,
            categoryId: product.categoryId,
            categoryName: product.categoryName,
            brandId: product.brandId,
            brandName: product.brandName,
            principalImagePath: this.toAbsoluteUrl(product.principalImagePath),
            images: (product.images ?? []).map((image) => ({
                id: image.externalId,
                imagePath: image.imagePath,
                url: this.toAbsoluteUrl(image.url) ?? '',
                principal: image.principal
            })),
            minPrice: product.minPrice != null ? Number(product.minPrice) : null,
            hasActiveVariants: product.hasActiveVariants ?? product.minPrice != null,
            availableStock: product.availableStock ?? 0,
            available: product.available ?? product.minPrice != null
        };
    }

    /** Una página de los productos activos (gestión). */
    getProducts(query: ProductQuery = {}, request: Partial<PageRequest> = {}): Observable<Page<Product>> {
        return this.listProducts(`${this.url}/search`, query, request);
    }

    getInactiveProducts(query: ProductQuery = {}, request: Partial<PageRequest> = {}): Observable<Page<Product>> {
        return this.listProducts(`${this.url}/inactive`, query, request);
    }

    private listProducts(url: string, query: ProductQuery, request: Partial<PageRequest>): Observable<Page<Product>> {
        let params = new HttpParams({ fromObject: pageParams({ size: CATALOG_PAGE_SIZE, ...request }) });

        for (const [key, value] of Object.entries(query)) {
            const text = Array.isArray(value) ? value.join(',') : value;

            if (text !== undefined && text !== null && text !== '' && text !== false) {
                params = params.set(key, String(text));
            }
        }

        return this.http.get<BackendPage<ProductResponse>>(url, { params }).pipe(
            map(body => fromBackendPage(body, product => this.mapProduct(product)))
        );
    }

    getProductById(id: string) {
        return this.http.get<ProductResponse>(`${this.url}/${id}`).pipe(
            map(product => this.mapProduct(product))
        );
    }

    getInactiveProductById(id: string) {
        return this.http.get<ProductResponse>(`${this.url}/inactive/${id}`).pipe(
            map(product => this.mapProduct(product))
        );
    }

    createProduct(product: ProductRequest) {
        return this.http.post<ProductResponse>(this.url, product).pipe(
            map(response => this.mapProduct(response))
        );
    }

    /**
     * Crea el producto y sus variantes en una sola operación: si algo falla,
     * no se crea nada y el alta se puede reintentar tal cual.
     */
    createProductWithVariants(product: ProductRequest, variants: NewVariantRequest[]) {
        return this.http.post<ProductResponse>(`${this.url}/with-variants`, { product, variants }).pipe(
            map(response => this.mapProduct(response))
        );
    }

    updateProduct(id: string, product: ProductRequest) {
        return this.http.put<ProductResponse>(`${this.url}/${id}`, product).pipe(
            map(response => this.mapProduct(response))
        );
    }

    deleteProduct(id: string) {
        return this.http.delete<ProductDeleteBackendResponse>(`${this.url}/${id}`).pipe(
            map(response => ({
                productId: response.productExternalId,
                productName: response.productName,
                active: response.active,
                disabledVariants: (response.disabledVariants ?? []).map((variant) => ({
                    id: variant.externalId,
                    attribute: variant.attribute
                }))
            } as ProductDeleteResponse))
        );
    }

    /**
     * @param activateVariants si es true, reactiva también las variantes
     *                         inactivas del producto
     */
    activateProduct(id: string, activateVariants = false) {
        const params = new HttpParams().set('activateVariants', activateVariants);

        return this.http.patch<void>(`${this.url}/${id}/activate`, {}, { params });
    }

    /**
     * Una página del catálogo público: productos con al menos una variante activa, con los que tienen stock primero.
     * El servidor filtra y ordena antes de paginar. No requiere sesión.
     */
    getCatalogProducts(query: ProductQuery = {}, request: Partial<PageRequest> = {}): Observable<Page<Product>> {
        return this.listProducts(this.catalogUrl, query, request);
    }

    /** Los más vendidos (ventas reales), del primero al último. Público. */
    getBestSellers(limit = 12): Observable<Product[]> {
        return this.http.get<ProductResponse[]>(`${this.catalogUrl}/best-sellers`, { params: { limit } }).pipe(
            map(products => products.map(product => this.mapProduct(product)))
        );
    }

    /** Solo estos productos del catálogo (imagen y datos de filtro de las ofertas), en tandas del máximo del servidor. */
    getCatalogProductsByIds(ids: readonly string[]): Observable<Product[]> {
        if (ids.length === 0) {
            return of([]);
        }

        const batches: Observable<Page<Product>>[] = [];

        for (let start = 0; start < ids.length; start += MAX_PAGE_SIZE) {
            batches.push(this.getCatalogProducts({ ids: ids.slice(start, start + MAX_PAGE_SIZE) }, { page: 0, size: MAX_PAGE_SIZE }));
        }

        return forkJoin(batches).pipe(map(pages => pages.flatMap(page => page.items)));
    }
}
