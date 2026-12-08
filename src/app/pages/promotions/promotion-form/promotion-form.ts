import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { Campaign } from '../../../models/campaign';
import { Promotion, PromotionRequest, PromotionType } from '../../../models/promotion';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { PromotionService } from '../../../services/promotion.service';
import { DatetimePicker } from '../../../shared/datetime/datetime-picker';
import {
    formatLocalDateTime,
    periodProblem,
    periodProblemMessage,
    toPickerValue
} from '../../../shared/datetime/local-datetime';
import { ModalService } from '../../../shared/modal/modal.service';
import { safeManagementReturnUrl } from '../../../shared/navigation/return-url';
import { PROMOTION_TYPES, PROMOTION_TYPE_HINTS, PROMOTION_TYPE_LABELS, supportsDynamicScopes } from '../../../shared/promotion/promotion-labels';
import {
    PROMOTION_FIELD_LABELS,
    PROMOTION_NAME_MAX,
    TypeChangeImpact,
    TypeFieldProblems,
    parseAmount,
    promotionTypeFields,
    typeChangeImpact,
    typeFieldsProblems
} from '../../../shared/promotion/promotion-rules';
import { ToastService } from '../../../shared/toast/toast.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { DraftScope, DraftVariant, draftProblems, draftScopesProblem } from '../scopes/draft-rules';
import { ScopeDraft } from '../scopes/scope-draft.component';

/** Cuántas campañas se ofrecen en el selector. */
const CAMPAIGN_OPTIONS_SIZE = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type TextField = 'name' | 'type' | 'discountValue' | 'buyQty' | 'payQty' | 'startAt' | 'endAt';

/**
 * Alta y edición de promociones (misma pantalla).
 *
 *  - Datos: nombre, tipo, las condiciones del tipo (porcentaje, importe por unidad, cantidades X por Y; el precio fijo va por
 *    variante), vigencia (fecha y hora local de Argentina) y campaña opcional.
 *  - Los campos cambian con el tipo y se validan con las mismas reglas que el backend (`promotion-rules`, `periodProblem`);
 *    el backend sigue siendo quien decide y lo que responde se muestra tal cual.
 *  - Al CREAR se pueden elegir los alcances iniciales (variantes, y salvo en precio fijo, productos, categorías y marcas
 *    completos; en precio fijo, con el precio de cada variante): viajan en el mismo pedido que los datos y la promoción nace
 *    desactivada. Al EDITAR no se tocan variantes ni alcances: se administran desde el detalle.
 *  - Con `?campaignId=` (alta) la campaña queda precargada y bloqueada, con su vigencia como límite. `?returnUrl=` (solo
 *    rutas de Gestión) es adonde se vuelve al guardar o cancelar.
 *  - Cambiar el tipo de una promoción existente avisa lo que provoca (precios fijos que se borran, alcances
 *    incompatibles) y pide confirmación; si es incompatible, no deja guardar.
 */
@Component({
    selector: 'app-promotion-form',
    imports: [ReactiveFormsModule, RouterLink, DatetimePicker, ScopeDraft],
    templateUrl: './promotion-form.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', './promotion-form.css']
})
export class PromotionForm implements OnInit {

