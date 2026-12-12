import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { firstValueFrom, Subscription } from 'rxjs';

import { Product } from '../../../models/product';
import { CatalogOption } from '../../../models/catalog';

import { CATALOG_PAGE_SIZE, ProductQuery, ProductService } from '../../../services/product.service';
import { CatalogService } from '../../../services/catalog.service';
import { CatalogSearchService, buildCatalogQueryParams } from '../../../services/catalog-search.service';
import { OffersService } from '../../../services/offers.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { OfferBadge } from '../../../shared/offers/offer-badge';
import { OfferPricing } from '../../../shared/offers/offer-pricing';
import { OfferProduct, buildOfferProducts } from '../../../shared/offers/offer-products';
import { FilterGroup, FilterPanel } from '../../../shared/listing/filter-panel';
import { ListingSort } from '../../../shared/listing/listing-sort';
import { ProductCard } from '../../../shared/product-card/product-card';
import { SortKey, parseSort, sortToParams } from '../../../shared/listing/sort';
import {
    ListingFilters, clearListingFilters, emptyListingFilters, listingFiltersToParams, parseListingFilters,
    
} from '../../../shared/listing/listing-state';
import { MoneyPipe } from '../../../shared/money/money';
import { ManagementListMemory } from '../../../shared/navigation/management-list-memory';
import { Paginator } from '../../../shared/paginator/paginator';

/** Claves de los grupos del panel: son también los parámetros de la dirección que ya usaban la lupa y la gestión. */
const FILTER_KEYS = ['categoryId', 'brandId', 'supplierId'] as const;
type FilterKey = typeof FILTER_KEYS[number];
/** «Solo productos con stock»: es una casilla más del panel (grupo `availability`), pero se resuelve de este lado con `available`. */
const AVAILABILITY_KEY = 'availability';
const IN_STOCK = 'stock';
const ALL_KEYS = [...FILTER_KEYS, AVAILABILITY_KEY] as const;

@Component({
    selector: 'app-product-list',
    imports: [MoneyPipe, CommonModule, FormsModule, OfferBadge, OfferPricing, FilterPanel, ListingSort, ProductCard, Paginator],
    templateUrl: './product-list.html',
    styleUrl: './product-list.css'
})
export class ProductList implements OnInit {
  filtersOpen = false;

  get activeFilterCount(): number {
    return [this.selectedCategory, this.selectedBrand, this.selectedSupplier].filter(Boolean).length;
  }


