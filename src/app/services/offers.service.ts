import { HttpClient } from '@angular/common/http';
import { computed, inject, Service, signal } from '@angular/core';
import { catchError, finalize, forkJoin, map, Observable, of, shareReplay, switchMap, tap } from 'rxjs';

import { API_URL } from '../config/api';
import { OffersStatus, PublicCampaign, PublicPromotion, PublicPromotionVariant } from '../models/offers';
import { fromBackendDateTime } from '../shared/datetime/local-datetime';
import { toAbsoluteUrl } from '../shared/url/absolute-url';

/**
 * Ofertas vigentes para el público: campañas y promociones independientes. Consume los endpoints públicos del backend
 * (`GET /api/catalog/...`, sin sesión), así que sirve igual a un visitante, un cliente o el personal.
 *
 * Una sola carga compartida: el header, el home y las pantallas de ofertas llaman a {@link load} y entre todos hacen UNA
 * consulta por vez (si hay una en curso, esperan a esa; si es reciente, la reutilizan). Los datos viven en señales.
 *
 *  - Nunca falla para quien la usa: si el backend no responde, no hay ofertas (`status = 'error'`) y la pantalla simplemente
 *    no las muestra. Una falla no se guarda en caché: la siguiente carga reintenta.
 *  - Las campañas ya vienen del backend solo vigentes y con al menos una promoción visible; el orden es el del backend (la
 *    más reciente primero). Este servicio no vuelve a filtrar por fecha ni calcula precios: todo importe sale del backend.
 */
@Service()
export class OffersService {

    /** Cuánto se reutiliza una carga reciente antes de volver a preguntar (ms). */
    static readonly CACHE_MS = 60_000;
    /** Cuántas campañas se muestran en el menú del header. */
    static readonly HEADER_CAMPAIGNS = 3;

    private readonly http = inject(HttpClient);
    private readonly url = `${API_URL}/api/catalog`;

    readonly status = signal<OffersStatus>('idle');
    /** Campañas vigentes con promociones visibles, la más reciente primero. */
    readonly campaigns = signal<PublicCampaign[]>([]);
    /** Promociones vigentes que no pertenecen a ninguna campaña. */
    readonly independentPromotions = signal<PublicPromotion[]>([]);
    /** La última carga no pudo traer las campañas / las promociones (la otra parte sí pudo). */
    readonly campaignsFailed = signal(false);
    readonly promotionsFailed = signal(false);

    /** La campaña destacada del home: la más reciente. */
    readonly featuredCampaign = computed(() => this.campaigns()[0] ?? null);
    /** Las campañas del menú del header (hasta tres). */
    readonly headerCampaigns = computed(() => this.campaigns().slice(0, OffersService.HEADER_CAMPAIGNS));
    readonly hasOffers = computed(() => this.campaigns().length > 0 || this.independentPromotions().length > 0);

    /**
     * Todas las promociones vigentes con sus variantes (las independientes y las de cada campaña vigente), para mostrar el
     * beneficio en el catálogo. Vacía si no se pudo cargar: así nunca queda una oferta desactualizada a la vista.
     */
    readonly catalogPromotions = signal<PublicPromotion[]>([]);

    private inFlight: Observable<void> | null = null;
    private loadedAt = 0;
    private catalogInFlight: Observable<void> | null = null;
    private catalogLoadedAt = 0;

    /**
     * Carga las ofertas (o reutiliza lo ya cargado). Completa siempre, sin error: mirar `status` y las señales. Con
     * `force` ignora lo guardado y vuelve a consultar.
     */
    load(force = false): Observable<void> {
        if (this.inFlight) {
            return this.inFlight;
        }

        if (!force && this.status() === 'ready' && Date.now() - this.loadedAt < OffersService.CACHE_MS) {
            return of(undefined);
        }

        if (this.status() !== 'ready') {
            this.status.set('loading');
        }

        const request = forkJoin({
            campaigns: this.http.get<any[]>(`${this.url}/campaigns`).pipe(
                map(list => (list ?? []).map(campaign => this.toCampaign(campaign))),
                catchError(() => of(null))
            ),
            promotions: this.http.get<any[]>(`${this.url}/promotions`).pipe(
                map(list => (list ?? []).map(promotion => this.toPromotion(promotion))),
                catchError(() => of(null))
            )
        }).pipe(
            tap(result => this.apply(result.campaigns, result.promotions)),
            map(() => undefined),
            finalize(() => (this.inFlight = null)),
            shareReplay({ bufferSize: 1, refCount: false })
        );

        this.inFlight = request;

        return request;
    }

