import { RouterLink } from '@angular/router';
import { Component, OnChanges, SimpleChanges, computed, inject, input, output, signal } from '@angular/core';

import { Campaign } from '../../../models/campaign';
import { Page, PAGE_SIZE_OPTIONS } from '../../../models/page';
import { Promotion } from '../../../models/promotion';
import { AuthService } from '../../../services/auth.service';
import { PromotionService } from '../../../services/promotion.service';
import { formatLocalDateTime, periodProblem } from '../../../shared/datetime/local-datetime';
import { ModalService } from '../../../shared/modal/modal.service';
import { Paginator } from '../../../shared/paginator/paginator';
import { EffectiveState, PROMOTION_TYPE_LABELS, promotionEffectiveState, scopeSummary } from '../../../shared/promotion/promotion-labels';
import { StatusBadge } from '../../../shared/status-badge/status-badge';
import { ToastService } from '../../../shared/toast/toast.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';

const LIST_SIZE = PAGE_SIZE_OPTIONS[0];

/**
 * Promociones de una campaña: las que tiene, quitar una (queda independiente, sin eliminarla ni desactivarla) e
 * incorporar una promoción independiente que ya existe. Usa solo endpoints de promociones existentes:
 * `GET /api/promotions` (`PROMOTION_LIST`) y `PUT /api/promotions/{id}` (`PROMOTION_UPDATE`). Distingue «activa» de
 * «aplicándose» con el estado de esta campaña.
 */
@Component({
    selector: 'app-campaign-promotions',
    imports: [Paginator, StatusBadge, RouterLink],
    templateUrl: './campaign-promotions.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', './campaign-promotions.css']
})
export class CampaignPromotions implements OnChanges {

    private readonly promotions = inject(PromotionService);
    private readonly auth = inject(AuthService);
    private readonly modal = inject(ModalService);
    private readonly toast = inject(ToastService);

    readonly campaign = input.required<Campaign>();
    /** Avisa que cambió la cantidad de promociones de la campaña (para que el detalle la recargue). */
    readonly changed = output<void>();

    readonly typeLabels = PROMOTION_TYPE_LABELS;
    readonly format = formatLocalDateTime;
    readonly scopeSummary = scopeSummary;

    readonly canList = computed(() => this.auth.hasPermission('PROMOTION_LIST'));
    readonly canManage = computed(() => this.auth.hasPermission('PROMOTION_UPDATE'));
    readonly canCreate = computed(() => this.auth.hasPermission('PROMOTION_CREATE'));
    readonly canRead = computed(() => this.auth.hasPermission('PROMOTION_READ'));

    /** Para volver a la campaña después de editar una de sus promociones. */
    readonly editQueryParams = computed(() => ({ returnUrl: `/management/campaigns/${this.campaign().id}` }));

    /**
     * La campaña está publicada y vigente pero ninguna de sus promociones se aplica, así que la tienda no la muestra.
     * Solo se afirma cuando están todas a la vista.
     */
    nothingPublished(): boolean {
        const page = this.current();

        return this.campaign().status === 'ACTIVE' && !!page && page.items.length > 0 && page.totalElements === page.items.length
            && page.items.every(promotion => !this.effective(promotion).applies);
    }

    /** Una campaña vencida no admite promociones nuevas: su vigencia ya no tiene un fin futuro. */
    readonly canCreateHere = computed(() => this.canCreate() && this.campaign().status !== 'EXPIRED');

    /** Alta de una promoción dentro de esta campaña: el formulario la precarga y la bloquea, y al guardar vuelve acá. */
    readonly createQueryParams = computed(() => ({
        campaignId: this.campaign().id,
        returnUrl: `/management/campaigns/${this.campaign().id}`
    }));

    // ---- las de la campaña
    readonly current = signal<Page<Promotion> | null>(null);
    readonly loading = signal(false);
    readonly error = signal('');
    readonly busyId = signal<string | null>(null);

    // ---- incorporar una existente
    readonly picking = signal(false);
    readonly candidates = signal<Page<Promotion> | null>(null);
    readonly loadingCandidates = signal(false);
    readonly candidatesError = signal('');

    private currentPage = 0;
    private candidatesPage = 0;
    private currentRequest = 0;
    private candidatesRequest = 0;
    private loadedFor: string | null = null;

    ngOnChanges(changes: SimpleChanges): void {
        const campaign = this.campaign();

        // Se recarga al llegar la campaña, no cada vez que cambia un dato suyo (por ejemplo, tras publicarla).
        if (changes['campaign'] && this.loadedFor !== campaign.id && this.canList()) {
            this.loadedFor = campaign.id;
            this.loadCurrent();
        }
    }

    effective(promotion: Promotion): EffectiveState {
        return promotionEffectiveState(promotion, this.campaign());
    }

    // ------------------------------------------------------------------ las promociones de la campaña

