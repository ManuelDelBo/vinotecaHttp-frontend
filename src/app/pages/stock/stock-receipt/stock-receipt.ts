import { DatePicker } from '../../../shared/date-picker/date-picker';
import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, OnInit, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { VariantCost } from '../../../models/cost';
import { Supplier } from '../../../models/supplier';
import { AuthService } from '../../../services/auth.service';
import { CostService } from '../../../services/cost.service';
import { COSTS_PENDING_MESSAGE, costAccess } from '../../../shared/auth/cost-access';
import { SupplierService } from '../../../services/supplier.service';
import { MoneyPipe } from '../../../shared/money/money';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { validateCost } from '../../../shared/validation/cost-rules';
import { MAX_UNITS } from '../../../shared/validation/variant-rules';

/** Cuántos resultados muestra el buscador: con más, se pide afinar la búsqueda. */
const MAX_RESULTS = 20;

/** Fecha de hoy en Argentina, como la espera un campo de fecha (aaaa-mm-dd). */
function today(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
}

/** Minúsculas, sin acentos y sin espacios repetidos. */
function normalize(text: string): string {
    return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Ventana de ingreso de mercadería (recepción de una compra). No sirve para corregir conteos: para eso están los ajustes.
 * Con una variante preseleccionada arranca con ella; sin ella, se busca por producto o presentación.
 */
@Component({
    selector: 'app-stock-receipt',
    imports: [FormsModule, MoneyPipe, DatePicker],
    templateUrl: './stock-receipt.html',
    styleUrl: './stock-receipt.css'
})
export class StockReceipt implements OnInit, AfterViewInit, OnDestroy {

    readonly preselectedVariantId = input<string | null>(null);
    readonly closed = output<void>();
    /** Ingreso confirmado por el backend, con el texto de la confirmación. */
    readonly registered = output<string>();

    private costs = inject(CostService);
    private supplierService = inject(SupplierService);
    private money = new MoneyPipe();
    private card = viewChild<ElementRef<HTMLElement>>('card');
    private previousOverflow = '';

    /** Sin el permiso en la sesión no se consulta nada: solo se explica qué falta. */
    readonly unavailable = costAccess(inject(AuthService)) !== 'ready';
    readonly unavailableMessage = COSTS_PENDING_MESSAGE;

    readonly maxDate = today();

    readonly variants = signal<VariantCost[]>([]);
    readonly loading = signal(false);
    readonly suppliers = signal<Supplier[]>([]);
    readonly saving = signal(false);
    readonly error = signal('');

    search = '';
    highlighted = 0;
    variantId = '';
    quantity: number | null = null;
    unitCost: number | null = null;
    supplierId = '';
    receivedOn = today();
    note = '';

    ngOnInit(): void {
        if (this.unavailable) {
            return;
        }

        this.supplierService.getSuppliers().subscribe({
            next: suppliers => this.suppliers.set(suppliers.filter(supplier => supplier.active)),
            error: () => this.error.set('No se pudieron cargar los proveedores.')
        });

        this.loading.set(true);
        this.costs.getVariantCosts().subscribe({
            next: rows => {
                this.variants.set(rows.filter(row => row.active));
                this.loading.set(false);

                const preselected = this.preselectedVariantId();
                if (preselected) {
                    this.selectVariant(preselected);
                    if (!this.variantId) {
                        this.error.set('La variante indicada no existe o está inactiva. Buscá otra.');
                    }
                }
            },
            error: error => {
                this.loading.set(false);
                this.error.set(apiErrorMessage(error, 'No se pudieron cargar las variantes.'));
            }
        });
    }

    ngAfterViewInit(): void {
        this.previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        this.card()?.nativeElement.focus();
    }

    ngOnDestroy(): void {
        document.body.style.overflow = this.previousOverflow;
    }

    @HostListener('document:keydown.escape')
    close(): void {
        if (!this.saving()) {
            this.closed.emit();
        }
    }

    /** Variantes activas que contienen todas las palabras buscadas, en el producto o en la presentación. */
    matches(): VariantCost[] {
        const words = normalize(this.search).split(' ').filter(Boolean);

        return this.variants().filter(row => {
            // La presentación también sin espacios: «750ml» encuentra «750 ml».
            const text = `${normalize(`${row.productName} ${row.attribute}`)} ${normalize(row.attribute).replace(/ /g, '')}`;

            return words.every(word => text.includes(word));
        });
    }

    results(): VariantCost[] {
        return this.matches().slice(0, MAX_RESULTS);
    }

    onSearch(term: string): void {
        this.search = term;
        this.highlighted = 0;
    }

    onSearchKey(event: KeyboardEvent): void {
        const results = this.results();

        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            this.highlighted = results.length ? (this.highlighted + step + results.length) % results.length : 0;
            document.getElementById(`receipt-option-${this.highlighted}`)?.scrollIntoView?.({ block: 'nearest' });
        } else if (event.key === 'Enter') {
            // Enter elige el resultado marcado: no envía el formulario.
            event.preventDefault();
            const row = results[this.highlighted];
            if (row) {
                this.selectVariant(row.variantId);
            }
        }
    }

    selected(): VariantCost | null {
        return this.variants().find(row => row.variantId === this.variantId) ?? null;
    }

    /** Solo acepta variantes de la lista (existentes y activas). */
    selectVariant(variantId: string): void {
        const row = this.variants().find(item => item.variantId === variantId);

        this.variantId = row?.variantId ?? '';
        this.supplierId = row?.supplierId ?? '';
        this.error.set('');
    }

    changeVariant(): void {
        this.variantId = '';
        this.supplierId = '';
        this.onSearch('');
    }

    /** Hay unidades sin costo conocido: el backend no puede promediar hasta que se cargue el inicial. */
    needsInitialCost(): boolean {
        const variant = this.selected();

        return !!variant && variant.stock > 0 && variant.averageCost === null;
    }

    /** Vista previa. El valor que vale es el que calcula el backend al confirmar. */
    previewAverage(): number | null {
        const variant = this.selected();
        const quantity = Number(this.quantity);

        if (!variant || this.needsInitialCost() || !(quantity > 0) || validateCost(this.unitCost)) {
            return null;
        }

        return variant.stock === 0
            ? Number(this.unitCost)
            : (variant.stock * variant.averageCost! + quantity * Number(this.unitCost)) / (variant.stock + quantity);
    }

    private validate(): string {
        if (!this.variantId) {
            return 'Elegí el producto y la variante.';
        }

        const quantity = Number(this.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_UNITS) {
            return 'La cantidad debe ser un número entero mayor a cero.';
        }

        if (!this.receivedOn || this.receivedOn > this.maxDate) {
            return 'Ingresá una fecha de ingreso que no sea futura.';
        }

        return validateCost(this.unitCost);
    }

    submit(): void {
        if (this.saving()) {
            return;
        }

        this.error.set(this.validate());
        const variant = this.selected();
        if (this.error() || !variant || this.needsInitialCost()) {
            return;
        }

        this.saving.set(true);
        this.costs.registerReceipt({
            variantId: this.variantId,
            quantity: Number(this.quantity),
            unitCost: Number(this.unitCost),
            supplierId: this.supplierId || null,
            receivedOn: this.receivedOn,
            note: this.note.trim() || null
        }).subscribe({
            next: result => {
                this.saving.set(false);
                const previous = result.previousAverageCost === null ? 'sin costo' : this.money.transform(result.previousAverageCost);
                this.registered.emit(
                    `Ingreso registrado en "${variant.productName} · ${variant.attribute}": stock ${result.stock} unidad(es), `
                    + `costo promedio ${previous} → ${this.money.transform(result.averageCost)}.`
                );
            },
            error: error => {
                this.saving.set(false);
                this.error.set(apiErrorMessage(error, 'No se pudo registrar el ingreso.'));
            }
        });
    }
}
