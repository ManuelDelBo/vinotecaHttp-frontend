import { Component, ElementRef, HostListener, computed, forwardRef, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { USER_BIRTH_DATE_MIN, todayIso } from '../validation/user-rules';
import {
    DayCell,
    MONTH_NAMES,
    MONTH_SHORT_NAMES,
    WEEKDAYS,
    addDays,
    daysInMonth,
    formatDisplayDate,
    longDateLabel,
    monthCells,
    parseIso,
    toIso
} from './calendar-math';

type View = 'days' | 'months' | 'years';

/** Cantidad de años que muestra cada página de la vista de años (4 x 3). */
const YEARS_PER_PAGE = 12;

/**
 * Selector de fecha con el diseño de la tienda (reemplaza al calendario nativo del navegador, que cambia
 * según el dispositivo). Se usa como cualquier campo de formulario:
 *
 *   <app-date-picker inputId="birthDate" formControlName="birthDate" />
 *
 * El valor es texto ISO `AAAA-MM-DD` (o vacío). Se muestra como DD/MM/AAAA. Para llegar a una fecha lejana
 * se elige primero el año, después el mes y por último el día; también se puede ir mes a mes con las flechas.
 * No decide si la fecha «sirve»: eso lo hace el validador del formulario (`birthDateValidator`). El selector
 * solo impide elegir fechas fuera de `min`/`max` (por defecto, de 1900 a hoy).
 */
@Component({
    selector: 'app-date-picker',
    templateUrl: './date-picker.html',
    styleUrl: './date-picker.css',
    providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DatePicker), multi: true }]
})
export class DatePicker implements ControlValueAccessor {
    private host = inject<ElementRef<HTMLElement>>(ElementRef);

    /** id del botón del campo, para que un `<label for>` lo apunte. */
    readonly inputId = input('');
    readonly placeholder = input('DD/MM/AAAA');
    /** Nombre del campo para el lector de pantalla. */
    readonly label = input('fecha');
    /** Fecha más antigua que se puede elegir. */
    readonly min = input(USER_BIRTH_DATE_MIN);
    /** Fecha más reciente que se puede elegir; sin indicar, hoy. */
    readonly max = input<string | undefined>(undefined);
    /** Mes que se muestra al abrir cuando todavía no hay una fecha elegida (por defecto, el del máximo). */
    readonly startAt = input<string | undefined>(undefined);

    readonly monthNames = MONTH_NAMES;
    readonly monthShortNames = MONTH_SHORT_NAMES;
    readonly weekdays = WEEKDAYS;

    readonly value = signal('');
    readonly open = signal(false);
    readonly disabled = signal(false);
    readonly view = signal<View>('days');
    readonly viewYear = signal(new Date().getFullYear());
    /** 1 a 12 */
    readonly viewMonth = signal(1);
    readonly yearPageStart = signal(0);
    /** Posición del calendario en pantallas anchas (en celulares se ancla abajo con CSS). */
    readonly panelTop = signal(0);
    readonly panelLeft = signal(0);

    readonly display = computed(() => formatDisplayDate(this.value()));
    readonly cells = computed<(DayCell | null)[]>(() => monthCells(this.viewYear(), this.viewMonth()));
    readonly years = computed(() => Array.from({ length: YEARS_PER_PAGE }, (_, i) => this.yearPageStart() + i));

    readonly today = () => todayIso();
    readonly maxDate = () => this.max() || todayIso();

    private onChange: (value: string) => void = () => undefined;
    private onTouched: () => void = () => undefined;

    // ------------------------------------------------------------------ ControlValueAccessor

    writeValue(value: string | null): void {
        this.value.set(typeof value === 'string' ? value : '');
    }

    registerOnChange(fn: (value: string) => void): void {
        this.onChange = fn;
    }

    registerOnTouched(fn: () => void): void {
        this.onTouched = fn;
    }

    setDisabledState(disabled: boolean): void {
        this.disabled.set(disabled);

        if (disabled) {
            this.open.set(false);
        }
    }

    // ------------------------------------------------------------------ abrir y cerrar

    toggle(): void {
        if (this.open()) {
            this.close(true);
        } else {
            this.openPanel();
        }
    }

    openPanel(): void {
        if (this.disabled()) {
            return;
        }

        const anchor = parseIso(this.value()) ?? parseIso(this.clamp(this.startAt() || this.maxDate()))!;

        this.viewYear.set(anchor.year);
        this.viewMonth.set(anchor.month);
        this.view.set('days');
        this.open.set(true);
        this.showLayer();
        this.focusLater('.dp-day.dp-selected', '.dp-day.dp-today:not(:disabled)', '.dp-day:not(:disabled)');
    }