    /**
     * Carga (o reutiliza) todas las promociones del catálogo. Se apoya en {@link load}, así que no repite sus consultas, y trae
     * el detalle de cada campaña vigente (único lugar donde el backend entrega sus promociones con las variantes). Una consulta
     * por vez y caché de {@link CACHE_MS}; completa siempre sin error. Si algo falla, esa parte no se muestra y no se guarda en caché.
     */
    loadCatalogPromotions(): Observable<void> {
        if (this.catalogInFlight) {
            return this.catalogInFlight;
        }

        if (this.status() === 'ready' && this.catalogLoadedAt > 0 && Date.now() - this.catalogLoadedAt < OffersService.CACHE_MS) {
            return of(undefined);
        }

        const request = this.load().pipe(
            switchMap(() => {
                const campaigns = this.campaigns();
                const independent = this.independentPromotions();
                const complete = this.status() === 'ready' && !this.campaignsFailed() && !this.promotionsFailed();

                if (this.status() !== 'ready') {
                    return of({ promotions: [] as PublicPromotion[], complete: false });
                }

                return (campaigns.length === 0 ? of([] as (PublicCampaign | null)[]) : forkJoin(
                    campaigns.map(campaign => this.getCampaign(campaign.slug).pipe(catchError(() => of(null))))
                )).pipe(map(details => ({
                    promotions: [...independent, ...details.flatMap(detail => detail?.promotions ?? [])],
                    complete: complete && details.every(detail => detail !== null)
                })));
            }),
            tap(result => {
                this.catalogPromotions.set(result.promotions);
                this.catalogLoadedAt = result.complete ? Date.now() : 0;
            }),
            map(() => undefined),
            finalize(() => (this.catalogInFlight = null)),
            shareReplay({ bufferSize: 1, refCount: false })
        );

        this.catalogInFlight = request;

        return request;
    }

    /** Algo cambió en las campañas o promociones: la próxima carga vuelve a consultar. */
    invalidate(): void {
        this.loadedAt = 0;
        this.catalogLoadedAt = 0;
    }

    /** Detalle de una campaña vigente con sus promociones. Responde 404 (error HTTP) si no existe o ya no está vigente. */
    getCampaign(slug: string): Observable<PublicCampaign> {
        return this.http.get<any>(`${this.url}/campaigns/${encodeURIComponent(slug)}`).pipe(map(campaign => this.toCampaign(campaign)));
    }

    /** Promociones vigentes que hoy alcanzan a una variante (independientes y de campañas vigentes). */
    getPromotionsForVariant(variantId: string): Observable<PublicPromotion[]> {
        return this.http.get<any[]>(`${this.url}/promotions/variants/${encodeURIComponent(variantId)}`).pipe(
            map(list => (list ?? []).map(promotion => this.toPromotion(promotion)))
        );
    }

    // ------------------------------------------------------------------ interno

    private apply(campaigns: PublicCampaign[] | null, promotions: PublicPromotion[] | null): void {
        this.campaignsFailed.set(campaigns === null);
        this.promotionsFailed.set(promotions === null);

        if (campaigns === null && promotions === null) {
            // No se pudo traer nada: se conserva lo que ya hubiera y la próxima carga reintenta.
            this.status.set(this.hasOffers() ? 'ready' : 'error');
            this.loadedAt = 0;
            return;
        }

        if (campaigns !== null) {
            this.campaigns.set(campaigns);
        }
        if (promotions !== null) {
            this.independentPromotions.set(promotions);
        }

        this.status.set('ready');
        // Una carga parcial tampoco se reutiliza: la parte que falló se vuelve a pedir en la próxima.
        this.loadedAt = campaigns !== null && promotions !== null ? Date.now() : 0;
    }

    private toCampaign(campaign: any): PublicCampaign {
        return {
            id: campaign.id,
            name: campaign.name,
            description: campaign.description ?? null,
            slug: campaign.slug,
            coverImageUrl: toAbsoluteUrl(campaign.coverImageUrl),
            startAt: fromBackendDateTime(campaign.startAt),
            endAt: fromBackendDateTime(campaign.endAt),
            promotionCount: Number(campaign.promotionCount ?? 0),
            promotions: (campaign.promotions ?? []).map((promotion: any) => this.toPromotion(promotion))
        };
    }

    private toPromotion(promotion: any): PublicPromotion {
        return {
            id: promotion.id,
            name: promotion.name,
            type: promotion.type,
            detail: promotion.detail ?? '',
            startAt: fromBackendDateTime(promotion.startAt),
            endAt: fromBackendDateTime(promotion.endAt),
            campaignSlug: promotion.campaignSlug ?? null,
            variants: (promotion.variants ?? []).map((variant: any) => this.toVariant(variant))
        };
    }

    private toVariant(variant: any): PublicPromotionVariant {
        return {
            variantId: variant.variantId,
            productId: variant.productId,
            productName: variant.productName,
            attribute: variant.attribute,
            price: Number(variant.price),
            previewQuantity: Number(variant.previewQuantity),
            previewOriginalTotal: Number(variant.previewOriginalTotal),
            previewFinalTotal: Number(variant.previewFinalTotal),
            previewDiscount: Number(variant.previewDiscount)
        };
    }
}
