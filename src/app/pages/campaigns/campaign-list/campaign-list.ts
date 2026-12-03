import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { Campaign } from '../../../models/campaign';
import { DEFAULT_PAGE_SIZE, Page, PAGE_SIZE_OPTIONS } from '../../../models/page';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { CampaignPublisher } from '../../../shared/campaign/campaign-publisher';
import { CAMPAIGN_STATUS_LABELS } from '../../../shared/campaign/campaign-rules';
import { formatLocalDateTime } from '../../../shared/datetime/local-datetime';
import { ModalService } from '../../../shared/modal/modal.service';
import { Paginator } from '../../../shared/paginator/paginator';
import { StatusBadge } from '../../../shared/status-badge/status-badge';
import { ToastService } from '../../../shared/toast/toast.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';

/** Filtro por publicación: todas, solo las publicadas o solo las que no lo están. */
export type CampaignFilter = 'all' | 'published' | 'unpublished';

const FILTERS: { value: CampaignFilter; label: string }[] = [
    { value: 'all', label: 'Todas' },
    { value: 'published', label: 'Publicadas' },
    { value: 'unpublished', label: 'No publicadas' }
];

/**
 * Listado de campañas. Pagina en el backend (`GET /api/campaigns`, más nuevas primero) y filtra por publicación. La
 * página y el filtro viajan en la URL, así que al volver del detalle o de la edición se vuelve al mismo lugar.
 */
@Component({
    selector: 'app-campaign-list',
    imports: [RouterLink, Paginator, StatusBadge],
    templateUrl: './campaign-list.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', './campaign-list.css']
})
export class CampaignList implements OnInit {

    private readonly service = inject(CampaignService);
    private readonly auth = inject(AuthService);
    private readonly modal = inject(ModalService);
    private readonly publisher = inject(CampaignPublisher);
    private readonly toast = inject(ToastService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    readonly filters = FILTERS;
    readonly statusLabels = CAMPAIGN_STATUS_LABELS;
    readonly pageSizes = PAGE_SIZE_OPTIONS;
    readonly format = formatLocalDateTime;

    readonly filter = signal<CampaignFilter>('all');
    readonly result = signal<Page<Campaign> | null>(null);
    readonly loading = signal(false);
    readonly error = signal('');
    /** Id de la campaña cuya publicación se está cambiando (evita dobles clics). */
    readonly toggling = signal<string | null>(null);

    readonly canCreate = computed(() => this.auth.hasPermission('CAMPAIGN_CREATE'));
    readonly canRead = computed(() => this.auth.hasPermission('CAMPAIGN_READ'));
    readonly canUpdate = computed(() => this.auth.hasPermission('CAMPAIGN_UPDATE'));
    readonly canActivate = computed(() => this.auth.hasPermission('CAMPAIGN_ACTIVATE'));
    readonly canDeactivate = computed(() => this.auth.hasPermission('CAMPAIGN_DEACTIVATE'));

    private pageIndex = 0;
    private pageSize = DEFAULT_PAGE_SIZE;
    /** Para descartar respuestas viejas si se cambia de página o de filtro antes de que lleguen. */
    private requestId = 0;

    ngOnInit(): void {
        const query = this.route.snapshot.queryParamMap;
        const filter = query.get('filter');
        const page = Number(query.get('page'));
        const size = Number(query.get('size'));

        this.filter.set(filter === 'published' || filter === 'unpublished' ? filter : 'all');
        this.pageIndex = Number.isInteger(page) && page > 0 ? page : 0;
        this.pageSize = this.pageSizes.includes(size) ? size : DEFAULT_PAGE_SIZE;

        this.load();
    }

    setFilter(filter: CampaignFilter): void {
        if (filter === this.filter()) {
            return;
        }

        this.filter.set(filter);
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

    load(): void {
        const requestId = ++this.requestId;
        const active = this.filter() === 'all' ? null : this.filter() === 'published';

        this.loading.set(true);
        this.error.set('');
        this.syncUrl();

        this.service.list({ active }, { page: this.pageIndex, size: this.pageSize }).subscribe({
            next: page => {
                if (requestId !== this.requestId) {
                    return;
                }

                // Si la página pedida ya no existe (por ejemplo, se publicaron todas desde otra pantalla), se vuelve a la última.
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
                this.error.set(apiErrorMessage(error, 'No se pudieron cargar las campañas.'));
            }
        });
    }

    async toggle(campaign: Campaign): Promise<void> {
        if (this.toggling()) {
            return;
        }

        this.toggling.set(campaign.id);

        try {
            const updated = campaign.active ? await this.unpublish(campaign) : await this.publisher.publish(campaign);

            if (updated) {
                this.replace(updated);
            }
        } finally {
            this.toggling.set(null);
        }
    }

    /** Despublica tras confirmar. Devuelve la campaña actualizada, o null si se canceló o falló. */
    private async unpublish(campaign: Campaign): Promise<Campaign | null> {
        const confirmed = await this.modal.confirm({
            title: 'Despublicar campaña',
            message: `¿Querés despublicar la campaña "${campaign.name}"?`,
            detail: 'Su página pública deja de estar disponible y sus promociones activas dejan de aplicarse mientras no esté publicada.',
            confirmLabel: 'Despublicar',
            cancelLabel: 'Cancelar',
            variant: 'warning'
        });

        if (!confirmed) {
            return null;
        }

        try {
            const updated = await firstValueFrom(this.service.deactivate(campaign.id));

            this.toast.show({ variant: 'success', message: `Campaña "${updated.name}" despublicada.` });

            return updated;
        } catch (error) {
            void this.modal.error('No se pudo despublicar la campaña', apiErrorMessage(error, 'Probá de nuevo en unos instantes.'));

            return null;
        }
    }

    canToggle(campaign: Campaign): boolean {
        return campaign.active ? this.canDeactivate() : this.canActivate();
    }

    private replace(updated: Campaign): void {
        const page = this.result();

        if (!page) {
            return;
        }

        // Con un filtro por publicación, la campaña puede dejar de pertenecer al listado: se recarga en lugar de adivinar.
        if (this.filter() !== 'all') {
            this.load();
            return;
        }

        this.result.set({ ...page, items: page.items.map(item => (item.id === updated.id ? updated : item)) });
    }

    private syncUrl(): void {
        void this.router.navigate([], {
            relativeTo: this.route,
            replaceUrl: true,
            queryParams: {
                filter: this.filter() === 'all' ? null : this.filter(),
                page: this.pageIndex === 0 ? null : this.pageIndex,
                size: this.pageSize === DEFAULT_PAGE_SIZE ? null : this.pageSize
            },
            queryParamsHandling: 'merge'
        });
    }
}
