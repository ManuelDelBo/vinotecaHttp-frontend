import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ProductVariant } from '../../../models/product-variant';
import { ProductVariantService } from '../../../services/product-variant.service';
import { formatMoney } from '../../../shared/promotion/promotion-labels';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { SEARCH_MIN_LENGTH, SEARCH_RESULT_LIMIT } from './scope-kinds';

/**
 * Buscador de variantes por nombre de producto. Cada resultado dice el producto, la variante (atributo) y el precio de
 * lista, y se puede agregar una vez: lo ya elegido aparece como «Ya agregada». Solo ofrece variantes activas (es lo que
 * devuelve la búsqueda del backend, que además rechaza las de productos inactivos).
 *
 * No guarda nada: avisa con `picked` y quien lo usa decide qué hacer (agregar a la promoción o a un borrador).
 */
@Component({
    selector: 'app-variant-picker',
    imports: [FormsModule],
    templateUrl: './variant-picker.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', '../../../shared/promotion/scope-ui.css', './variant-picker.css']
})
export class VariantPicker {

    private readonly variants = inject(ProductVariantService);

    /** Variantes que ya están elegidas (no se pueden agregar de nuevo). */
    readonly excludedIds = input<readonly string[]>([]);
    /** Motivo por el que una variante no se puede agregar (por ejemplo, un descuento mayor que su precio), o null. */
    readonly rejection = input<(variant: ProductVariant) => string | null>(() => null);
    readonly disabled = input(false);

    readonly picked = output<ProductVariant>();

    readonly money = formatMoney;
    readonly minLength = SEARCH_MIN_LENGTH;

    readonly query = signal('');
    readonly results = signal<ProductVariant[] | null>(null);
    readonly searched = signal('');
    readonly loading = signal(false);
    readonly error = signal('');
    readonly tooShort = signal(false);

    readonly shown = computed(() => (this.results() ?? []).slice(0, SEARCH_RESULT_LIMIT));
    readonly hidden = computed(() => Math.max(0, (this.results()?.length ?? 0) - SEARCH_RESULT_LIMIT));

    private requestId = 0;

    search(): void {
        const text = this.query().trim();

        this.tooShort.set(text.length < SEARCH_MIN_LENGTH);

        if (this.tooShort()) {
            return;
        }

        const requestId = ++this.requestId;

        this.loading.set(true);
        this.error.set('');

        this.variants.searchVariants({ productName: text }).subscribe({
            next: found => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.results.set(found);
                this.searched.set(text);
                this.loading.set(false);
            },
            error: error => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.loading.set(false);
                this.error.set(apiErrorMessage(error, 'No se pudo buscar.'));
            }
        });
    }

    isAdded(variant: ProductVariant): boolean {
        return this.excludedIds().includes(variant.id);
    }

    reason(variant: ProductVariant): string | null {
        return this.rejection()(variant);
    }

    pick(variant: ProductVariant): void {
        if (this.disabled() || this.isAdded(variant) || this.reason(variant)) {
            return;
        }

        this.picked.emit(variant);
    }
}
