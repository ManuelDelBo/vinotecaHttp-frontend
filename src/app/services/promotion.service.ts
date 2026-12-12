import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { map, Observable, tap } from 'rxjs';

import { API_URL } from '../config/api';
import { ScheduleStatus } from '../models/campaign';
import { Page, PageRequest } from '../models/page';
import {
    Promotion,
    PromotionFilters,
    PromotionRequest,
    PromotionScope,
    PromotionScopeRequest,
    PromotionScopeType,
    PromotionType,
    PromotionVariantRequest
} from '../models/promotion';
import { fromBackendDateTime, toBackendDateTime } from '../shared/datetime/local-datetime';
import { BackendPage, fromBackendPage, pageParams } from '../shared/pagination/page-utils';
import { OffersService } from './offers.service';

/** Cómo responde el backend: los importes pueden llegar como número o texto y varios campos pueden faltar. */
interface PromotionScopeResponse {
    type: PromotionScopeType;
    targetId: string;
    targetName: string;
}

interface PromotionVariantResponse {
    variantId: string;
    productId: string;
    productName: string;
    attribute: string;
    price: number | string;
    fixedPrice?: number | string | null;
    participating?: boolean | null;
}

interface PromotionResponse {
    id: string;
    name: string;
    type: PromotionType;
    discountValue?: number | string | null;
    buyQty?: number | null;
    payQty?: number | null;
    detail?: string | null;
    startAt: string;
    endAt: string;
    active?: boolean | null;
    status: ScheduleStatus;
    campaignId?: string | null;
    campaignName?: string | null;
    campaignSlug?: string | null;
    scopes?: PromotionScopeResponse[] | null;
    variants?: PromotionVariantResponse[] | null;
    createdAt: string;
    updatedAt: string;
}

/**
 * Administración de promociones (`/api/promotions`). Cada método usa un endpoint existente del backend; los permisos
 * (`PROMOTION_*`) los exige el backend.
 *
 * Alcances: las variantes puntuales y los alcances dinámicos (producto, categoría, marca completos) tienen endpoints
 * propios. La edición (`update`) NO modifica ni variantes ni alcances. `FIXED_PRICE` solo admite variantes puntuales
 * (el backend responde 400 si se le asocia un alcance dinámico).
 */
@Service()
export class PromotionService {

    private http: HttpClient = inject(HttpClient);
    private offers = inject(OffersService);
    private url = `${API_URL}/api/promotions`;

    static readonly SORT = 'id,desc';

    list(filters: PromotionFilters = {}, request: Partial<PageRequest> = {}): Observable<Page<Promotion>> {
        let params = new HttpParams({ fromObject: pageParams(request, PromotionService.SORT) });

        if (filters.active !== null && filters.active !== undefined) {
            params = params.set('active', String(filters.active));
        }
        if (filters.campaignId) {
            params = params.set('campaignId', filters.campaignId);
        }
        if (filters.independent !== null && filters.independent !== undefined) {
            params = params.set('independent', String(filters.independent));
        }

        return this.http.get<BackendPage<PromotionResponse>>(this.url, { params }).pipe(
            map(body => fromBackendPage(body, promotion => this.toPromotion(promotion)))
        );
    }

    getById(id: string): Observable<Promotion> {
        return this.http.get<PromotionResponse>(`${this.url}/${id}`).pipe(map(promotion => this.toPromotion(promotion)));
    }

    /** Alta (inactiva). Puede traer sus variantes y alcances iniciales. */
    create(request: PromotionRequest): Observable<Promotion> {
        return this.http.post<PromotionResponse>(this.url, this.toBody(request, true)).pipe(map(promotion => this.toPromotion(promotion)), this.saved());
    }

    /** Edición de la definición: no toca variantes ni alcances. Reenvía siempre `campaignId` (nulo = independiente). */
    update(id: string, request: PromotionRequest): Observable<Promotion> {
        return this.http.put<PromotionResponse>(`${this.url}/${id}`, this.toBody(request, false)).pipe(map(promotion => this.toPromotion(promotion)), this.saved());
    }

    activate(id: string): Observable<Promotion> {
        return this.http.post<PromotionResponse>(`${this.url}/${id}/activate`, {}).pipe(map(promotion => this.toPromotion(promotion)), this.saved());
    }

    deactivate(id: string): Observable<Promotion> {
        return this.http.post<PromotionResponse>(`${this.url}/${id}/deactivate`, {}).pipe(map(promotion => this.toPromotion(promotion)), this.saved());
    }

    // ------------------------------------------------------------------ campaña

    /**
     * Incorpora una promoción (por ejemplo, independiente) a una campaña sin volver a crearla: es la misma definición
     * con otro `campaignId`. No cambia su estado de activación. El backend exige que su vigencia quede dentro de la de
     * la campaña (409 si no).
     */
    assignToCampaign(promotion: Promotion, campaignId: string): Observable<Promotion> {
        return this.update(promotion.id, { ...this.toDefinition(promotion), campaignId });
    }

    /**
     * Desvincula una promoción de su campaña sin eliminarla ni desactivarla: queda independiente y sigue aplicándose si
     * cumple las demás condiciones (activa y vigente).
     */
    detachFromCampaign(promotion: Promotion): Observable<Promotion> {
        return this.update(promotion.id, { ...this.toDefinition(promotion), campaignId: null });
    }

    // ------------------------------------------------------------------ variantes puntuales