    private productService = inject(ProductService);
    private catalogService = inject(CatalogService);
    private variantService = inject(ProductVariantService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private cdr = inject(ChangeDetectorRef);
    private modal = inject(ModalService);
    private offers = inject(OffersService);
    private listMemory = inject(ManagementListMemory);
    /** La misma búsqueda que usa la lupa del header: una sola implementación para pedir productos por nombre y filtros. */
    private catalogSearch = inject(CatalogSearchService);

    products: Product[] = [];
    categories: CatalogOption[] = [];
    brands: CatalogOption[] = [];
    suppliers: CatalogOption[] = [];
    currentPage = 1;
    pageSize = CATALOG_PAGE_SIZE;
    readonly pageSizes = [CATALOG_PAGE_SIZE, 24, 48];
    totalElements = 0;
    totalPages = 0;
    /** En el catálogo público es un {@link SortKey} (`default` por omisión, y va en la dirección); la gestión sigue con su A-Z. */
    sortBy = 'name-asc';

    searchName = '';

    /**
     * Lo elegido en los filtros: varios valores por grupo y el rango de precios (el catálogo público). La gestión sigue con sus
     * listas desplegables de un solo valor, que leen y escriben el primero (`selectedCategory`...).
     */
    filters: ListingFilters = emptyListingFilters(ALL_KEYS);
    /** Los grupos que muestra el panel público (categorías, marcas y proveedores). */
    filterGroups: FilterGroup[] = [];

    get selectedCategory(): string { return this.filters.selections['categoryId'][0] ?? ''; }
    set selectedCategory(value: string) { this.setSingle('categoryId', value); }
    get selectedBrand(): string { return this.filters.selections['brandId'][0] ?? ''; }
    set selectedBrand(value: string) { this.setSingle('brandId', value); }
    get selectedSupplier(): string { return this.filters.selections['supplierId'][0] ?? ''; }
    set selectedSupplier(value: string) { this.setSingle('supplierId', value); }

    contextNames = {
        category: '',
        brand: '',
        supplier: ''
    };

    showingInactive = false;
    loading = false;
    errorMessage = '';
    successMessage = '';
    /** Aviso cuando no se pudieron cargar las opciones de algún filtro. */
    filtersError = '';
    private started = false;
    /** Lo que se le pidió al servidor la última vez: si la dirección cambia y esto no, no hace falta otra consulta. */
    private lastLoadKey = '';
    private request?: Subscription;
    /** Productos con promoción vigente (por id de producto). Vacío si no hay ofertas o no se pudieron cargar. */
    private offerByProduct = new Map<string, OfferProduct>();

    get isManagement(): boolean {
        return this.router.url.startsWith('/management');
    }

    /**
     * La promoción vigente de un producto, para mostrarla en su tarjeta. Solo en el catálogo público: la gestión ve los precios
     * internos de siempre. Las presentaciones y los importes son los del backend; acá no se calcula ningún precio.
     */
    offerOf(product: Product): OfferProduct | null {
        return this.isManagement || this.showingInactive ? null : this.offerByProduct.get(product.id) ?? null;
    }

    get hasEntityFilter(): boolean {
        return FILTER_KEYS.some(key => this.filters.selections[key].length > 0);
    }

    get contextLabel(): string {
        const parts: string[] = [];

        if (this.filters.selections['categoryId'].length > 0) {
            parts.push(`Categoría: ${this.categoryName()}`);
        }

        if (this.filters.selections['brandId'].length > 0) {
            parts.push(`Marca: ${this.brandName()}`);
        }

        if (this.filters.selections['supplierId'].length > 0) {
            parts.push(`Proveedor: ${this.supplierName()}`);
        }

        return parts.join(' · ');
    }

    ngOnInit(): void {
        this.applyQueryParams(this.route.snapshot.queryParamMap);

        this.loadFilters();
        this.loadOffers();

        this.route.queryParamMap.subscribe(params => {
            this.searchName = params.get('name') ?? '';
            this.applyQueryParams(params);

            // La dirección también la escribe esta pantalla: solo se pide si cambió lo que se le pide al servidor.
            if (!this.started || this.loadKey() !== this.lastLoadKey) {
                this.loadProducts();
            }
        });
    }

    /**
     * Las promociones se piden aparte y sin bloquear el catálogo (carga compartida del servicio). Si fallan, no hay etiquetas y
     * cada tarjeta muestra su precio habitual.
     */
    private loadOffers(): void {
        if (this.isManagement) {
            return;
        }

        this.offers.loadCatalogPromotions().subscribe({
            next: () => {
                this.offerByProduct = new Map(buildOfferProducts(this.offers.catalogPromotions()).map(offer => [offer.productId, offer]));
                this.cdr.markForCheck();
            },
            error: () => undefined
        });
    }

    loadFilters(): void {
        // Las opciones salen del catálogo público: funcionan igual para
        // visitantes, clientes y gestión, y solo traen elementos activos.
        this.filtersError = '';

        this.catalogService.getCategories().subscribe({
            next: categories => {
                this.categories = categories;
                this.filterGroups = this.buildFilterGroups();
                this.syncContextNames();
                this.cdr.markForCheck();
            },
            error: () => this.onFilterLoadError('categories')
        });

        this.catalogService.getBrands().subscribe({
            next: brands => {
                this.brands = brands;
                this.filterGroups = this.buildFilterGroups();
                this.syncContextNames();
                this.cdr.markForCheck();
            },
            error: () => this.onFilterLoadError('brands')
        });

        this.catalogService.getSuppliers().subscribe({
            next: suppliers => {
                this.suppliers = suppliers;
                this.filterGroups = this.buildFilterGroups();
                this.syncContextNames();
                this.cdr.markForCheck();
            },
            error: () => this.onFilterLoadError('suppliers')
        });
    }

    private onFilterLoadError(filter: 'categories' | 'brands' | 'suppliers'): void {
        this[filter] = [];
        this.filterGroups = this.buildFilterGroups();
        // El catálogo sigue funcionando, pero el problema se informa en lugar
        // de dejar el desplegable vacío sin explicación.
        this.filtersError = 'No se pudieron cargar todos los filtros. Recargá la página para volver a intentarlo.';
        this.cdr.markForCheck();
    }

    /** Pide al servidor la página actual. @param keepMessages conserva el aviso de la acción recién hecha. */
    loadProducts(keepMessages = false): void {
        this.started = true;
        this.lastLoadKey = this.loadKey();
        this.loading = true;

        if (!keepMessages) {
            this.errorMessage = '';
            this.successMessage = '';
        }

        const query = this.query();
        const page = { page: this.currentPage - 1, size: this.pageSize };

        // El catálogo público oculta los productos sin variantes activas e
        // informa la disponibilidad; la gestión ve todos los productos.
        const request = !this.isManagement
            ? this.catalogSearch.searchProducts(this.searchName, query, page)
            : this.showingInactive
                ? this.productService.getInactiveProducts(query, page)
                : this.productService.getProducts(query, page);

        // Una respuesta vieja que llega tarde no debe pisar a la nueva.
        this.request?.unsubscribe();
        this.request = request.subscribe({
            next: result => {
                // La página pedida ya no existe (por ejemplo, se deshabilitó su último producto): se muestra la última.
                if (result.items.length === 0 && result.totalPages > 0 && this.currentPage > result.totalPages) {
                    this.currentPage = result.totalPages;
                    this.updateQueryParams(this.currentPage);
                    this.loadProducts(true);
                    return;
                }

                this.products = result.items;
                this.totalElements = result.totalElements;
                this.totalPages = result.totalPages;
                this.loading = false;
                this.cdr.markForCheck();
            },
            error: error => {
                console.error('Error loading products:', error);
                this.products = [];
                this.totalElements = 0;
                this.totalPages = 0;
                this.errorMessage = 'No se pudieron cargar los productos.';
                this.loading = false;
                this.cdr.markForCheck();
            }
        });
    }

    search(): void {
        this.syncContextNames();
        this.reloadFromFirstPage();
    }

    onFilterChange(): void {
        this.syncContextNames();
        this.reloadFromFirstPage();
    }

    onPanelFiltersChange(filters: ListingFilters): void {
        this.filters = filters;
        this.syncContextNames();
        this.reloadFromFirstPage();
    }

    private reloadFromFirstPage(): void {
        this.currentPage = 1;
        this.updateQueryParams();
        this.loadProducts();
    }

    removeContextFilter(): void {
        const cleared = clearListingFilters(this.filters);

        // «Quitar filtro» saca categoría, marca y proveedor; el rango de precios y la disponibilidad se conservan.
        this.filters = {
            ...cleared,
            selections: { ...cleared.selections, [AVAILABILITY_KEY]: this.filters.selections[AVAILABILITY_KEY] ?? [] },
            minPrice: this.filters.minPrice,
            maxPrice: this.filters.maxPrice
        };
        this.contextNames = { category: '', brand: '', supplier: '' };
        this.reloadFromFirstPage();
    }

    changePage(page: number): void {
        if (page < 1 || page > this.totalPages) {
            return;
        }

        this.currentPage = page;
        this.updateQueryParams(page);
        this.loadProducts();

        window.scrollTo({
            top: 0,
            behavior: 'smooth'
        });
    }

    changeSize(size: number): void {
        this.pageSize = size;
        this.reloadFromFirstPage();
    }

    changeSort(): void {
        this.reloadFromFirstPage();
    }

    /** El orden elegido en el catálogo público: vuelve a la primera página y queda en la dirección. */
    onSortChange(sort: SortKey): void {
        this.sortBy = sort;
        this.reloadFromFirstPage();
    }

    toggleInactive(): void {
        this.showingInactive = !this.showingInactive;
        this.reloadFromFirstPage();
    }

    clearFilters(): void {
        this.searchName = '';
        this.filters = clearListingFilters(this.filters);
        this.contextNames = { category: '', brand: '', supplier: '' };
        this.reloadFromFirstPage();
    }

    viewProduct(product: Product): void {
        const path = this.isManagement
            ? ['/management/products', product.id]
            : ['/products', product.id];

        this.router.navigate(path);
    }

    editProduct(product: Product): void {
        this.router.navigate(['/management/products', product.id, 'edit']);
    }

    createProduct(): void {
        this.router.navigate(['/management/products/new']);
    }

    async deleteProduct(product: Product): Promise<void> {
        const confirmed = await this.modal.confirm({
            title: 'Deshabilitar producto',
            message: `¿Querés deshabilitar el producto "${product.name}"?`,
            detail: 'También se deshabilitarán sus variantes activas.',
            confirmLabel: 'Deshabilitar',
            cancelLabel: 'Cancelar',
            variant: 'danger'
        });

        if (!confirmed) return;

        this.productService.deleteProduct(product.id).subscribe({
            next: response => {
                const variantsCount = response.disabledVariants?.length ?? 0;

                this.successMessage = variantsCount > 0
                    ? `Producto deshabilitado. También se deshabilitaron ${variantsCount} variante(s).`
                    : 'Producto deshabilitado correctamente.';

                this.loadProducts(true);
            },
            error: error => {
                console.error('Error disabling product:', error);
                this.errorMessage = 'No se pudo deshabilitar el producto.';
            }
        });
    }

    async activateProduct(product: Product): Promise<void> {
        const confirmed = await this.modal.confirm({
            title: 'Activar producto',
            message: `¿Querés volver a activar el producto "${product.name}"?`,
            confirmLabel: 'Activar',
            cancelLabel: 'Cancelar',
            variant: 'confirm'
        });

        if (!confirmed) return;

        const activateVariants = await this.askToActivateVariants(product);

        this.productService.activateProduct(product.id, activateVariants).subscribe({
            next: () => {
                this.successMessage = activateVariants
                    ? 'Producto y variantes activados correctamente.'
                    : 'Producto activado correctamente. Sus variantes inactivas siguen así hasta que las reactives.';
                this.loadProducts(true);
            },
            error: error => {
                console.error('Error activating product:', error);
                this.errorMessage =
                    'No se pudo activar el producto. Verificá que su proveedor, categoría y marca estén activos.';
            }
        });
    }

    /**
     * Al reactivar un producto, sus variantes siguen inactivas. Si tiene
     * alguna, se pregunta explícitamente si reactivarlas, indicando cuántas.
     */
    private async askToActivateVariants(product: Product): Promise<boolean> {
        let inactiveCount = 0;

        try {
            const variants = await firstValueFrom(
                this.variantService.getInactiveVariantsByProduct(product.id)
            );
            inactiveCount = variants.length;
        } catch {
            // Si no se pueden consultar, se activa solo el producto.
            return false;
        }

        if (inactiveCount === 0) {
            return false;
        }

        return this.modal.confirm({
            title: 'Reactivar variantes',
            message: `"${product.name}" tiene ${inactiveCount} variante(s) inactiva(s). ¿Querés reactivarlas también?`,
            detail: 'Si elegís "Solo el producto", el producto no se podrá comprar hasta que reactives alguna variante.',
            confirmLabel: `Reactivar ${inactiveCount} variante(s)`,
            cancelLabel: 'Solo el producto',
            variant: 'confirm'
        });
    }

    private applyQueryParams(params: ParamMap): void {
        this.filters = parseListingFilters(name => params.get(name), ALL_KEYS);

        const sort = parseSort(params.get('sort'));
        const page = Number(params.get('page'));
        const size = Number(params.get('size'));

        // La gestión no tiene «Predeterminado»: su orden de siempre es A-Z.
        this.sortBy = this.isManagement && sort === 'default' ? 'name-asc' : sort;
        this.currentPage = Number.isInteger(page) && page > 1 ? page : 1;
        this.pageSize = this.pageSizes.includes(size) ? size : CATALOG_PAGE_SIZE;
        this.showingInactive = this.isManagement && params.get('inactive') === 'true';

        this.contextNames = {
            category: params.get('categoryName') ?? '',
            brand: params.get('brandName') ?? '',
            supplier: params.get('supplierName') ?? ''
        };

        if (this.isManagement) {
            this.listMemory.rememberProducts(Object.fromEntries(params.keys.map(key => [key, params.get(key) ?? ''])));
        }
    }

    private updateQueryParams(page = 1): void {
        const selected = (key: FilterKey, name: string) => {
            const ids = this.filters.selections[key];

            // El nombre de contexto solo acompaña a una selección única (con varias el panel muestra cuáles son).
            return { id: ids.join(','), name: ids.length === 1 ? name : '' };
        };
        const queryParams = {
            ...buildCatalogQueryParams({
                category: selected('categoryId', this.contextNames.category),
                brand: selected('brandId', this.contextNames.brand),
                supplier: selected('supplierId', this.contextNames.supplier),
                name: this.searchName
            }),
            ...Object.fromEntries(Object.entries(listingFiltersToParams(this.filters)).filter(([key]) => key.endsWith('Price') || key === AVAILABILITY_KEY)),
            ...(this.isManagement && this.sortBy === 'name-asc' ? {} : sortToParams(this.sortBy as SortKey)),
            ...(this.pageSize !== CATALOG_PAGE_SIZE ? { size: String(this.pageSize) } : {}),
            ...(this.showingInactive ? { inactive: 'true' } : {}),
            ...(page > 1 ? { page: String(page) } : {})
        };

        if (this.isManagement) {
            this.listMemory.rememberProducts(queryParams);
        }

        this.router.navigate([], {
            relativeTo: this.route,
            queryParams,
            replaceUrl: true
        }).catch(() => undefined);
    }

    // ------------------------------------------------------------------ filtros

    private setSingle(key: FilterKey, value: string): void {
        this.filters = { ...this.filters, selections: { ...this.filters.selections, [key]: value ? [value] : [] } };
    }

    /** Lo que se le pide al servidor. El rango de precios y «solo con stock» son del catálogo público. */
    private query(): ProductQuery {
        const selected = (key: FilterKey) => this.filters.selections[key]?.length ? [...this.filters.selections[key]] : undefined;
        const catalog = !this.isManagement;

        return {
            name: this.searchName.trim() || undefined,
            categoryId: selected('categoryId'),
            brandId: selected('brandId'),
            supplierId: selected('supplierId'),
            minPrice: catalog ? this.filters.minPrice ?? undefined : undefined,
            maxPrice: catalog ? this.filters.maxPrice ?? undefined : undefined,
            inStock: catalog && (this.filters.selections[AVAILABILITY_KEY] ?? []).includes(IN_STOCK) ? true : undefined,
            order: this.sortBy === 'default' ? undefined : this.sortBy
        };
    }

    private loadKey(): string {
        return JSON.stringify([this.showingInactive, this.query(), this.currentPage, this.pageSize]);
    }

    private buildFilterGroups(): FilterGroup[] {
        const options = (list: CatalogOption[]) => list.map(item => ({ value: item.id, label: item.name }));

        return [
            { key: 'categoryId', label: 'Categorías', options: options(this.categories) },
            { key: 'brandId', label: 'Marcas', options: options(this.brands) },
            { key: AVAILABILITY_KEY, label: 'Disponibilidad', options: [{ value: IN_STOCK, label: 'Solo productos con stock' }] },
            { key: 'supplierId', label: 'Proveedores', options: options(this.suppliers), collapsed: true }
        ];
    }

    private syncContextNames(): void {
        if (this.selectedCategory) {
            const category = this.categories.find(item => item.id === this.selectedCategory);
            this.contextNames.category = category?.name ?? this.contextNames.category;
        }

        if (this.selectedBrand) {
            const brand = this.brands.find(item => item.id === this.selectedBrand);
            this.contextNames.brand = brand?.name ?? this.contextNames.brand;
        }

        if (this.selectedSupplier) {
            const supplier = this.suppliers.find(item => item.id === this.selectedSupplier);
            this.contextNames.supplier = supplier?.name ?? this.contextNames.supplier;
        }
    }

    /** Los nombres de lo elegido en un grupo, juntos. Con uno solo se usa el nombre de la dirección si aún no cargaron las opciones. */
    private namesOf(key: FilterKey, options: CatalogOption[], fallback: string): string {
        const ids = this.filters.selections[key];
        const names = ids.map(id => options.find(item => item.id === id)?.name).filter((name): name is string => !!name);

        return ids.length === 1 ? names[0] ?? fallback : names.join(', ');
    }

    private categoryName(): string {
        return this.namesOf('categoryId', this.categories, this.contextNames.category);
    }

    private brandName(): string {
        return this.namesOf('brandId', this.brands, this.contextNames.brand);
    }

    private supplierName(): string {
        return this.namesOf('supplierId', this.suppliers, this.contextNames.supplier);
    }
}
