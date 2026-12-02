import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { Campaign } from '../../../models/campaign';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { CampaignPublisher } from '../../../shared/campaign/campaign-publisher';
import { CAMPAIGN_STATUS_LABELS, campaignPublicPath } from '../../../shared/campaign/campaign-rules';
import { formatLocalDateTime } from '../../../shared/datetime/local-datetime';
import { ModalService } from '../../../shared/modal/modal.service';
import { StatusBadge } from '../../../shared/status-badge/status-badge';
import { ToastService } from '../../../shared/toast/toast.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { CampaignPromotions } from '../campaign-promotions/campaign-promotions';

/**
 * Detalle de una campaña: datos, estado, publicación (con el correo opcional al publicar, ver CampaignPublisher), portada y sus
 * promociones (quitar o incorporar una existente).
 */
@Component({
    selector: 'app-campaign-detail',
    imports: [RouterLink, StatusBadge, CampaignPromotions],
    templateUrl: './campaign-detail.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', './campaign-detail.css']
})
export class CampaignDetail implements OnInit {

    private readonly service = inject(CampaignService);
    private readonly auth = inject(AuthService);
    private readonly modal = inject(ModalService);
    private readonly publisher = inject(CampaignPublisher);
    private readonly toast = inject(ToastService);
    private readonly route = inject(ActivatedRoute);

    readonly statusLabels = CAMPAIGN_STATUS_LABELS;
    readonly format = formatLocalDateTime;
    readonly publicPath = campaignPublicPath;

    readonly campaign = signal<Campaign | null>(null);
    readonly loading = signal(false);
    readonly error = signal('');
    readonly toggling = signal(false);

    readonly canUpdate = computed(() => this.auth.hasPermission('CAMPAIGN_UPDATE'));
    readonly canSendEmail = computed(() => this.publisher.canSendEmail());
    readonly canToggle = computed(() => {
        const campaign = this.campaign();

        return !!campaign && this.auth.hasPermission(campaign.active ? 'CAMPAIGN_DEACTIVATE' : 'CAMPAIGN_ACTIVATE');
    });

    private id = '';

    ngOnInit(): void {
        this.id = this.route.snapshot.paramMap.get('id') ?? '';
        this.load();
    }

    load(): void {
        this.loading.set(true);
        this.error.set('');

        this.service.getById(this.id).subscribe({
            next: campaign => {
                this.campaign.set(campaign);
                this.loading.set(false);
            },
            error: error => {
                this.loading.set(false);
                this.error.set(apiErrorMessage(error, 'No se pudo cargar la campaña.'));
            }
        });
    }

    /** Vuelve a leer la campaña sin ocultar la pantalla (cuenta de promociones). */
    refresh(): void {
        this.service.getById(this.id).subscribe({
            next: campaign => this.campaign.set(campaign),
            error: () => undefined
        });
    }

    async toggle(): Promise<void> {
        const campaign = this.campaign();

        if (!campaign || this.toggling()) {
            return;
        }

        this.toggling.set(true);

        try {
            const updated = campaign.active ? await this.unpublish(campaign) : await this.publisher.publish(campaign);

            if (updated) {
                this.campaign.set(updated);
            }
        } finally {
            this.toggling.set(false);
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
}