    loadCurrent(page = this.currentPage): void {
        const requestId = ++this.currentRequest;

        this.currentPage = page;
        this.loading.set(true);
        this.error.set('');

        this.promotions.list({ campaignId: this.campaign().id }, { page, size: LIST_SIZE }).subscribe({
            next: result => {
                if (requestId !== this.currentRequest) {
                    return;
                }

                if (result.items.length === 0 && result.totalPages > 0 && page >= result.totalPages) {
                    this.loadCurrent(result.totalPages - 1);
                    return;
                }

                this.current.set(result);
                this.loading.set(false);
            },
            error: error => {
                if (requestId !== this.currentRequest) {
                    return;
                }

                this.loading.set(false);
                this.error.set(apiErrorMessage(error, 'No se pudieron cargar las promociones de la campaña.'));
            }
        });
    }

    async detach(promotion: Promotion): Promise<void> {
        if (this.busyId()) {
            return;
        }

        const confirmed = await this.modal.confirm({
            title: 'Quitar de la campaña',
            message: `¿Querés quitar la promoción "${promotion.name}" de la campaña "${this.campaign().name}"?`,
            detail: 'La promoción no se elimina ni se desactiva: queda independiente y seguirá aplicándose si está activa y vigente.',
            confirmLabel: 'Quitar de la campaña',
            cancelLabel: 'Cancelar',
            variant: 'confirm'
        });

        if (!confirmed) {
            return;
        }

        this.busyId.set(promotion.id);

        this.promotions.detachFromCampaign(promotion).subscribe({
            next: updated => {
                this.busyId.set(null);
                this.toast.show({
                    variant: 'success',
                    message: `"${updated.name}" ya no pertenece a la campaña.`,
                    detail: 'Sigue existiendo como promoción independiente.'
                });
                this.afterChange();
            },
            error: error => {
                this.busyId.set(null);
                void this.modal.error('No se pudo quitar la promoción', apiErrorMessage(error, 'Probá de nuevo en unos instantes.'));
            }
        });
    }

    // ------------------------------------------------------------------ incorporar una existente

    togglePicker(): void {
        const open = !this.picking();

        this.picking.set(open);

        if (open) {
            this.loadCandidates(0);
        }
    }

    loadCandidates(page = this.candidatesPage): void {
        const requestId = ++this.candidatesRequest;

        this.candidatesPage = page;
        this.loadingCandidates.set(true);
        this.candidatesError.set('');

        this.promotions.list({ independent: true }, { page, size: LIST_SIZE }).subscribe({
            next: result => {
                if (requestId !== this.candidatesRequest) {
                    return;
                }

                if (result.items.length === 0 && result.totalPages > 0 && page >= result.totalPages) {
                    this.loadCandidates(result.totalPages - 1);
                    return;
                }

                this.candidates.set(result);
                this.loadingCandidates.set(false);
            },
            error: error => {
                if (requestId !== this.candidatesRequest) {
                    return;
                }

                this.loadingCandidates.set(false);
                this.candidatesError.set(apiErrorMessage(error, 'No se pudieron cargar las promociones independientes.'));
            }
        });
    }

    /** Por qué una promoción no se puede incorporar (vigencia fuera de la campaña o ya vencida), o null si se puede. */
    incorporateProblem(promotion: Promotion): string | null {
        if (promotion.status === 'EXPIRED') {
            return 'Ya venció.';
        }

        const campaign = this.campaign();

        return periodProblem(promotion.startAt, promotion.endAt, { within: { startAt: campaign.startAt, endAt: campaign.endAt } }) === 'OUTSIDE_PARENT'
            ? 'Su vigencia se sale de la de la campaña.'
            : null;
    }

    async incorporate(promotion: Promotion): Promise<void> {
        if (this.busyId() || this.incorporateProblem(promotion)) {
            return;
        }

        const campaign = this.campaign();
        const applying = campaign.status === 'ACTIVE';

        const confirmed = await this.modal.confirm({
            title: 'Incorporar a la campaña',
            message: `¿Querés incorporar la promoción "${promotion.name}" a la campaña "${campaign.name}"?`,
            detail: applying
                ? 'Su estado no cambia. Como la campaña está publicada y vigente, si la promoción está activa y vigente empieza a aplicarse con la campaña.'
                : 'Su estado no cambia. Mientras la campaña no esté publicada y vigente, la promoción no se aplica.',
            confirmLabel: 'Incorporar',
            cancelLabel: 'Cancelar',
            variant: 'confirm'
        });

        if (!confirmed) {
            return;
        }

        this.busyId.set(promotion.id);

        this.promotions.assignToCampaign(promotion, campaign.id).subscribe({
            next: updated => {
                this.busyId.set(null);
                this.toast.show({ variant: 'success', message: `"${updated.name}" se incorporó a la campaña.` });
                this.loadCandidates();
                this.afterChange();
            },
            error: error => {
                this.busyId.set(null);
                void this.modal.error('No se pudo incorporar la promoción', apiErrorMessage(error, 'Probá de nuevo en unos instantes.'));
            }
        });
    }

    private afterChange(): void {
        this.loadCurrent();
        this.changed.emit();
    }
}
