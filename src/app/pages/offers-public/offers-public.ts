import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Product } from '../../models/product';
import { PublicCampaign, PublicPromotion } from '../../models/offers';
import { OffersService } from '../../services/offers.service';
import { ProductService } from '../../services/product.service';
import { OfferCatalog } from '../../shared/offers/offer-catalog';
import { CampaignOption } from '../../shared/offers/offer-filters';
import { buildOfferProducts, withCatalogData } from '../../shared/offers/offer-products';

type DetailState = 'loading' | 'failed' | PublicCampaign;

/** Una campaña vigente: su banner y cómo va la carga de sus productos. */
export interface CampaignBlock {
    campaign: PublicCampaign;
    /** Cargando o fallida las ofertas de la campaña (el banner se muestra igual). */
    state: 'loading' | 'failed' | 'ready';
}

/**
 * Página PÚBLICA de ofertas (`/offers`). Las campañas vigentes son la portada de la sección: cada una, un banner a todo el ancho
 * (imagen, nombre, descripción y enlace a la campaña). Debajo, un único catálogo (`OfferCatalog`: búsqueda, panel de filtros,
 * orden y tarjetas) con los vinos de todas las campañas y de las promociones independientes. Sin campañas, el catálogo empieza
 * directo bajo el título. Se muestran productos, no promociones: ningún nombre interno ni explicación técnica sale al cliente.
 *
 * Datos: la carga compartida `OffersService.load()` (campañas e independientes) más el detalle de cada campaña
 * (`getCampaign`, que trae sus promociones con las variantes) y el catálogo público para las imágenes y los datos de filtro
 * (categoría, marca, proveedor, stock). El backend ya entrega solo lo vigente, activo y con descuento real, y los importes: acá
 * no se filtra por fecha ni se calcula ningún precio. Los banners se mantienen aunque los filtros no dejen ningún producto.
 *
 * Estados: cargando, sin ofertas, error total (con reintento) y error parcial (se muestra lo que sí llegó y se avisa).
 */
@Component({
    selector: 'app-offers-public',
    imports: [RouterLink, OfferCatalog],
    templateUrl: './offers-public.html',
    styleUrl: './offers-public.css'
})
export class OffersPublic implements OnInit {

    private readonly offers = inject(OffersService);
    private readonly catalog = inject(ProductService);

    readonly campaigns = this.offers.campaigns;

    /**
     * Solo las promociones que no pertenecen a ninguna campaña. El backend ya las separa; este filtro es estructural (no de
     * fechas) y evita que una promoción de campaña aparezca dos veces si algún día llegara mezclada.
     */
    readonly independent = computed(() => this.offers.independentPromotions().filter(promotion => !promotion.campaignSlug));

    readonly hasOffers = computed(() => this.campaigns().length > 0 || this.independent().length > 0);

    /** Todavía no hay una primera respuesta y no hay nada que mostrar. */
    readonly loading = computed(() => (this.offers.status() === 'idle' || this.offers.status() === 'loading') && !this.hasOffers());

    /** No se pudo traer nada y no hay datos anteriores que mostrar. */
    readonly failed = computed(() => this.offers.status() === 'error' && !this.hasOffers());

    /** Aviso discreto cuando falló una parte (o la actualización) y se muestra lo que sí se pudo recuperar. */
    readonly partialNotice = computed(() => {
        if (this.failed() || this.offers.status() !== 'ready') {
            return null;
        }

        const campaignsFailed = this.offers.campaignsFailed();
        const promotionsFailed = this.offers.promotionsFailed();

        if (campaignsFailed && promotionsFailed) {
            return 'No pudimos actualizar las ofertas. Te mostramos lo último que pudimos cargar.';
        }
        if (campaignsFailed) {
            return 'No pudimos cargar las campañas en este momento.';
        }
        if (promotionsFailed) {
            return 'No pudimos cargar las promociones independientes en este momento.';
        }

        return null;
    });

    /** Productos del catálogo público por id: aportan la imagen y los datos de filtro. Vacío si no cargó. */
    private readonly catalogProducts = signal<ReadonlyMap<string, Product>>(new Map());
    private readonly details = signal<Readonly<Record<string, DetailState>>>({});

