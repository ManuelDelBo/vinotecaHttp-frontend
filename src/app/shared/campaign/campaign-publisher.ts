import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { Campaign } from '../../models/campaign';
import { AuthService } from '../../services/auth.service';
import { CampaignService } from '../../services/campaign.service';
import { PromotionService } from '../../services/promotion.service';
import { ModalService } from '../modal/modal.service';
import { ToastService } from '../toast/toast.service';
import { apiErrorMessage } from '../validation/api-error';

/** Permiso que habilita pedir y disparar el correo al publicar (lo tiene ADMIN). El backend lo vuelve a validar. */
export const SEND_EMAIL_PERMISSION = 'CAMPAIGN_SEND_EMAIL';

/**
 * Publicar una campaña: confirmación, llamada y aviso del resultado. Lo comparten el listado y el detalle para que el
 * correo se explique igual en los dos.
 *
 * El correo sale solo si la campaña tiene marcada «enviar email al publicar», quien publica tiene permiso para enviarlo y
 * la campaña ya está vigente; todo eso lo decide y lo valida el backend. Aquí solo se avisa antes (si corresponde) y se
 * cuenta después qué pasó. Un correo que no sale nunca impide ni revierte la publicación.
 */
@Service()
export class CampaignPublisher {

    private readonly service = inject(CampaignService);
    private readonly promotions = inject(PromotionService);
    private readonly auth = inject(AuthService);
    private readonly modal = inject(ModalService);
    private readonly toast = inject(ToastService);

    /** ¿Esta persona puede pedir el envío del correo? Solo sirve para mostrar u ocultar la casilla y el aviso. */
    canSendEmail(): boolean {
        return this.auth.hasPermission(SEND_EMAIL_PERMISSION);
    }

    /** Devuelve la campaña ya publicada, o null si se canceló o falló (el error ya se mostró). */
    async publish(campaign: Campaign): Promise<Campaign | null> {
        const willEmail = campaign.sendEmailOnPublish && this.canSendEmail();

        const confirmed = await this.hasNoActivePromotions(campaign)
            ? await this.confirmWithoutActivePromotions(campaign, willEmail)
            : await this.confirmPublication(campaign, willEmail);

        if (!confirmed) {
            return null;
        }

        let published: Campaign;

        try {
            published = await firstValueFrom(this.service.activate(campaign.id));
        } catch (error) {
            void this.modal.error('No se pudo publicar la campaña', apiErrorMessage(error, 'Probá de nuevo en unos instantes.'));
            return null;
        }

        this.toast.show({ variant: 'success', message: `Campaña "${published.name}" publicada.` });
        this.reportEmail(published);

        return published;
    }

    /** Si no se puede consultar, no se avisa: el recordatorio nunca impide publicar. */
    private async hasNoActivePromotions(campaign: Campaign): Promise<boolean> {
        // Sin ninguna promoción el backend rechaza la publicación y explica por qué.
        if (campaign.promotionCount === 0) {
            return false;
        }

        try {
            const page = await firstValueFrom(this.promotions.list({ campaignId: campaign.id, active: true }, { size: 1 }));
            return page.totalElements === 0;
        } catch {
            return false;
        }
    }

    private confirmPublication(campaign: Campaign, willEmail: boolean): Promise<boolean> {
        return this.modal.confirm({
            title: 'Publicar campaña',
            message: `¿Querés publicar la campaña "${campaign.name}"?`,
            detail: willEmail
                ? 'Su página pública se habilita dentro de su vigencia y sus promociones activas empiezan a aplicarse. '
                + 'Además, tiene marcada la opción «Enviar email al publicar»: se enviará un correo a los clientes con el correo '
                + 'verificado, pero solo si la campaña ya está vigente. Un correo enviado no se puede deshacer.'
                : 'Su página pública se habilita dentro de su vigencia y sus promociones activas empiezan a aplicarse. No se envía ningún correo.',
            confirmLabel: 'Publicar',
            cancelLabel: 'Cancelar',
            variant: willEmail ? 'warning' : 'confirm'
        });
    }

    /** Recordatorio: sin una promoción activa la campaña se publica, pero la tienda no la muestra. */
    private confirmWithoutActivePromotions(campaign: Campaign, willEmail: boolean): Promise<boolean> {
        const hidden = 'Si la publicás así, no va a aparecer en la tienda hasta que actives al menos una desde Promociones.';

        return this.modal.confirm({
            title: 'No hay ninguna promoción activa',
            message: `La campaña "${campaign.name}" no tiene ninguna promoción activa. ¿Querés publicarla igual?`,
            detail: willEmail
                ? `${hidden} Además, tiene marcada la opción «Enviar email al publicar»: si la campaña ya está vigente, `
                + 'el correo se enviará igual y no se puede deshacer.'
                : `${hidden} No se envía ningún correo.`,
            confirmLabel: 'Publicar igual',
            cancelLabel: 'Cancelar',
            variant: 'warning'
        });
    }

    /** Cuenta qué pasó con el correo, solo si se pidió. Si no se envió, lo dice con claridad (la campaña sí quedó publicada). */
    private reportEmail(campaign: Campaign): void {
        const outcome = campaign.emailOutcome;

        if (!outcome) {
            return;
        }

        if (outcome.code === 'STARTED') {
            this.toast.show({ variant: 'info', message: outcome.message });
            return;
        }

        void this.modal.warning('La campaña se publicó, pero el correo no se envió', outcome.message);
    }
}
