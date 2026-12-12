import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { map, Observable, tap } from 'rxjs';

import { API_URL } from '../config/api';
import { Campaign, CampaignFilters, CampaignRequest, PublishEmailOutcome, ScheduleStatus } from '../models/campaign';
import { Page, PageRequest } from '../models/page';
import { fromBackendDateTime, toBackendDateTime } from '../shared/datetime/local-datetime';
import { BackendPage, fromBackendPage, pageParams } from '../shared/pagination/page-utils';
import { OffersService } from './offers.service';

/**
 * Administración de campañas (`/api/campaigns`). Cada método usa un endpoint existente del backend; los permisos
 * (`CAMPAIGN_*`) los exige el backend y las pantallas los usan solo para mostrar u ocultar acciones.
 *
 * Las fechas son «fecha y hora local de Argentina» sin zona: se envían y se reciben como `AAAA-MM-DDTHH:mm:ss`, sin
 * convertir (ver shared/datetime/local-datetime.ts).
 */
/** Cómo responde el backend (las fechas llegan como texto ISO y varios campos pueden faltar). */
interface CampaignResponse {
    id: string;
    name: string;
    description?: string | null;
    slug: string;
    coverImageUrl?: string | null;
    startAt: string;
    endAt: string;
    active?: boolean | null;
    status: ScheduleStatus;
    promotionCount?: number | string | null;
    sendEmailOnPublish?: boolean | null;
    emailOutcome?: Partial<PublishEmailOutcome> & Pick<PublishEmailOutcome, 'code'> | null;
    createdAt: string;
    updatedAt: string;
}

@Service()
export class CampaignService {

    private http: HttpClient = inject(HttpClient);
    private offers = inject(OffersService);
    private url = `${API_URL}/api/campaigns`;

    /** Orden de los listados: las más nuevas primero (el mismo que usa el backend por defecto). */
    static readonly SORT = 'id,desc';

    list(filters: CampaignFilters = {}, request: Partial<PageRequest> = {}): Observable<Page<Campaign>> {
        let params = new HttpParams({ fromObject: pageParams(request, CampaignService.SORT) });

        if (filters.active !== null && filters.active !== undefined) {
            params = params.set('active', String(filters.active));
        }

        return this.http.get<BackendPage<CampaignResponse>>(this.url, { params }).pipe(
            map(body => fromBackendPage(body, campaign => this.toCampaign(campaign)))
        );
    }

    getById(id: string): Observable<Campaign> {
        return this.http.get<CampaignResponse>(`${this.url}/${id}`).pipe(map(campaign => this.toCampaign(campaign)));
    }

    create(request: CampaignRequest): Observable<Campaign> {
        return this.http.post<CampaignResponse>(this.url, this.toBody(request)).pipe(map(campaign => this.toCampaign(campaign)), this.saved());
    }

    update(id: string, request: CampaignRequest): Observable<Campaign> {
        return this.http.put<CampaignResponse>(`${this.url}/${id}`, this.toBody(request)).pipe(map(campaign => this.toCampaign(campaign)), this.saved());
    }

    /**
     * Publica la campaña. El backend exige al menos una promoción asociada y vigencia futura. Si la campaña tiene marcada
     * «enviar email al publicar», quien tenga permiso y esté vigente la campaña dispara el correo; `emailOutcome` cuenta qué pasó.
     */
    activate(id: string): Observable<Campaign> {
        return this.http.post<CampaignResponse>(`${this.url}/${id}/activate`, {}).pipe(map(campaign => this.toCampaign(campaign)), this.saved());
    }

    deactivate(id: string): Observable<Campaign> {
        return this.http.post<CampaignResponse>(`${this.url}/${id}/deactivate`, {}).pipe(map(campaign => this.toCampaign(campaign)), this.saved());
    }

    /** Sube (o reemplaza) la portada: JPG, PNG o WEBP de hasta 5 MB. La campaña tiene que existir. */
    uploadCover(id: string, file: File): Observable<Campaign> {
        const formData = new FormData();

        formData.append('file', file, file.name);

        return this.http.post<CampaignResponse>(`${this.url}/${id}/cover`, formData).pipe(map(campaign => this.toCampaign(campaign)), this.saved());
    }

    removeCover(id: string): Observable<Campaign> {
        return this.http.delete<CampaignResponse>(`${this.url}/${id}/cover`).pipe(map(campaign => this.toCampaign(campaign)), this.saved());
    }

    /** Después de cada cambio, la tienda vuelve a consultar las ofertas en lugar de usar las guardadas. */
    private saved<T>() {
        return tap<T>(() => this.offers.invalidate());
    }

    // ------------------------------------------------------------------ conversiones

    private toBody(request: CampaignRequest): Record<string, unknown> {
        const slug = request.slug?.trim();
        const description = request.description?.trim();

        return {
            name: request.name.trim(),
            description: description ? description : null,
            // Sin slug el backend lo genera (alta) o conserva el actual (edición): no se envía vacío.
            ...(slug ? { slug } : {}),
            startAt: toBackendDateTime(request.startAt),
            endAt: toBackendDateTime(request.endAt),
            // Solo se manda si la persona puede decidirlo: sin valor el backend conserva el actual (el permiso lo valida él).
            ...(request.sendEmailOnPublish === undefined ? {} : { sendEmailOnPublish: request.sendEmailOnPublish })
        };
    }

    private toCampaign(campaign: CampaignResponse): Campaign {
        return {
            id: campaign.id,
            name: campaign.name,
            description: campaign.description ?? null,
            slug: campaign.slug,
            coverImageUrl: this.toAbsoluteUrl(campaign.coverImageUrl),
            startAt: fromBackendDateTime(campaign.startAt),
            endAt: fromBackendDateTime(campaign.endAt),
            active: !!campaign.active,
            status: campaign.status,
            promotionCount: Number(campaign.promotionCount ?? 0),
            sendEmailOnPublish: !!campaign.sendEmailOnPublish,
            emailOutcome: campaign.emailOutcome
                ? {
                    code: campaign.emailOutcome.code,
                    message: campaign.emailOutcome.message ?? '',
                    recipients: campaign.emailOutcome.recipients ?? null
                }
                : null,
            createdAt: fromBackendDateTime(campaign.createdAt),
            updatedAt: fromBackendDateTime(campaign.updatedAt)
        };
    }

    private toAbsoluteUrl(url: string | null | undefined): string | null {
        if (!url) {
            return null;
        }

        return url.startsWith('http') ? url : `${API_URL}${url}`;
    }
}