    /** El banner de cada campaña con el estado de sus productos. */
    readonly blocks = computed<CampaignBlock[]>(() => this.campaigns().map(campaign => {
        const detail = this.details()[campaign.slug] ?? 'loading';

        return { campaign, state: typeof detail === 'string' ? detail : 'ready' };
    }));

    /** Las campañas, para el filtro «Campaña» del catálogo (que solo aparece con más de una). */
    readonly campaignOptions = computed<CampaignOption[]>(() => this.campaigns().map(campaign => ({ slug: campaign.slug, name: campaign.name })));

    /** Faltan los productos de alguna campaña. */
    readonly productsLoading = computed(() => this.blocks().some(block => block.state === 'loading'));

    /**
     * Todos los vinos en oferta: los de las campañas (cada promoción lleva el slug de su campaña) y después los de las
     * independientes. Un vino en varias promociones aparece una vez, con la de mayor ahorro.
     */
    readonly products = computed(() => {
        const promotions: PublicPromotion[] = [];

        for (const campaign of this.campaigns()) {
            const detail = this.details()[campaign.slug];

            if (typeof detail === 'object') {
                promotions.push(...detail.promotions.map(promotion => ({ ...promotion, campaignSlug: promotion.campaignSlug ?? campaign.slug })));
            }
        }

        return withCatalogData(buildOfferProducts([...promotions, ...this.independent()]), this.catalogProducts());
    });

    /** Portadas que no se pudieron cargar (por id de campaña): esas campañas usan la alternativa visual. */
    readonly brokenCovers = signal<ReadonlySet<string>>(new Set());

    private generation = 0;
    /** Productos ya pedidos al catálogo, para no repetirlos. */
    private readonly requestedIds = new Set<string>();

    ngOnInit(): void {
        this.offers.load().subscribe(() => this.afterLoad(false));
    }

    /** Vuelve a consultar todo ignorando lo guardado. */
    retry(): void {
        this.generation++;
        this.offers.load(true).subscribe(() => this.afterLoad(true));
    }

    /** Reintenta los productos de una sola campaña. */
    retryCampaign(campaign: PublicCampaign): void {
        this.loadDetail(campaign, this.generation);
    }

    hasCover(campaign: PublicCampaign): boolean {
        return !!campaign.coverImageUrl && !this.brokenCovers().has(campaign.id);
    }

    coverFailed(campaign: PublicCampaign): void {
        this.brokenCovers.update(current => new Set(current).add(campaign.id));
    }

    initial(campaign: PublicCampaign): string {
        return campaign.name.trim().charAt(0).toUpperCase() || 'V';
    }

    // ------------------------------------------------------------------ interno

    private afterLoad(force: boolean): void {
        const generation = this.generation;

        for (const campaign of this.campaigns()) {
            const current = this.details()[campaign.slug];

            if (force || current === undefined || current === 'failed') {
                this.loadDetail(campaign, generation);
            }
        }

        if (force) {
            this.requestedIds.clear();
        }
        this.loadCatalogProducts();
    }

    private loadDetail(campaign: PublicCampaign, generation: number): void {
        // Si ya se tiene el detalle, se sigue mostrando mientras llega el nuevo: una actualización no hace desaparecer los vinos.
        if (typeof this.details()[campaign.slug] !== 'object') {
            this.details.update(current => ({ ...current, [campaign.slug]: 'loading' }));
        }

        this.offers.getCampaign(campaign.slug).subscribe({
            next: detail => {
                if (generation === this.generation) {
                    this.details.update(current => ({ ...current, [campaign.slug]: detail }));
                    this.loadCatalogProducts();
                }
            },
            error: () => {
                if (generation === this.generation && typeof this.details()[campaign.slug] !== 'object') {
                    this.details.update(current => ({ ...current, [campaign.slug]: 'failed' }));
                }
            }
        });
    }

    /**
     * Los datos de catálogo de los vinos que están en oferta (y solo de esos), a medida que se conocen. Si falla, las
     * tarjetas muestran «Sin imagen» y faltan los filtros que dependen de él.
     */
    private loadCatalogProducts(): void {
        const ids = this.products().map(product => product.productId).filter(id => !this.requestedIds.has(id));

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
