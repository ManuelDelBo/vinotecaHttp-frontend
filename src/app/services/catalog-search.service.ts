import { inject, Service } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, shareReplay } from 'rxjs';

import { CatalogOption } from '../models/catalog';
import { Product } from '../models/product';
import { CatalogService } from './catalog.service';
import { ProductService } from './product.service';

/** Resultados de la búsqueda global, ya separados por tipo y en el orden en que se muestran. */
export interface CatalogSearchResults {
    term: string;
    categories: CatalogOption[];
    /** Solo los primeros (hasta {@link CatalogSearchService.GROUP_LIMIT}); `totalProducts` dice cuántos hubo. */
    products: Product[];
    brands: CatalogOption[];
    totalProducts: number;
    /** Ninguna de las tres consultas pudo responder (sin red o servidor caído). */
    failed: boolean;
}

/** Filtros de la página Productos que viajan por la dirección (los mismos que lee `ProductList`). */
export interface CatalogQueryFilters {
    name?: string;
    category?: { id: string; name?: string };
    brand?: { id: string; name?: string };
    supplier?: { id: string; name?: string };
}

/**
 * Los parámetros de dirección de la página Productos (`categoryId`, `categoryName`, `brandId`...). Único lugar donde se
 * arman: los usan la propia página al filtrar y la búsqueda global al navegar, así un resultado siempre abre Productos con
 * el filtro aplicado exactamente igual que si se eligiera a mano.
 */
export function buildCatalogQueryParams(filters: CatalogQueryFilters): Record<string, string> {
    const params: Record<string, string> = {};

    const entity = (key: 'category' | 'brand' | 'supplier', value?: { id: string; name?: string }) => {
        if (value?.id) {
            params[`${key}Id`] = value.id;
            if (value.name) {
                params[`${key}Name`] = value.name;
            }
        }
    };

    entity('category', filters.category);
    entity('brand', filters.brand);
    entity('supplier', filters.supplier);

    if (filters.name?.trim()) {
        params['name'] = filters.name.trim();
    }

    return params;
}

/** Texto comparable: sin mayúsculas, sin acentos y con los espacios normalizados («Angélica» == «angelica»). */
export function normalizeSearchText(text: string | null | undefined): string {
    return (text ?? '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * ÚNICA implementación de búsqueda del catálogo público, para la lupa del header y para la página Productos:
 *
 *  - Productos: la consulta de siempre del catálogo (`/api/catalog/products?name=`), que resuelve el servidor
 *    (coincidencia parcial, sin distinguir mayúsculas).
 *  - Categorías y marcas: salen de las listas públicas (solo id y nombre, pocas), que se piden UNA vez y se guardan.
 *    Se filtran acá, sin acentos ni mayúsculas.
 *
 * No descarga el catálogo completo: los productos se piden ya filtrados por nombre y solo se muestran unos pocos.
 */
@Service()
export class CatalogSearchService {

    /** Con menos letras no se busca (evita pedir medio catálogo por una sola letra). */
    static readonly MIN_CHARS = 2;
    /** Resultados que se muestran por grupo. */
    static readonly GROUP_LIMIT = 5;

    private readonly catalog = inject(CatalogService);
    private readonly products = inject(ProductService);

    private options$: Observable<{ categories: CatalogOption[]; brands: CatalogOption[] }> | null = null;

    /** Productos del catálogo público filtrados como los pide la página Productos (nombre y/o categoría, marca, proveedor). */
    searchProducts(
        term: string,
        filters: { supplierId?: string; categoryId?: string; brandId?: string } = {}
    ): Observable<Product[]> {
        return this.products.getCatalogProducts({
            name: term.trim() || undefined,
            supplierId: filters.supplierId || undefined,
            categoryId: filters.categoryId || undefined,
            brandId: filters.brandId || undefined
        });
    }

    /** Búsqueda global agrupada. Nunca falla: lo que no pudo responder queda vacío y, si fue todo, `failed`. */
    searchAll(rawTerm: string): Observable<CatalogSearchResults> {
        const term = rawTerm.trim();

        if (normalizeSearchText(term).length < CatalogSearchService.MIN_CHARS) {
            return of(this.empty(term, false));
        }

        return forkJoin({
            options: this.loadOptions().pipe(catchError(() => of(null))),
            products: this.searchProducts(term).pipe(catchError(() => of(null)))
        }).pipe(
            map(({ options, products }) => {
                const found = products ?? [];

                return {
                    term,
                    categories: options ? this.match(options.categories, term) : [],
                    products: found.slice(0, CatalogSearchService.GROUP_LIMIT),
                    brands: options ? this.match(options.brands, term) : [],
                    totalProducts: found.length,
                    failed: options === null && products === null
                };
            })
        );
    }

    /** Coincidencias de una lista de opciones: primero las que empiezan con el texto, luego las que lo contienen. */
    match(options: CatalogOption[], term: string): CatalogOption[] {
        const wanted = normalizeSearchText(term);

        return options
            .map(option => ({ option, name: normalizeSearchText(option.name) }))
            .filter(entry => entry.name.includes(wanted))
            .sort((a, b) =>
                Number(b.name.startsWith(wanted)) - Number(a.name.startsWith(wanted))
                || a.option.name.localeCompare(b.option.name, 'es'))
            .slice(0, CatalogSearchService.GROUP_LIMIT)
            .map(entry => entry.option);
    }

    private empty(term: string, failed: boolean): CatalogSearchResults {
        return { term, categories: [], products: [], brands: [], totalProducts: 0, failed };
    }

    /** Categorías y marcas, pedidas una vez. Si falla no se guarda: la próxima búsqueda vuelve a intentarlo. */
    private loadOptions(): Observable<{ categories: CatalogOption[]; brands: CatalogOption[] }> {
        if (!this.options$) {
            const request = forkJoin({
                categories: this.catalog.getCategories(),
                brands: this.catalog.getBrands()
            }).pipe(
                catchError(error => {
                    this.options$ = null;
                    throw error;
                }),
                shareReplay({ bufferSize: 1, refCount: false })
            );

            this.options$ = request;
        }

        return this.options$;
    }
}
