import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { Campaign } from '../../../models/campaign';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import {
    CAMPAIGN_DESCRIPTION_MAX,
    CAMPAIGN_FIELD_LABELS,
    CAMPAIGN_NAME_MAX,
    CAMPAIGN_SLUG_MAX,
    COVER_ACCEPT,
    coverProblem,
    slugValidator,
    slugify
} from '../../../shared/campaign/campaign-rules';
import { SEND_EMAIL_PERMISSION } from '../../../shared/campaign/campaign-publisher';
import { DatetimePicker } from '../../../shared/datetime/datetime-picker';
import { periodProblem, periodProblemMessage, toPickerValue } from '../../../shared/datetime/local-datetime';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';

/**
 * Alta y edición de campañas (misma pantalla).
 *
 *  - Datos: nombre, descripción, slug y vigencia (fecha y hora local de Argentina).
 *  - Slug: en el alta, si se deja vacío el backend lo genera desde el nombre (y evita repetidos); en la edición, si se deja
 *    vacío conserva el actual. Es la dirección de la página pública.
 *  - Email al publicar (solo ADMIN): casilla desmarcada por defecto; se guarda con la campaña y se usa una sola vez, al publicar.
 *  - Portada: en la edición se sube o se quita en el acto; en el alta se elige un archivo y se sube justo después de crear
 *    la campaña (la portada necesita que la campaña exista).
 */
@Component({
    selector: 'app-campaign-form',
    imports: [ReactiveFormsModule, RouterLink, DatetimePicker],
    templateUrl: './campaign-form.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', './campaign-form.css']
})
export class CampaignForm implements OnInit, OnDestroy {

    private readonly fb = inject(FormBuilder);
    private readonly service = inject(CampaignService);
    private readonly auth = inject(AuthService);
    private readonly modal = inject(ModalService);
    private readonly toast = inject(ToastService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    readonly nameMax = CAMPAIGN_NAME_MAX;
    readonly descriptionMax = CAMPAIGN_DESCRIPTION_MAX;
    readonly slugMax = CAMPAIGN_SLUG_MAX;
    readonly coverAccept = COVER_ACCEPT;

    readonly form = this.fb.nonNullable.group({
        name: ['', [Validators.required, Validators.maxLength(CAMPAIGN_NAME_MAX), notBlank]],
        description: ['', [Validators.maxLength(CAMPAIGN_DESCRIPTION_MAX)]],
        slug: ['', [slugValidator]],
        startAt: ['', [Validators.required]],
        endAt: ['', [Validators.required]],
        /** «Enviar email al publicar»: desmarcada por defecto. Solo se muestra (y se envía) con CAMPAIGN_SEND_EMAIL. */
        sendEmailOnPublish: [false]
    });

    readonly id = signal<string | null>(null);
    readonly editMode = computed(() => this.id() !== null);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly submitted = signal(false);
    readonly error = signal('');
    readonly loadError = signal('');

    /** La campaña tal como está guardada (solo en la edición). */
    readonly campaign = signal<Campaign | null>(null);

    // ---- portada
    readonly coverBusy = signal(false);
    readonly coverError = signal('');
    /** Archivo elegido en el alta, todavía sin subir. */
    readonly pendingCover = signal<File | null>(null);
    readonly pendingCoverPreview = signal<string | null>(null);

    /** Solo ADMIN. Es solo para mostrar la casilla: el backend rechaza el pedido de quien no tenga el permiso. */
    readonly canSendEmail = computed(() => this.auth.hasPermission(SEND_EMAIL_PERMISSION));

    readonly canEditCover = computed(() => this.auth.hasPermission('CAMPAIGN_UPDATE') || !this.editMode());

    private slugEdited = false;
    private nameSubscription?: Subscription;

    /** Sugerencia de slug a partir del nombre, para mostrar cómo quedaría la dirección. */
    readonly suggestedSlug = signal('');

    ngOnInit(): void {
        const id = this.route.snapshot.paramMap.get('id');

        this.nameSubscription = this.form.controls.name.valueChanges.subscribe(name => this.suggestedSlug.set(slugify(name)));
        this.form.controls.slug.valueChanges.subscribe(value => (this.slugEdited = value.trim().length > 0));

        if (id) {
            this.id.set(id);
            this.load(id);
        }
    }

    ngOnDestroy(): void {
        this.nameSubscription?.unsubscribe();
        this.releasePreview();
    }

    load(id: string): void {
        this.loading.set(true);
        this.loadError.set('');

        this.service.getById(id).subscribe({
            next: campaign => {
                this.campaign.set(campaign);
                this.form.reset({
                    name: campaign.name,
                    description: campaign.description ?? '',
                    slug: campaign.slug,
                    startAt: toPickerValue(campaign.startAt),
                    endAt: toPickerValue(campaign.endAt),
                    sendEmailOnPublish: campaign.sendEmailOnPublish
                });
                this.loading.set(false);
            },
            error: error => {
                this.loading.set(false);
                this.loadError.set(apiErrorMessage(error, 'No se pudo cargar la campaña.'));
            }
        });
    }

    /** Dirección pública que quedaría con lo escrito. */
    publicPath(): string {
        const typed = this.form.controls.slug.value.trim();

        return `/campaigns/${typed || this.suggestedSlug() || '…'}`;
    }

    // ------------------------------------------------------------------ validación

    /** Problema de la vigencia, o null. Al crear, o al cambiar las fechas, el fin tiene que ser futuro (como exige el backend). */
    periodError(): string | null {
        const { startAt, endAt } = this.form.getRawValue();
        const saved = this.campaign();
        const changed = !saved || toPickerValue(saved.startAt) !== startAt || toPickerValue(saved.endAt) !== endAt;
        const problem = periodProblem(startAt, endAt, { requireFutureEnd: changed });

        return problem ? periodProblemMessage(problem) : null;
    }

    showError(name: 'name' | 'description' | 'slug' | 'startAt' | 'endAt'): boolean {
        const control = this.form.controls[name];

        return control.invalid && (control.touched || this.submitted());
    }

    // ------------------------------------------------------------------ guardar

    save(): void {
        this.submitted.set(true);
        this.error.set('');

        if (this.form.invalid || this.periodError() || this.saving()) {
            this.form.markAllAsTouched();
            return;
        }

        const value = this.form.getRawValue();
        const request = {
            name: value.name,
            description: value.description,
            // En el alta, un slug que la persona no escribió lo genera el backend (y evita repetidos).
            slug: this.editMode() || this.slugEdited ? value.slug : null,
            startAt: value.startAt,
            endAt: value.endAt,
            // Quien no puede enviar correos no manda el campo: el backend conserva el valor guardado.
            ...(this.canSendEmail() ? { sendEmailOnPublish: value.sendEmailOnPublish } : {})
        };

        this.saving.set(true);

        const id = this.id();
        const call = id ? this.service.update(id, request) : this.service.create(request);

        call.subscribe({
            next: campaign => this.afterSave(campaign),
            error: error => {
                this.saving.set(false);
                this.error.set(apiErrorMessage(error, 'No se pudo guardar la campaña.', CAMPAIGN_FIELD_LABELS));
            }
        });
    }

    private afterSave(campaign: Campaign): void {
        const wasCreating = !this.editMode();
        const cover = this.pendingCover();

        if (wasCreating && cover) {
            this.service.uploadCover(campaign.id, cover).subscribe({
                next: () => this.finish(campaign, true),
                error: error => {
                    // La campaña ya se creó: se la lleva a la edición para que reintente la portada.
                    this.saving.set(false);
                    this.toast.show({ variant: 'success', message: `Campaña "${campaign.name}" creada.` });
                    void this.modal.error('La campaña se creó, pero no se pudo subir la portada',
                        apiErrorMessage(error, 'Podés volver a intentarlo desde la edición.'));
                    void this.router.navigate(['/management/campaigns', campaign.id, 'edit']);
                }
            });
            return;
        }

        this.finish(campaign, wasCreating);
    }

    private finish(campaign: Campaign, created: boolean): void {
        this.saving.set(false);
        this.toast.show({
            variant: 'success',
            message: created ? `Campaña "${campaign.name}" creada.` : `Campaña "${campaign.name}" actualizada.`
        });

        void this.router.navigate(
            this.auth.hasPermission('CAMPAIGN_READ') ? ['/management/campaigns', campaign.id] : ['/management/campaigns']
        );
    }

    cancel(): void {
        const id = this.id();

        void this.router.navigate(id && this.auth.hasPermission('CAMPAIGN_READ')
            ? ['/management/campaigns', id]
            : ['/management/campaigns']);
    }

    // ------------------------------------------------------------------ portada

    onCoverSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0] ?? null;

