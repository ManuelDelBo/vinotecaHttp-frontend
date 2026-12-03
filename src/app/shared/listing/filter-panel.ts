import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, DestroyRef, ElementRef, HostListener, Injector, computed, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';

import {
    ListingFilters, activeFilterCount, clearListingFilters, parsePrice, priceRangeError, toggleSelection, withPriceRange
} from './listing-state';

export interface FilterOption {
    value: string;
    label: string;
}

/** Un grupo de casillas del panel (categorías, marcas...). `key` es la clave con la que se guarda en {@link ListingFilters}. */
export interface FilterGroup {
    key: string;
    label: string;
    options: FilterOption[];
    /** Empieza contraído (se abre solo si ya tiene algo elegido). */
    collapsed?: boolean;
}

const PRICE_SECTION = '__price';
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Panel de filtros de un listado, compartido por Productos y (más adelante) Ofertas. Es presentacional: recibe los grupos y los
 * filtros vigentes y avisa cada cambio por `filtersChange`; no sabe nada de productos ni de la dirección (de eso se ocupa
 * `ListingState` y la pantalla que lo usa).
 *
 *  - Escritorio: columna fija a la izquierda del listado (sticky). Cada casilla se aplica en el momento.
 *  - Celular: un botón «Filtrar» abre un panel lateral. Lo que se elige queda en un borrador y recién se aplica con «Ver
 *    resultados», que además cierra el panel; «Limpiar filtros» vacía el borrador; cerrar sin aplicar lo descarta.
 *  - Cada sección se expande y se contrae; el rango de precios valida que el mínimo no supere al máximo.
 *  - Teclado: en el panel de celular el foco queda adentro (Tab da la vuelta), Escape lo cierra y el foco vuelve al botón.
 */
@Component({
    selector: 'app-filter-panel',
    templateUrl: './filter-panel.html',
    styleUrl: './filter-panel.css'
})
export class FilterPanel {

    /** Por debajo de este ancho el panel pasa a ser un panel lateral (debe coincidir con el CSS). */
    static readonly MOBILE_QUERY = '(max-width: 900px)';

    readonly groups = input.required<FilterGroup[]>();
    readonly filters = input.required<ListingFilters>();
    readonly showPrice = input(true);
    readonly filtersChange = output<ListingFilters>();

    private readonly document = inject(DOCUMENT);
    private readonly injector = inject(Injector);

    readonly isMobile = signal(false);
    readonly open = signal(false);

    /** Lo que se está eligiendo. En escritorio coincide siempre con los filtros vigentes; en celular espera a «Ver resultados». */
    readonly draft = linkedSignal(() => this.filters());
    readonly minText = linkedSignal(() => this.draft().minPrice?.toString() ?? '');
    readonly maxText = linkedSignal(() => this.draft().maxPrice?.toString() ?? '');
    readonly priceError = signal<string | null>(null);

    private readonly overrides = signal<Readonly<Record<string, boolean>>>({});
    private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
    private readonly toggle = viewChild<ElementRef<HTMLButtonElement>>('toggle');

    /** Criterios activos de los filtros vigentes (lo que muestra el botón «Filtrar»). */
    readonly activeCount = computed(() => activeFilterCount(this.filters()));
    readonly draftCount = computed(() => activeFilterCount(this.draft()));

    constructor() {
        const media = typeof matchMedia === 'function' ? matchMedia(FilterPanel.MOBILE_QUERY) : null;

        if (media) {
            const apply = (matches: boolean) => {
                this.isMobile.set(matches);

                if (!matches && this.open()) {
                    this.closePanel(false);
                }
            };
            const listener = (event: MediaQueryListEvent) => apply(event.matches);

            this.isMobile.set(media.matches);
            media.addEventListener('change', listener);
            inject(DestroyRef).onDestroy(() => media.removeEventListener('change', listener));
        }

        inject(DestroyRef).onDestroy(() => this.lockScroll(false));
    }

    // ------------------------------------------------------------------ secciones

    isCollapsed(key: string, startsCollapsed = false, hasSelection = false): boolean {
        return this.overrides()[key] ?? (startsCollapsed && !hasSelection);
    }

