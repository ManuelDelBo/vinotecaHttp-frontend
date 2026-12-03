import { Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { FilterPanel } from '../listing/filter-panel';
import { ListingSort } from '../listing/listing-sort';
import { ListingFilters, emptyListingFilters, listingFiltersToParams, parseListingFilters } from '../listing/listing-state';
import { SortKey, parseSort, sortItems, sortToParams } from '../listing/sort';
import {
    CampaignOption, OFFER_FILTER_KEYS, matchesOfferFilters, matchesOfferName, offerCost, offerFilterGroups
} from './offer-filters';
import { OfferProductCard } from './offer-product-card';
import { OfferProduct } from './offer-products';

/** Parámetro de la dirección con el nombre buscado. */
const NAME_PARAM = 'name';

/**
 * El catálogo de las ofertas, igual en `/offers` y en `/campaigns/:slug`: barra de búsqueda por nombre, panel lateral de filtros
 * (el mismo de Productos), cantidad de resultados, selector de orden y las tarjetas. Recibe los productos ya armados y se ocupa
 * de todo lo demás; no sabe de dónde salen (todas las campañas, una sola, las independientes).
 *
 * Búsqueda, filtros y orden viven en la dirección (`?name=malbec&type=2x1&categoryId=...&sort=price-asc`): se leen al entrar, al
 * recargar y con atrás/adelante. Los importes que se comparan y ordenan son los que calculó el backend (costo efectivo «Desde»).
 * El filtro «Campaña» solo existe si se pasan más de una campaña.
 */
@Component({
    selector: 'app-offer-catalog',
    imports: [FilterPanel, ListingSort, OfferProductCard],
    templateUrl: './offer-catalog.html',
    styleUrl: './offer-catalog.css'
})
export class OfferCatalog {

    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);

    /** Todos los productos del catálogo, sin filtrar. */
    readonly products = input.required<OfferProduct[]>();
    /** Las campañas entre las que se puede elegir. Con una sola (o ninguna) no hay filtro de campaña. */
    readonly campaigns = input<CampaignOption[]>([]);
    /** Todavía faltan productos por llegar. */
    readonly loading = input(false);

    readonly filters = signal<ListingFilters>(emptyListingFilters(OFFER_FILTER_KEYS));
    readonly sort = signal<SortKey>('default');
    /** El nombre que ya se está buscando, y lo que hay escrito en el campo (se aplica con «Buscar» o Enter). */
    readonly name = signal('');
    readonly searchText = signal('');

    readonly hasCampaignFilter = computed(() => this.campaigns().length > 1);
    readonly groups = computed(() => offerFilterGroups(this.products(), this.campaigns()));

    /** Los productos que pasan la búsqueda y los filtros, en el orden elegido (el predeterminado es el del backend). */
    readonly visible = computed(() => {
        const filters = this.filters();
        const name = this.name();
        const withCampaign = this.hasCampaignFilter();

        return sortItems(
            this.products().filter(product => matchesOfferName(product, name) && matchesOfferFilters(product, filters, withCampaign)),
            this.sort(), product => product.name, offerCost
        );
    });

    constructor() {
        // La dirección manda: al entrar, al recargar y con atrás/adelante se leen de ahí la búsqueda, los filtros y el orden.
        this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
            this.filters.set(parseListingFilters(key => params.get(key), OFFER_FILTER_KEYS));
            this.sort.set(parseSort(params.get('sort')));
            this.name.set((params.get(NAME_PARAM) ?? '').trim());
            this.searchText.set(this.name());
        });
    }

    search(): void {
        this.name.set(this.searchText().trim());
        this.writeUrl();
    }

    /** «Limpiar»: saca la búsqueda y los filtros (el orden elegido se mantiene, como en Productos). */
    clearAll(): void {
        this.searchText.set('');
        this.name.set('');
        this.filters.set(emptyListingFilters(OFFER_FILTER_KEYS));
        this.writeUrl();
    }

    onFiltersChange(filters: ListingFilters): void {
        this.filters.set(filters);
        this.writeUrl();
    }

    onSortChange(sort: SortKey): void {
        this.sort.set(sort);
        this.writeUrl();
    }

    private writeUrl(): void {
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: {
                ...(this.name() ? { [NAME_PARAM]: this.name() } : {}),
                ...listingFiltersToParams(this.filters()),
                ...sortToParams(this.sort())
            },
            replaceUrl: true
        });
    }
}