    /** Suma variantes (o cambia el precio fijo de las que ya están). Solo variantes activas de productos activos. */
    addVariants(id: string, variants: PromotionVariantRequest[]): Observable<Promotion> {
        return this.http.post<PromotionResponse>(`${this.url}/${id}/variants`, { variants: variants.map(variant => this.toVariantBody(variant)) })
            .pipe(map(promotion => this.toPromotion(promotion)), this.saved());
    }

    removeVariant(id: string, variantId: string): Observable<Promotion> {
        return this.http.delete<PromotionResponse>(`${this.url}/${id}/variants/${variantId}`).pipe(map(promotion => this.toPromotion(promotion)), this.saved());
    }

    /** Acción manual: suma las variantes activas que el producto tiene hoy (las que cree después NO se suman solas). */
    addProductVariants(id: string, productId: string, fixedPrice?: number | null): Observable<Promotion> {
        const body = fixedPrice === null || fixedPrice === undefined ? {} : { fixedPrice };

        return this.http.post<PromotionResponse>(`${this.url}/${id}/variants/products/${productId}`, body)
            .pipe(map(promotion => this.toPromotion(promotion)), this.saved());
    }

    // ------------------------------------------------------------------ alcances dinámicos

    getScopes(id: string): Observable<PromotionScope[]> {
        return this.http.get<PromotionScopeResponse[]>(`${this.url}/${id}/scopes`).pipe(map(scopes => scopes.map(scope => this.toScope(scope))));
    }

    /** Asocia productos, categorías o marcas completos. Dinámico: lo creado o movido después entra o sale solo. */
    addScopes(id: string, scopes: PromotionScopeRequest[]): Observable<Promotion> {
        return this.http.post<PromotionResponse>(`${this.url}/${id}/scopes`, { scopes })
            .pipe(map(promotion => this.toPromotion(promotion)), this.saved());
    }

    removeScope(id: string, type: PromotionScopeType, targetId: string): Observable<Promotion> {
        return this.http.delete<PromotionResponse>(`${this.url}/${id}/scopes/${type}/${targetId}`)
            .pipe(map(promotion => this.toPromotion(promotion)), this.saved());
    }

    /** Después de cada cambio, la tienda vuelve a consultar las ofertas en lugar de usar las guardadas. */
    private saved<T>() {
        return tap<T>(() => this.offers.invalidate());
    }

    // ------------------------------------------------------------------ conversiones

    /** La definición de una promoción existente como pedido de edición (sin variantes ni alcances). */
    toDefinition(promotion: Promotion): PromotionRequest {
        return {
            name: promotion.name,
            type: promotion.type,
            discountValue: promotion.discountValue,
            buyQty: promotion.buyQty,
            payQty: promotion.payQty,
            startAt: promotion.startAt,
            endAt: promotion.endAt,
            campaignId: promotion.campaignId
        };
    }

    private toBody(request: PromotionRequest, creating: boolean): Record<string, unknown> {
        const body: Record<string, unknown> = {
            name: request.name.trim(),
            type: request.type,
            startAt: toBackendDateTime(request.startAt),
            endAt: toBackendDateTime(request.endAt),
            campaignId: request.campaignId ?? null
        };

        // Cada tipo usa solo sus campos: los demás no se envían (el backend responde 400 si sobran).
        if (request.type === 'PERCENT_OFF' || request.type === 'AMOUNT_OFF') {
            body['discountValue'] = request.discountValue;
        }
        if (request.type === 'BUY_X_PAY_Y') {
            body['buyQty'] = request.buyQty;
            body['payQty'] = request.payQty;
        }

        if (creating) {
            if (request.variants?.length) {
                body['variants'] = request.variants.map(variant => this.toVariantBody(variant));
            }
            if (request.scopes?.length) {
                body['scopes'] = request.scopes.map(scope => ({ type: scope.type, targetId: scope.targetId }));
            }
        }

        return body;
    }

    private toVariantBody(variant: PromotionVariantRequest): Record<string, unknown> {
        return {
            variantId: variant.variantId,
            ...(variant.fixedPrice === null || variant.fixedPrice === undefined ? {} : { fixedPrice: variant.fixedPrice })
        };
    }

    private toScope(scope: PromotionScopeResponse): PromotionScope {
        return { type: scope.type, targetId: scope.targetId, targetName: scope.targetName };
    }

    private toPromotion(promotion: PromotionResponse): Promotion {
        return {
            id: promotion.id,
            name: promotion.name,
            type: promotion.type,
            discountValue: promotion.discountValue === null || promotion.discountValue === undefined ? null : Number(promotion.discountValue),
            buyQty: promotion.buyQty ?? null,
            payQty: promotion.payQty ?? null,
            detail: promotion.detail ?? '',
            startAt: fromBackendDateTime(promotion.startAt),
            endAt: fromBackendDateTime(promotion.endAt),
            active: !!promotion.active,
            status: promotion.status,
            campaignId: promotion.campaignId ?? null,
            campaignName: promotion.campaignName ?? null,
            campaignSlug: promotion.campaignSlug ?? null,
            scopes: (promotion.scopes ?? []).map((scope) => this.toScope(scope)),
            variants: (promotion.variants ?? []).map((variant) => ({
                variantId: variant.variantId,
                productId: variant.productId,
                productName: variant.productName,
                attribute: variant.attribute,
                price: Number(variant.price),
                fixedPrice: variant.fixedPrice === null || variant.fixedPrice === undefined ? null : Number(variant.fixedPrice),
                participating: !!variant.participating
            })),
            createdAt: fromBackendDateTime(promotion.createdAt),
            updatedAt: fromBackendDateTime(promotion.updatedAt)
        };
    }
}