    groupCollapsed(group: FilterGroup): boolean {
        return this.isCollapsed(group.key, group.collapsed, this.selectedCount(group) > 0);
    }

    priceCollapsed(): boolean {
        return this.isCollapsed(PRICE_SECTION);
    }

    togglePrice(): void {
        this.toggleSection(PRICE_SECTION, this.priceCollapsed());
    }

    toggleGroup(group: FilterGroup): void {
        this.toggleSection(group.key, this.groupCollapsed(group));
    }

    private toggleSection(key: string, collapsed: boolean): void {
        this.overrides.update(current => ({ ...current, [key]: !collapsed }));
    }

    selectedCount(group: FilterGroup): number {
        return (this.draft().selections[group.key] ?? []).length;
    }

    isChecked(group: FilterGroup, option: FilterOption): boolean {
        return (this.draft().selections[group.key] ?? []).includes(option.value);
    }

    // ------------------------------------------------------------------ cambios

    toggleOption(group: FilterGroup, option: FilterOption): void {
        this.update(toggleSelection(this.draft(), group.key, option.value));
    }

    onMinInput(value: string): void {
        this.minText.set(value);
    }

    onMaxInput(value: string): void {
        this.maxText.set(value);
    }

    /** Confirma el rango escrito (al salir del campo o con Enter). */
    commitPrice(): boolean {
        const min = parsePrice(this.minText());
        const max = parsePrice(this.maxText());
        const error = priceRangeError(min, max);

        this.priceError.set(error);

        if (error) {
            return false;
        }

        const current = this.draft();

        if (current.minPrice !== min || current.maxPrice !== max) {
            this.update(withPriceRange(current, min, max));
        } else {
            // Lo escrito no era un número: el campo vuelve a mostrar lo vigente.
            this.minText.set(min?.toString() ?? '');
            this.maxText.set(max?.toString() ?? '');
        }

        return true;
    }

    clear(): void {
        this.priceError.set(null);
        this.update(clearListingFilters(this.draft()));
    }

    private update(next: ListingFilters): void {
        this.draft.set(next);

        if (!this.isMobile()) {
            this.filtersChange.emit(next);
        }
    }

    // ------------------------------------------------------------------ panel de celular

    openPanel(): void {
        this.draft.set(this.filters());
        this.priceError.set(null);
        this.open.set(true);
        this.lockScroll(true);
        afterNextRender(() => (this.open() ? this.panel()?.nativeElement.focus() : undefined), { injector: this.injector });
    }

    /** Cierra sin aplicar lo elegido. */
    closePanel(restoreFocus = true): void {
        if (!this.open()) {
            return;
        }

        this.open.set(false);
        this.lockScroll(false);
        this.draft.set(this.filters());
        this.priceError.set(null);

        if (restoreFocus) {
            this.toggle()?.nativeElement.focus();
        }
    }

    /** «Ver resultados»: aplica el borrador y cierra. Con un rango inválido no hace nada y avisa. */
    apply(): void {
        if (!this.commitPrice()) {
            return;
        }

        this.filtersChange.emit(this.draft());
        this.open.set(false);
        this.lockScroll(false);
        this.toggle()?.nativeElement.focus();
    }

    @HostListener('keydown', ['$event'])
    onKeydown(event: KeyboardEvent): void {
        if (!this.open() || !this.isMobile()) {
            return;
        }

        if (event.key === 'Escape') {
            event.stopPropagation();
            this.closePanel();
            return;
        }

        if (event.key === 'Tab') {
            const items = Array.from(this.panel()?.nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);

            if (items.length === 0) {
                return;
            }

            const first = items[0];
            const last = items[items.length - 1];
            const active = this.document.activeElement;
            const outside = !this.panel()?.nativeElement.contains(active);

            if (event.shiftKey && (active === first || active === this.panel()?.nativeElement || outside)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && (active === last || outside)) {
                event.preventDefault();
                first.focus();
            }
        }
    }

    private lockScroll(lock: boolean): void {
        this.document.body.style.overflow = lock ? 'hidden' : '';
    }
}
