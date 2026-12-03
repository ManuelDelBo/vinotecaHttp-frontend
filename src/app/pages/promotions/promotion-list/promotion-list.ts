import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { Campaign } from '../../../models/campaign';
import { DEFAULT_PAGE_SIZE, Page, PAGE_SIZE_OPTIONS } from '../../../models/page';
import { Promotion, PromotionFilters } from '../../../models/promotion';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { PromotionService } from '../../../services/promotion.service';
import { formatLocalDateTime } from '../../../shared/datetime/local-datetime';
import { Paginator } from '../../../shared/paginator/paginator';
import { EffectiveState, PROMOTION_TYPE_LABELS, promotionEffectiveState, scopeSummary } from '../../../shared/promotion/promotion-labels';
import { StatusBadge } from '../../../shared/status-badge/status-badge';
import { apiErrorMessage } from '../../../shared/validation/api-error';

/** Filtro por activación: todas, solo las activas o solo las inactivas (`active` del backend). */
export type PromotionStateFilter = 'all' | 'active' | 'inactive';

/** Origen: sin filtro, solo las independientes (`independent=true`) o las de una campaña (`campaignId`). */
export const ORIGIN_ALL = '';
export const ORIGIN_INDEPENDENT = 'independent';

const STATE_FILTERS: { value: PromotionStateFilter; label: string }[] = [
    { value: 'all', label: 'Todas' },
    { value: 'active', label: 'Activas' },
    { value: 'inactive', label: 'Inactivas' }
];

/** Cuántas campañas se ofrecen en el selector (alcanza de sobra; si hubiera más, se avisa). */
const CAMPAIGN_OPTIONS_SIZE = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Listado de promociones. Pagina en el backend (`GET /api/promotions`, más nuevas primero) y filtra SOLO con lo que el
 * backend soporta: activación (`active`) y origen (`independent` o `campaignId`), combinables entre sí. No hay filtros
 * en el cliente: filtrar una sola página daría resultados engañosos. Filtros y página viajan en la URL, así que al
 * volver del detalle o de la edición se vuelve al mismo lugar.
 */
@Component({
    selector: 'app-promotion-list',
    imports: [RouterLink, Paginator, StatusBadge],
    templateUrl: './promotion-list.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', './promotion-list.css']
})
export class PromotionList implements OnInit {

    private readonly service = inject(PromotionService);
    private readonly campaignService = inject(CampaignService);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    readonly stateFilters = STATE_FILTERS;
    readonly typeLabels = PROMOTION_TYPE_LABELS;
    readonly pageSizes = PAGE_SIZE_OPTIONS;
    readonly format = formatLocalDateTime;
    readonly scopeSummary = scopeSummary;
    readonly originAll = ORIGIN_ALL;
    readonly originIndependent = ORIGIN_INDEPENDENT;

    readonly stateFilter = signal<PromotionStateFilter>('all');
    /** '' (todas), 'independent' o el id de una campaña. */
    readonly origin = signal<string>(ORIGIN_ALL);
    readonly result = signal<Page<Promotion> | null>(null);
    readonly loading = signal(false);
    readonly error = signal('');

    readonly campaigns = signal<Campaign[]>([]);
    readonly campaignsTruncated = signal(false);

    readonly canCreate = computed(() => this.auth.hasPermission('PROMOTION_CREATE'));
    readonly canRead = computed(() => this.auth.hasPermission('PROMOTION_READ'));
    readonly canUpdate = computed(() => this.auth.hasPermission('PROMOTION_UPDATE'));
    readonly canListCampaigns = computed(() => this.auth.hasPermission('CAMPAIGN_LIST'));
    readonly canReadCampaigns = computed(() => this.auth.hasPermission('CAMPAIGN_READ'));

    /** Las campañas por id: sirven para el estado efectivo (una promoción de campaña se aplica solo si la campaña lo permite). */
    private readonly campaignById = computed(() => new Map(this.campaigns().map(campaign => [campaign.id, campaign])));

    /** La campaña elegida en el filtro, si ya se conoce. */
    readonly selectedCampaign = computed(() => this.campaignById().get(this.origin()) ?? null);

    /** ¿El origen elegido es una campaña (y no «todas» ni «independientes»)? */
    readonly originIsCampaign = computed(() => this.origin() !== ORIGIN_ALL && this.origin() !== ORIGIN_INDEPENDENT);

    private pageIndex = 0;
    private pageSize = DEFAULT_PAGE_SIZE;
    /** Para descartar respuestas viejas si se cambia de página o de filtro antes de que lleguen. */
    private requestId = 0;

