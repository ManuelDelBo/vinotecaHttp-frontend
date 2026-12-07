import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { PublicCampaign } from '../../models/offers';
import { Product } from '../../models/product';
import { OffersService } from '../../services/offers.service';
import { formatLocalDateTime } from '../../shared/datetime/local-datetime';
import { ProductService } from '../../services/product.service';
import { OfferCatalog } from '../../shared/offers/offer-catalog';
import { OfferProduct, buildOfferProducts, withCatalogData } from '../../shared/offers/offer-products';

type Failure = 'not-found' | 'server';

/**
 * Detalle PÚBLICO de una campaña (`/campaigns/:slug`): portada, nombre, descripción, vigencia y sus promociones con los
 * productos y variantes que reciben descuento. Es la página a la que apunta el enlace del email de la campaña.
 *
 * Debajo de la portada va el mismo catálogo que en `/offers` (`OfferCatalog`: búsqueda por nombre, panel de filtros, orden y
 * resultados), solo con los productos de esta campaña y sin filtro de campaña. La portada se mantiene aunque ningún producto
 * coincida con lo buscado.
 *
 * Todo sale de `OffersService.getCampaign` (endpoint público, sin sesión): el backend decide qué está vigente y calcula los
 * importes; acá no se filtra por fecha ni se calcula ningún precio, solo se muestran (el porcentaje es el mismo ahorro
 * expresado de otra forma). Una campaña sin promociones visibles no es un error: se informa.
 */
@Component({
    selector: 'app-campaign-public',
    imports: [RouterLink, OfferCatalog],
    templateUrl: './campaign-public.html',
    styleUrl: './campaign-public.css'
})
export class CampaignPublic implements OnInit {

    private readonly offers = inject(OffersService);
    private readonly route = inject(ActivatedRoute);
    private readonly catalog = inject(ProductService);

    readonly format = formatLocalDateTime;

    readonly campaign = signal<PublicCampaign | null>(null);
    readonly loading = signal(true);
    readonly failure = signal<Failure | null>(null);
    /** La portada no se pudo cargar: se usa la alternativa visual. */
    readonly coverBroken = signal(false);

    /** Productos del catálogo público por id: aportan la imagen y los datos de filtro (categoría, marca, proveedor, stock). */
    private readonly catalogProducts = signal<ReadonlyMap<string, Product>>(new Map());
    /** Productos ya pedidos al catálogo, para no repetirlos. */
    private readonly requestedIds = new Set<string>();

    /** Los vinos de la campaña, como tarjetas de catálogo (los mismos de la página de ofertas), con sus datos de filtro. */
    readonly products = computed<OfferProduct[]>(() => {
        const campaign = this.campaign();
        const promotions = (campaign?.promotions ?? []).map(promotion => ({ ...promotion, campaignSlug: promotion.campaignSlug ?? campaign?.slug ?? null }));

        return withCatalogData(buildOfferProducts(promotions), this.catalogProducts());
    });

    readonly hasCover = computed(() => !!this.campaign()?.coverImageUrl && !this.coverBroken());
    readonly initial = computed(() => (this.campaign()?.name ?? '').trim().charAt(0).toUpperCase() || 'V');

    private slug = '';
    private requestId = 0;

    ngOnInit(): void {
        // La misma pantalla sirve a otra campaña si cambia el slug de la dirección.
        this.route.paramMap.subscribe(params => {
            this.slug = params.get('slug') ?? '';
            this.load();
        });
    }

    load(): void {
        const requestId = ++this.requestId;

        this.loading.set(true);
        this.failure.set(null);
        this.coverBroken.set(false);

        this.offers.getCampaign(this.slug).subscribe({
            next: campaign => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.campaign.set(campaign);
                this.loading.set(false);
                this.loadImages(campaign);
            },
            error: error => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.campaign.set(null);
                this.loading.set(false);
                this.failure.set(error?.status === 404 ? 'not-found' : 'server');
            }
        });
    }

    /** Los datos de catálogo de los vinos de la campaña (y solo de esos); si falla, las tarjetas muestran «Sin imagen». */
    private loadImages(campaign: PublicCampaign): void {
        const ids = [...new Set(campaign.promotions.flatMap(promotion => promotion.variants.map(variant => variant.productId)))]
            .filter(id => !this.requestedIds.has(id));

        if (ids.length === 0) {
            return;
        }

        ids.forEach(id => this.requestedIds.add(id));
        this.catalog.getCatalogProductsByIds(ids).subscribe({
            next: products => this.catalogProducts.update(current =>
                new Map([...current, ...products.map(product => [product.id, product] as const)])),
            error: () => ids.forEach(id => this.requestedIds.delete(id))
        });
    }
}