    private readonly fb = inject(FormBuilder);
    private readonly service = inject(PromotionService);
    private readonly campaignService = inject(CampaignService);
    private readonly auth = inject(AuthService);
    private readonly modal = inject(ModalService);
    private readonly toast = inject(ToastService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    readonly nameMax = PROMOTION_NAME_MAX;
    readonly types = PROMOTION_TYPES;
    readonly typeLabels = PROMOTION_TYPE_LABELS;
    readonly typeHints = PROMOTION_TYPE_HINTS;
    readonly format = formatLocalDateTime;

    readonly form = this.fb.nonNullable.group({
        name: ['', [Validators.required, Validators.maxLength(PROMOTION_NAME_MAX), notBlank]],
        type: ['' as PromotionType | '', [Validators.required]],
        discountValue: [''],
        buyQty: [''],
        payQty: [''],
        startAt: ['', [Validators.required]],
        endAt: ['', [Validators.required]],
        campaignId: ['']
    });

    readonly id = signal<string | null>(null);
    readonly editMode = computed(() => this.id() !== null);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly submitted = signal(false);
    readonly error = signal('');
    readonly loadError = signal('');

    /** La promoción tal como está guardada (solo en la edición). */
    readonly promotion = signal<Promotion | null>(null);

    /** Campañas para el selector (si la persona puede listarlas) y las que se conocen por otro camino (la bloqueada, la actual). */
    /** Alcances elegidos al crear (en la edición no se usan). */
    readonly draftVariants = signal<DraftVariant[]>([]);
    readonly draftScopes = signal<DraftScope[]>([]);

    readonly campaigns = signal<Campaign[]>([]);
    readonly campaignsTruncated = signal(false);
    /** Alta desde una campaña: precargada y sin poder cambiarse. */
    readonly lockedCampaign = signal<Campaign | null>(null);

    /** El enlace traía una campaña que no es válida: se ignoró. */
    readonly invalidCampaignParam = signal(false);

    readonly canListCampaigns = computed(() => this.auth.hasPermission('CAMPAIGN_LIST'));

    private returnUrl: string | null = null;
    private lockedCampaignId: string | null = null;
    private campaignsById = new Map<string, Campaign>();

    ngOnInit(): void {
        const id = this.route.snapshot.paramMap.get('id');
        const query = this.route.snapshot.queryParamMap;

        // Solo se vuelve a una ruta de Gestión: cualquier otra cosa se ignora (y se usa el destino habitual).
        this.returnUrl = safeManagementReturnUrl(query.get('returnUrl'), '') || null;

        if (this.canListCampaigns()) {
            this.loadCampaigns();
        }

        if (id) {
            this.id.set(id);
            this.load(id);
        } else if (query.get('campaignId')) {
            const campaignId = query.get('campaignId') as string;

            // Un id que no es un UUID no puede ser una campaña: se ignora y se crea como siempre, avisándolo.
            if (UUID.test(campaignId)) {
                this.lockedCampaignId = campaignId;
                this.loadLockedCampaign();
            } else {
                this.invalidCampaignParam.set(true);
            }
        }
    }

    // ------------------------------------------------------------------ carga

    load(id: string): void {
        this.loading.set(true);
        this.loadError.set('');

        this.service.getById(id).subscribe({
            next: promotion => {
                this.promotion.set(promotion);
                this.form.reset({
                    name: promotion.name,
                    type: promotion.type,
                    discountValue: promotion.discountValue === null ? '' : String(promotion.discountValue),
                    buyQty: promotion.buyQty === null ? '' : String(promotion.buyQty),
                    payQty: promotion.payQty === null ? '' : String(promotion.payQty),
                    startAt: toPickerValue(promotion.startAt),
                    endAt: toPickerValue(promotion.endAt),
                    campaignId: promotion.campaignId ?? ''
                });
                this.loading.set(false);
                this.rememberCampaign(promotion.campaignId);
            },
            error: error => {
                this.loading.set(false);
                this.loadError.set(apiErrorMessage(error, 'No se pudo cargar la promoción.'));
            }
        });
    }

    private loadCampaigns(): void {
        this.campaignService.list({}, { page: 0, size: CAMPAIGN_OPTIONS_SIZE }).subscribe({
            next: page => {
                page.items.forEach(campaign => this.campaignsById.set(campaign.id, campaign));
                this.campaigns.set(page.items);
                this.campaignsTruncated.set(page.totalElements > page.items.length);
            },
            error: () => undefined
        });
    }

    /** La campaña desde la que se entró: se precarga, se bloquea y su vigencia es el punto de partida y el límite. */
    loadLockedCampaign(): void {
        const campaignId = this.lockedCampaignId;

        if (!campaignId) {
            return;
        }

        this.loading.set(true);
        this.loadError.set('');

        this.campaignService.getById(campaignId).subscribe({
            next: campaign => {
                this.campaignsById.set(campaign.id, campaign);
                this.lockedCampaign.set(campaign);
                this.form.patchValue({
                    campaignId: campaign.id,
                    startAt: toPickerValue(campaign.startAt),
                    endAt: toPickerValue(campaign.endAt)
                });
                this.loading.set(false);
            },
            error: error => {
                this.loading.set(false);
                this.loadError.set(apiErrorMessage(error, 'No se pudo cargar la campaña de la promoción.'));
            }
        });
    }

    /** Si la campaña de la promoción no vino con el listado, se pide aparte para conocer su vigencia (si hay permiso). */
    private rememberCampaign(campaignId: string | null): void {
        if (!campaignId || this.campaignsById.has(campaignId) || !this.auth.hasPermission('CAMPAIGN_READ')) {
            return;
        }

        this.campaignService.getById(campaignId).subscribe({
            next: campaign => {
                this.campaignsById.set(campaign.id, campaign);
                this.campaigns.update(list => (list.some(item => item.id === campaign.id) ? list : [...list, campaign]));
            },
            error: () => undefined
        });
    }

    // ------------------------------------------------------------------ tipo y campos

    /** El tipo elegido, o null si todavía no se eligió. */
    currentType(): PromotionType | null {
        return this.form.controls.type.value || null;
    }

    fields() {
        return promotionTypeFields(this.currentType());
    }

    /** Problemas de los campos propios del tipo elegido. */
    typeProblems(): TypeFieldProblems {
        const { discountValue, buyQty, payQty } = this.form.getRawValue();

        return typeFieldsProblems(this.currentType(), { discountValue, buyQty, payQty });
    }

    /** ¿Se muestra el error de este campo? Después de tocarlo o de intentar guardar. */
    show(field: TextField): boolean {
        const control = this.form.controls[field];

        return control.touched || this.submitted();
    }

    fieldError(field: 'discountValue' | 'buyQty' | 'payQty'): string | null {
        return this.show(field) ? (this.typeProblems()[field] ?? null) : null;
    }

    /** Qué provoca cambiar el tipo de la promoción guardada (solo en la edición). */
    impact(): TypeChangeImpact {
        const saved = this.promotion();

        if (!saved) {
            return { warnings: [], blocked: null };
        }

        return typeChangeImpact(saved.type, this.currentType(), {
            variants: saved.variants.length,
            variantsWithFixedPrice: saved.variants.filter(variant => variant.fixedPrice !== null).length,
            dynamicScopes: saved.scopes.length
        });
    }

    /** El descuento por unidad escrito, para no aceptar variantes más baratas que el descuento. */
    discountNumber(): number | null {
        return parseAmount(this.form.controls.discountValue.value);
    }

    /** Lo que impide crear con los alcances elegidos: precios fijos inválidos, descuentos mayores que el precio, alcances incompatibles. */
    draftProblemList(): string[] {
        return this.editMode() ? [] : draftProblems(this.currentType(), this.discountNumber(), this.draftVariants(), this.draftScopes());
    }

    /** Productos, categorías o marcas elegidos que no admite el tipo (precio fijo). */
    draftScopesBlocked(): string | null {
        return this.editMode() ? null : draftScopesProblem(this.currentType(), this.draftScopes());
    }

    // ------------------------------------------------------------------ campaña y vigencia

    /** Las campañas que ofrece el selector: las del listado y, en la edición, la actual aunque no esté en él. */
    campaignOptions(): { id: string; name: string }[] {
        const options = this.campaigns().map(campaign => ({ id: campaign.id, name: campaign.name }));
        const saved = this.promotion();

        if (saved?.campaignId && saved.campaignName && !options.some(option => option.id === saved.campaignId)) {
            options.push({ id: saved.campaignId, name: saved.campaignName });
        }

        return options;
    }

    selectedCampaign(): Campaign | null {
        const id = this.form.controls.campaignId.value;

        return id ? (this.campaignsById.get(id) ?? null) : null;
    }

    /** La vigencia de la campaña elegida: la promoción no puede salirse de ella. Nula si no hay campaña o no se conoce. */
    campaignWindow(): { startAt: string; endAt: string } | null {
        const campaign = this.selectedCampaign();

        return campaign ? { startAt: toPickerValue(campaign.startAt), endAt: toPickerValue(campaign.endAt) } : null;
    }

    onCampaignChange(): void {
        const campaignId = this.form.controls.campaignId.value;

        this.rememberCampaign(campaignId || null);

        const campaign = campaignId ? this.campaignsById.get(campaignId) : null;
        const { startAt, endAt } = this.form.getRawValue();

        // Si todavía no se eligieron fechas, se parte de la vigencia de la campaña.
        if (campaign && !startAt && !endAt) {
            this.form.patchValue({ startAt: toPickerValue(campaign.startAt), endAt: toPickerValue(campaign.endAt) });
        }
    }

    /** Problema de la vigencia, o null. Al crear, o al cambiar las fechas, el fin tiene que ser futuro (como exige el backend). */
    periodError(): string | null {
        const { startAt, endAt } = this.form.getRawValue();
        const saved = this.promotion();
        const changed = !saved || toPickerValue(saved.startAt) !== startAt || toPickerValue(saved.endAt) !== endAt;
        const within = this.campaignWindow();
        const problem = periodProblem(startAt, endAt, { requireFutureEnd: changed, within });

        if (!problem) {
            return null;
        }

        if (problem === 'OUTSIDE_PARENT' && within) {
            return `La vigencia tiene que estar dentro de la de la campaña (${formatLocalDateTime(within.startAt)} a ${formatLocalDateTime(within.endAt)}).`;
        }

        return periodProblemMessage(problem);
    }

    // ------------------------------------------------------------------ guardar

    async save(): Promise<void> {
        this.submitted.set(true);
        this.error.set('');

        if (this.saving()) {
            return;
        }

        const impact = this.impact();

        if (this.form.invalid || Object.keys(this.typeProblems()).length > 0 || this.periodError() || impact.blocked
            || this.draftProblemList().length > 0) {
            this.form.markAllAsTouched();
            return;
        }

        if (impact.warnings.length > 0) {
            const confirmed = await this.modal.confirm({
                title: 'Cambiar el tipo de la promoción',
                message: `¿Querés guardar la promoción "${this.form.controls.name.value.trim()}" con otro tipo?`,
                detail: impact.warnings.join(' '),
                confirmLabel: 'Guardar cambios',
                cancelLabel: 'Cancelar',
                variant: 'warning'
            });

            if (!confirmed) {
                return;
            }
        }

        const value = this.form.getRawValue();
        const type = value.type as PromotionType;
        const fields = promotionTypeFields(type);
        const variants = this.editMode() ? [] : this.draftVariants();
        const scopes = this.editMode() || !supportsDynamicScopes(type) ? [] : this.draftScopes();
        const request: PromotionRequest = {
            name: value.name,
            type,
            ...(fields.discountValue ? { discountValue: parseAmount(value.discountValue) } : {}),
            ...(fields.quantities ? { buyQty: parseAmount(value.buyQty), payQty: parseAmount(value.payQty) } : {}),
            startAt: value.startAt,
            endAt: value.endAt,
            campaignId: value.campaignId || null,
            ...(variants.length > 0
                ? { variants: variants.map(variant => ({ variantId: variant.variantId, ...(fields.variantPrice ? { fixedPrice: parseAmount(variant.fixedPrice) } : {}) })) }
                : {}),
            ...(scopes.length > 0 ? { scopes: scopes.map(scope => ({ type: scope.type, targetId: scope.targetId })) } : {})
        };

        this.saving.set(true);

        const id = this.id();
        const call = id ? this.service.update(id, request) : this.service.create(request);

        call.subscribe({
            next: promotion => {
                this.saving.set(false);
                this.toast.show({
                    variant: 'success',
                    message: id ? `Promoción "${promotion.name}" actualizada.` : `Promoción "${promotion.name}" creada.`,
                    ...(promotion.active ? {} : { detail: 'Está desactivada: no se muestra en la tienda hasta que la actives.' })
                });
                void this.router.navigateByUrl(this.afterSaveUrl(promotion));
            },
            error: error => {
                this.saving.set(false);
                this.error.set(apiErrorMessage(error, 'No se pudo guardar la promoción.', PROMOTION_FIELD_LABELS));
            }
        });
    }

    cancel(): void {
        const id = this.id();

        void this.router.navigateByUrl(this.returnUrl ?? (id && this.auth.hasPermission('PROMOTION_READ')
            ? `/management/promotions/${id}`
            : '/management/promotions'));
    }

    private afterSaveUrl(promotion: Promotion): string {
        if (this.returnUrl) {
            return this.returnUrl;
        }

        return this.auth.hasPermission('PROMOTION_READ') ? `/management/promotions/${promotion.id}` : '/management/promotions';
    }
}

/** El nombre no puede ser solo espacios. */
function notBlank(control: { value: unknown }): { blank: true } | null {
    return String(control.value ?? '').trim().length === 0 ? { blank: true } : null;
}