    ngOnInit(): void {
        const query = this.route.snapshot.queryParamMap;
        const active = query.get('active');
        const campaignId = query.get('campaignId');
        const page = Number(query.get('page'));
        const size = Number(query.get('size'));

        this.stateFilter.set(active === 'true' ? 'active' : active === 'false' ? 'inactive' : 'all');
        // Si vienen los dos, manda la campaña; un id que no es un UUID se ignora (el backend respondería 400).
        this.origin.set(campaignId && UUID.test(campaignId)
            ? campaignId
            : query.get('independent') === 'true' ? ORIGIN_INDEPENDENT : ORIGIN_ALL);
        this.pageIndex = Number.isInteger(page) && page > 0 ? page : 0;
        this.pageSize = this.pageSizes.includes(size) ? size : DEFAULT_PAGE_SIZE;

        this.loadCampaigns();
        this.load();
    }

    // ------------------------------------------------------------------ filtros

    setStateFilter(filter: PromotionStateFilter): void {
        if (filter === this.stateFilter()) {
            return;
        }

        this.stateFilter.set(filter);
        this.pageIndex = 0;
        this.load();
    }

    setOrigin(origin: string): void {
        if (origin === this.origin()) {
            return;
        }

        this.origin.set(origin);
        this.pageIndex = 0;
        this.load();
    }

    /** Hay algún filtro puesto. */
    hasFilters(): boolean {
        return this.stateFilter() !== 'all' || this.origin() !== ORIGIN_ALL;
    }

    clearFilters(): void {
        this.stateFilter.set('all');
        this.origin.set(ORIGIN_ALL);
        this.pageIndex = 0;
        this.load();
    }

    goToPage(page: number): void {
        this.pageIndex = page;
        this.load();
    }

    changeSize(size: number): void {
        this.pageSize = size;
        this.pageIndex = 0;
        this.load();
    }

    // ------------------------------------------------------------------ datos

    load(): void {
        const requestId = ++this.requestId;

        this.loading.set(true);
        this.error.set('');
        this.syncUrl();

        this.service.list(this.filters(), { page: this.pageIndex, size: this.pageSize }).subscribe({
            next: page => {
                if (requestId !== this.requestId) {
                    return;
                }

                // Si la página pedida ya no existe (por ejemplo, se borraron resultados desde otra pantalla), se vuelve a la última.
                if (page.items.length === 0 && page.totalPages > 0 && this.pageIndex >= page.totalPages) {
                    this.pageIndex = page.totalPages - 1;
                    this.load();
                    return;
                }

                this.result.set(page);
                this.loading.set(false);
            },
            error: error => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.result.set(null);
                this.loading.set(false);
                this.error.set(apiErrorMessage(error, 'No se pudieron cargar las promociones.'));
            }
        });
    }

    /** Las campañas para el selector y para saber el estado de cada promoción de campaña. Si falla, el listado sigue funcionando. */
    private loadCampaigns(): void {
        if (!this.canListCampaigns()) {
            return;
        }

        this.campaignService.list({}, { page: 0, size: CAMPAIGN_OPTIONS_SIZE }).subscribe({
            next: page => {
                this.campaigns.set(page.items);
                this.campaignsTruncated.set(page.totalElements > page.items.length);
            },
            error: () => undefined
        });
    }

    private filters(): PromotionFilters {
        const state = this.stateFilter();
        const origin = this.origin();

        return {
            active: state === 'all' ? null : state === 'active',
            campaignId: this.originIsCampaign() ? origin : null,
            independent: origin === ORIGIN_INDEPENDENT ? true : null
        };
    }

    /** Estado efectivo: si la campaña no se conoce (no se pudo o no se puede consultar), queda «campaña sin verificar». */
    effective(promotion: Promotion): EffectiveState {
        return promotionEffectiveState(promotion, promotion.campaignId ? this.campaignById().get(promotion.campaignId) : null);
    }

    /** Qué mostrar cuando no hay resultados. */
    emptyMessage(): string {
        if (!this.hasFilters()) {
            return 'Todavía no hay promociones.';
        }

        return 'No hay promociones con estos filtros.';
    }

    private syncUrl(): void {
        const origin = this.origin();
        const state = this.stateFilter();

        void this.router.navigate([], {
            relativeTo: this.route,
            replaceUrl: true,
            queryParams: {
                active: state === 'all' ? null : state === 'active' ? 'true' : 'false',
                campaignId: this.originIsCampaign() ? origin : null,
                independent: origin === ORIGIN_INDEPENDENT ? 'true' : null,
                page: this.pageIndex === 0 ? null : this.pageIndex,
                size: this.pageSize === DEFAULT_PAGE_SIZE ? null : this.pageSize
            },
            queryParamsHandling: 'merge'
        });
    }
}
