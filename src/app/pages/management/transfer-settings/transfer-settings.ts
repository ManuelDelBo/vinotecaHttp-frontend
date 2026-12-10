import { DatePipe } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../services/auth.service';
import { TransferSettingsService } from '../../../services/transfer-settings.service';
import { TransferAccountData, TransferSettings } from '../../../models/transfer-settings';
import { apiErrorMessage } from '../../../shared/validation/api-error';

/** Número de la vinoteca, propuesto mientras no haya nada guardado. */
const DEFAULT_WHATSAPP = '2235580912';

@Component({
    imports: [DatePipe, ReactiveFormsModule, RouterLink],
    selector: 'app-transfer-settings',
    styleUrl: './transfer-settings.css',
    templateUrl: './transfer-settings.html',
})
export class TransferSettingsPage implements OnInit {

    private service = inject(TransferSettingsService);
    private auth = inject(AuthService);
    private cdr = inject(ChangeDetectorRef);

    // Las mismas reglas que exige el backend.
    form = inject(FormBuilder).nonNullable.group({
        holder: ['', [Validators.required, Validators.pattern(/.*\S.*/), Validators.maxLength(100)]],
        bank: ['', [Validators.required, Validators.pattern(/.*\S.*/), Validators.maxLength(100)]],
        cbu: ['', [Validators.required, Validators.pattern(/^\s*(\d\s*){22}$/)]],
        alias: ['', [Validators.required, Validators.pattern(/^\s*[A-Za-z0-9.-]{6,20}\s*$/)]],
        whatsapp: [DEFAULT_WHATSAPP, [Validators.required, Validators.pattern(/^\s*\+?([ ()-]*\d){10,15}[ ()-]*$/)]]
    });

    settings: TransferSettings | null = null;
    loading = true;
    saving = false;
    errorMessage = '';
    successMessage = '';

    get canEdit(): boolean {
        return this.auth.hasRole('ROLE_ADMIN');
    }

    ngOnInit(): void {
        this.load();
    }

    load(): void {
        this.loading = true;
        this.errorMessage = '';

        this.service.get().subscribe({
            next: settings => {
                this.loading = false;
                this.show(settings);
            },
            error: error => {
                this.loading = false;
                this.errorMessage = apiErrorMessage(error, 'No se pudieron cargar los datos de cobro.');
                this.cdr.markForCheck();
            }
        });
    }

    invalid(field: keyof TransferAccountData): boolean {
        const control = this.form.controls[field];
        return control.invalid && control.touched;
    }

    save(): void {
        if (this.saving || !this.canEdit) return;

        this.form.markAllAsTouched();
        this.successMessage = '';
        this.errorMessage = '';

        if (this.form.invalid) return;

        this.saving = true;

        this.service.save(this.form.getRawValue()).subscribe({
            next: settings => {
                this.saving = false;
                this.successMessage = 'Datos guardados. Se usan desde ahora; los pedidos anteriores conservan los suyos.';
                this.show(settings);
            },
            error: error => {
                this.saving = false;
                this.errorMessage = apiErrorMessage(error, 'No se pudieron guardar los datos de cobro.');
                this.cdr.markForCheck();
            }
        });
    }

    private show(settings: TransferSettings): void {
        this.settings = settings;

        if (settings.configured) {
            this.form.setValue({
                holder: settings.holder,
                bank: settings.bank,
                cbu: settings.cbu,
                alias: settings.alias,
                whatsapp: settings.whatsapp
            });
        }

        this.cdr.markForCheck();
    }
}