    close(returnFocus = false): void {
        if (!this.open()) {
            return;
        }

        this.open.set(false);
        this.onTouched();

        if (returnFocus) {
            this.focusLater('.dp-trigger');
        }
    }

    /** Clic sobre la capa (fuera del calendario): lo cierra. */
    onLayerClick(event: MouseEvent): void {
        if (event.target === event.currentTarget) {
            this.close();
        }
    }

    @HostListener('window:resize')
    @HostListener('window:scroll')
    reposition(): void {
        const layer = this.host.nativeElement.querySelector<HTMLElement>('.dp-panel');
        const trigger = this.host.nativeElement.querySelector<HTMLElement>('.dp-trigger');

        if (!this.open() || !layer || !trigger) {
            return;
        }

        const rect = trigger.getBoundingClientRect();
        const margin = 16;
        const width = Math.min(layer.offsetWidth || 320, window.innerWidth - margin * 2);
        const height = layer.offsetHeight;
        const below = rect.bottom + 8;
        // Si abajo no entra y arriba sí, se abre hacia arriba.
        const top = below + height > window.innerHeight - margin && rect.top - 8 - height >= margin
            ? rect.top - 8 - height
            : below;

        this.panelTop.set(Math.max(margin, top));
        this.panelLeft.set(Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin)));
    }

    onPanelKeydown(event: KeyboardEvent): void {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.close(true);
        }
    }

    // ------------------------------------------------------------------ vista de días

    isDayDisabled(iso: string): boolean {
        return iso < this.min() || iso > this.maxDate();
    }

    isSelected(iso: string): boolean {
        return iso === this.value();
    }

    selectDay(iso: string): void {
        if (this.isDayDisabled(iso)) {
            return;
        }

        this.value.set(iso);
        this.onChange(iso);
        this.close(true);
    }

    dayLabel(iso: string): string {
        return longDateLabel(iso);
    }

    /** Flechas, Re Pág, Av Pág, Inicio y Fin para recorrer los días con el teclado. */
    onDaysKeydown(event: KeyboardEvent): void {
        const current = (event.target as HTMLElement | null)?.dataset?.['iso'];

        if (!current) {
            return;
        }

        const parts = parseIso(current)!;
        const steps: Record<string, string | null> = {
            ArrowLeft: addDays(current, -1),
            ArrowRight: addDays(current, 1),
            ArrowUp: addDays(current, -7),
            ArrowDown: addDays(current, 7),
            Home: addDays(current, -((new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay() + 6) % 7)),
            End: addDays(current, 6 - ((new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay() + 6) % 7)),
            PageUp: this.shiftMonths(current, event.shiftKey ? -12 : -1),
            PageDown: this.shiftMonths(current, event.shiftKey ? 12 : 1)
        };

        if (!(event.key in steps)) {
            return;
        }

        event.preventDefault();

        const target = parseIso(this.clamp(steps[event.key]!))!;

        this.viewYear.set(target.year);
        this.viewMonth.set(target.month);
        this.focusLater(`[data-iso="${toIso(target.year, target.month, target.day)}"]`);
    }

    // ------------------------------------------------------------------ navegación entre meses, años y páginas

    previous(): void {
        this.move(-1);
    }

    next(): void {
        this.move(1);
    }

    canMovePrevious(): boolean {
        return this.canMove(-1);
    }

    canMoveNext(): boolean {
        return this.canMove(1);
    }

    previousLabel(): string {
        return { days: 'Mes anterior', months: 'Año anterior', years: 'Años anteriores' }[this.view()];
    }

    nextLabel(): string {
        return { days: 'Mes siguiente', months: 'Año siguiente', years: 'Años siguientes' }[this.view()];
    }

    showMonths(): void {
        this.view.set(this.view() === 'months' ? 'days' : 'months');
    }

    showYears(): void {
        if (this.view() === 'years') {
            this.view.set('days');
            return;
        }

        this.yearPageStart.set(this.pageStartFor(this.viewYear()));
        this.view.set('years');
    }

    isMonthDisabled(month: number): boolean {
        const year = this.viewYear();

        return toIso(year, month, daysInMonth(year, month)) < this.min() || toIso(year, month, 1) > this.maxDate();
    }

    pickMonth(month: number): void {
        if (this.isMonthDisabled(month)) {
            return;
        }

        this.viewMonth.set(month);
        this.view.set('days');
        this.focusLater('.dp-day.dp-selected', '.dp-day:not(:disabled)');
    }

    isYearDisabled(year: number): boolean {
        return year < this.minYear() || year > this.maxYear();
    }

    pickYear(year: number): void {
        if (this.isYearDisabled(year)) {
            return;
        }

        this.viewYear.set(year);
        this.viewMonth.set(this.monthWithinRange(year, this.viewMonth()));
        this.view.set('months');
    }

    yearsTitle(): string {
        return `${this.yearPageStart()} – ${this.yearPageStart() + YEARS_PER_PAGE - 1}`;
    }

    // ------------------------------------------------------------------ internos

    private minYear(): number {
        return parseIso(this.min())?.year ?? 1900;
    }

    private maxYear(): number {
        return parseIso(this.maxDate())?.year ?? new Date().getFullYear();
    }

    /** Ajusta una fecha para que quede entre `min` y `max`. */
    private clamp(iso: string): string {
        return iso < this.min() ? this.min() : iso > this.maxDate() ? this.maxDate() : iso;
    }

    private shiftMonths(iso: string, months: number): string {
        const parts = parseIso(iso)!;
        const total = parts.year * 12 + (parts.month - 1) + months;
        const year = Math.floor(total / 12);
        const month = (total % 12) + 1;

        return toIso(year, month, Math.min(parts.day, daysInMonth(year, month)));
    }

    /** Si el mes que se estaba mirando no existe dentro del rango del año elegido, el más cercano que sí. */
    private monthWithinRange(year: number, month: number): number {
        for (const candidate of [month, ...Array.from({ length: 12 }, (_, i) => i + 1)]) {
            const first = toIso(year, candidate, 1);
            const last = toIso(year, candidate, daysInMonth(year, candidate));

            if (last >= this.min() && first <= this.maxDate()) {
                return candidate;
            }
        }

        return month;
    }

    /** Las páginas de años terminan siempre en el máximo: la última muestra los años más recientes. */
    private pageStartFor(year: number): number {
        const lastPageStart = this.maxYear() - YEARS_PER_PAGE + 1;
        const fromTheEnd = Math.ceil((lastPageStart - year) / YEARS_PER_PAGE);

        return lastPageStart - Math.max(0, fromTheEnd) * YEARS_PER_PAGE;
    }

    private move(direction: -1 | 1): void {
        if (!this.canMove(direction)) {
            return;
        }

        switch (this.view()) {
            case 'days': {
                const total = this.viewYear() * 12 + (this.viewMonth() - 1) + direction;

                this.viewYear.set(Math.floor(total / 12));
                this.viewMonth.set((total % 12) + 1);
                break;
            }
            case 'months':
                this.viewYear.set(this.viewYear() + direction);
                break;
            case 'years':
                this.yearPageStart.set(this.yearPageStart() + direction * YEARS_PER_PAGE);
                break;
        }
    }

    private canMove(direction: -1 | 1): boolean {
        switch (this.view()) {
            case 'days': {
                const total = this.viewYear() * 12 + (this.viewMonth() - 1) + direction;
                const year = Math.floor(total / 12);
                const month = (total % 12) + 1;

                return toIso(year, month, daysInMonth(year, month)) >= this.min() && toIso(year, month, 1) <= this.maxDate();
            }
            case 'months': {
                const year = this.viewYear() + direction;

                return year >= this.minYear() && year <= this.maxYear();
            }
            case 'years':
                return direction < 0
                    ? this.yearPageStart() > this.minYear()
                    : this.yearPageStart() + YEARS_PER_PAGE <= this.maxYear();
        }
    }

    /** Pasa la capa a la capa superior del navegador (si lo soporta) y ubica el calendario junto al campo. */
    private showLayer(): void {
        setTimeout(() => {
            const layer = this.host.nativeElement.querySelector<HTMLElement>('.dp-layer');

            if (layer && typeof layer.showPopover === 'function') {
                try {
                    layer.showPopover();
                } catch {
                    // Ya estaba mostrada: no hay nada que hacer.
                }
            }

            this.reposition();
        });
    }

    /** Enfoca un elemento después de que Angular termine de dibujar el panel. */
    private focusLater(...selectors: string[]): void {
        setTimeout(() => {
            // Se prueba cada selector en orden: «el día elegido» antes que «el primer día habilitado».
            for (const selector of selectors) {
                const element = this.host.nativeElement.querySelector<HTMLElement>(selector);

                if (element) {
                    element.focus();
                    return;
                }
            }
        });
    }
}