        input.value = '';
        this.coverError.set('');

        if (!file) {
            return;
        }

        const problem = coverProblem(file);

        if (problem) {
            this.coverError.set(problem);
            return;
        }

        if (this.editMode()) {
            this.uploadNow(file);
        } else {
            this.releasePreview();
            this.pendingCover.set(file);
            this.pendingCoverPreview.set(URL.createObjectURL(file));
        }
    }

    clearPendingCover(): void {
        this.releasePreview();
        this.pendingCover.set(null);
        this.coverError.set('');
    }

    private uploadNow(file: File): void {
        const id = this.id();

        if (!id || this.coverBusy()) {
            return;
        }

        this.coverBusy.set(true);

        this.service.uploadCover(id, file).subscribe({
            next: campaign => {
                this.coverBusy.set(false);
                this.campaign.set(campaign);
                this.toast.show({ variant: 'success', message: 'Portada actualizada.' });
            },
            error: error => {
                this.coverBusy.set(false);
                this.coverError.set(apiErrorMessage(error, 'No se pudo subir la portada.'));
            }
        });
    }

    async removeCover(): Promise<void> {
        const id = this.id();

        if (!id || this.coverBusy()) {
            return;
        }

        const confirmed = await this.modal.confirm({
            title: 'Quitar portada',
            message: '¿Querés quitar la imagen de portada de esta campaña?',
            confirmLabel: 'Quitar',
            cancelLabel: 'Cancelar',
            variant: 'danger'
        });

        if (!confirmed) {
            return;
        }

        this.coverBusy.set(true);
        this.coverError.set('');

        this.service.removeCover(id).subscribe({
            next: campaign => {
                this.coverBusy.set(false);
                this.campaign.set(campaign);
                this.toast.show({ variant: 'success', message: 'Portada quitada.' });
            },
            error: error => {
                this.coverBusy.set(false);
                this.coverError.set(apiErrorMessage(error, 'No se pudo quitar la portada.'));
            }
        });
    }

    private releasePreview(): void {
        const url = this.pendingCoverPreview();

        if (url) {
            URL.revokeObjectURL(url);
            this.pendingCoverPreview.set(null);
        }
    }
}

/** El nombre no puede ser solo espacios. */
function notBlank(control: { value: unknown }): { blank: true } | null {
    return String(control.value ?? '').trim().length === 0 ? { blank: true } : null;
}
