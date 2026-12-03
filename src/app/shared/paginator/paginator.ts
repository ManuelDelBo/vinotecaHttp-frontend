import { Component, computed, input, output } from '@angular/core';

import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '../../models/page';
import { pageItems } from '../pagination/page-utils';

/**
 * Paginador común de los listados de gestión. No sabe de dónde vienen los datos: muestra «Mostrando X–Y de N», los
 * números de página y el tamaño de página, y avisa con `pageChange` (número de página, desde 0) y `sizeChange`. Lo
 * usan por igual los listados paginados por el backend y los que se paginan en el cliente (`paginate`).
 *
 *   <app-paginator [page]="p.page" [size]="p.size" [totalElements]="p.totalElements" [totalPages]="p.totalPages"
 *                  label="campañas" (pageChange)="load($event)" (sizeChange)="changeSize($event)" />
 */
@Component({
    selector: 'app-paginator',
    templateUrl: './paginator.html',
    styleUrl: './paginator.css'
})
export class Paginator {
    /** Página actual, desde 0. */
    readonly page = input(0);
    readonly size = input(DEFAULT_PAGE_SIZE);
    readonly totalElements = input(0);
    readonly totalPages = input(0);
    readonly sizeOptions = input<readonly number[]>(PAGE_SIZE_OPTIONS);
    /** Qué se lista, en plural, para el lector de pantalla y el resumen («campañas», «promociones»). */
    readonly label = input('resultados');
    /** Deshabilita los controles mientras se carga una página. */
    readonly busy = input(false);

    readonly pageChange = output<number>();
    readonly sizeChange = output<number>();

    readonly items = computed(() => pageItems(this.page(), this.totalPages()));
    readonly hasPrevious = computed(() => this.page() > 0);
    readonly hasNext = computed(() => this.page() < this.totalPages() - 1);
    readonly from = computed(() => (this.totalElements() === 0 ? 0 : this.page() * this.size() + 1));
    readonly to = computed(() => Math.min(this.totalElements(), (this.page() + 1) * this.size()));
    /** Con una sola página y pocos elementos no hay nada que paginar, pero sí se deja cambiar el tamaño si hay más que el mínimo. */
    readonly visible = computed(() => this.totalElements() > 0);
    readonly showPages = computed(() => this.totalPages() > 1);
    readonly showSize = computed(() => this.sizeOptions().length > 1 && this.totalElements() > Math.min(...this.sizeOptions()));

    goTo(page: number): void {
        if (this.busy() || page === this.page() || page < 0 || page >= this.totalPages()) {
            return;
        }

        this.pageChange.emit(page);
    }

    previous(): void {
        this.goTo(this.page() - 1);
    }

    next(): void {
        this.goTo(this.page() + 1);
    }

    changeSize(value: string): void {
        const size = Number(value);

        if (!this.busy() && Number.isInteger(size) && size > 0 && size !== this.size()) {
            this.sizeChange.emit(size);
        }
    }
}
