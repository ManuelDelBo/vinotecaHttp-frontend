import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { Campaign } from '../../../models/campaign';
import { Promotion } from '../../../models/promotion';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { PromotionService } from '../../../services/promotion.service';
import { formatLocalDateTime } from '../../../shared/datetime/local-datetime';
import { ModalService } from '../../../shared/modal/modal.service';
import {
    EffectiveState,
    PROMOTION_TYPE_LABELS,
    promotionConditions,
    promotionEffectiveState
} from '../../../shared/promotion/promotion-labels';
import { StatusBadge } from '../../../shared/status-badge/status-badge';
import { ToastService } from '../../../shared/toast/toast.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { PromotionScopes } from '../scopes/promotion-scopes';

/**
 * Detalle de una promoción: datos, condiciones, vigencia, estado de activación y estado efectivo (con el motivo si no se
 * aplica), campaña, variantes y alcances (solo lectura). Permite activarla y desactivarla, siempre con confirmación; las
 * reglas (vigente, con alcances, precios fijos completos) las decide el backend y sus rechazos se muestran tal cual.
 */
@Component({
    selector: 'app-promotion-detail',
    imports: [RouterLink, StatusBadge, PromotionScopes],
    templateUrl: './promotion-detail.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', './promotion-detail.css']
})
export class PromotionDetail implements OnInit {

    private readonly service = inject(PromotionService);
    private readonly campaigns = inject(CampaignService);
    private readonly auth = inject(AuthService);
    private readonly modal = inject(ModalService);
    private readonly toast = inject(ToastService);
    private readonly route = inject(ActivatedRoute);

    readonly typeLabels = PROMOTION_TYPE_LABELS;
    readonly format = formatLocalDateTime;
    readonly conditions = promotionConditions;

    readonly promotion = signal<Promotion | null>(null);
    /** La campaña de la promoción, solo si se pudo consultar (permiso y respuesta); si no, el estado queda «sin verificar». */
    readonly campaign = signal<Campaign | null>(null);
    readonly loading = signal(false);
    readonly error = signal('');
    readonly toggling = signal(false);

    readonly canList = computed(() => this.auth.hasPermission('PROMOTION_LIST'));
    readonly canUpdate = computed(() => this.auth.hasPermission('PROMOTION_UPDATE'));
    readonly canReadCampaign = computed(() => this.auth.hasPermission('CAMPAIGN_READ'));
    readonly canToggle = computed(() => {
        const promotion = this.promotion();

        return !!promotion && this.auth.hasPermission(promotion.active ? 'PROMOTION_DEACTIVATE' : 'PROMOTION_ACTIVATE');
    });

    readonly effective = computed<EffectiveState | null>(() => {
        const promotion = this.promotion();

        return promotion ? promotionEffectiveState(promotion, this.campaign()) : null;
    });

    /** Las variantes puntuales sin precio promocional (en precio fijo bloquean la activación). */
    readonly variantsWithoutPrice = computed(() => {
        const promotion = this.promotion();

        return promotion && promotion.type === 'FIXED_PRICE' ? promotion.variants.filter(variant => variant.fixedPrice === null).length : 0;
    });

    private id = '';
    private requestId = 0;

    ngOnInit(): void {
        this.id = this.route.snapshot.paramMap.get('id') ?? '';
        this.load();
    }

    load(): void {
        const requestId = ++this.requestId;

        this.loading.set(true);
        this.error.set('');

        this.service.getById(this.id).subscribe({
            next: promotion => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.promotion.set(promotion);
                this.loading.set(false);
                this.loadCampaign(promotion);
            },
            error: error => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.loading.set(false);
                this.error.set(apiErrorMessage(error, 'No se pudo cargar la promoción.'));
            }
        });
    }

    hasScopes(promotion: Promotion): boolean {
        return promotion.variants.length > 0 || promotion.scopes.length > 0;
    }

    /** Alcances agregados o quitados: la promoción ya viene actualizada del backend. */
    onScopesChanged(updated: Promotion): void {
        this.promotion.set(updated);
    }

    // ------------------------------------------------------------------ activar y desactivar

    async toggle(): Promise<void> {
        const promotion = this.promotion();

        if (!promotion || this.toggling()) {
            return;
        }

        const activating = !promotion.active;
        const confirmed = await this.modal.confirm({
            title: activating ? 'Activar promoción' : 'Desactivar promoción',
            message: activating
                ? `¿Querés activar la promoción "${promotion.name}"?`
                : `¿Querés desactivar la promoción "${promotion.name}"?`,
            detail: activating
                ? 'Empieza a aplicarse en los precios mientras esté vigente'
                + (promotion.campaignId ? ' y su campaña esté publicada y vigente.' : '.')
                : 'Deja de aplicarse en los precios de inmediato. Podés volver a activarla cuando quieras.',
            confirmLabel: activating ? 'Activar' : 'Desactivar',
            cancelLabel: 'Cancelar',
            variant: activating ? 'confirm' : 'warning'
        });

        if (!confirmed) {
            return;
        }

        this.toggling.set(true);

        try {
            const updated = await firstValueFrom(activating ? this.service.activate(promotion.id) : this.service.deactivate(promotion.id));

            this.promotion.set(updated);
            this.toast.show({
                variant: 'success',
                message: activating ? `Promoción "${updated.name}" activada.` : `Promoción "${updated.name}" desactivada.`
            });
        } catch (error) {
            void this.modal.error(
                activating ? 'No se pudo activar la promoción' : 'No se pudo desactivar la promoción',
                apiErrorMessage(error, 'Probá de nuevo en unos instantes.')
            );
        } finally {
            this.toggling.set(false);
        }
    }

    private loadCampaign(promotion: Promotion): void {
        this.campaign.set(null);

        if (!promotion.campaignId || !this.canReadCampaign()) {
            return;
        }

        this.campaigns.getById(promotion.campaignId).subscribe({
            next: campaign => {
                if (this.promotion()?.campaignId === campaign.id) {
                    this.campaign.set(campaign);
                }
            },
            error: () => undefined
        });
    }
}
