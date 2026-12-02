import { Component, computed, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';

import { DatePicker } from '../date-picker/date-picker';
import { isTime, joinLocalDateTime, parseLocalDateTime, todayInArgentina } from './local-datetime';

/** Límites del calendario cuando no se indican (las vigencias son siempre cercanas, no fechas de nacimiento). */
const FALLBACK_MIN_DATE = '2020-01-01';
const FALLBACK_MAX_DATE = '2100-12-31';

/**
 * Selector de fecha y hora para las vigencias de campañas y promociones. Se usa como cualquier campo de formulario:
 *
 *   <app-datetime-picker inputId="startAt" label="inicio" defaultTime="00:00" formControlName="startAt" />
 *
 * El valor es un texto `AAAA-MM-DDTHH:mm` (o vacío): la fecha y la hora LOCALES de Argentina que eligió la persona, sin
 * zona ni conversión (ver shared/datetime/local-datetime.ts). Reutiliza el calendario de la tienda (`app-date-picker`)
 * y agrega la hora. Si la persona elige un día sin haber elegido hora, se usa `defaultTime` (00:00 para un inicio,
 * 23:59 para un fin). El selector solo impide días fuera de `min` y `max`: si la hora es válida para la vigencia lo
 * decide el formulario con `periodProblem`.
 */
@Component({
    selector: 'app-datetime-picker',
    imports: [DatePicker, FormsModule],
    templateUrl: './datetime-picker.html',
    styleUrl: './datetime-picker.css',
    providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DatetimePicker), multi: true }]
})
export class DatetimePicker implements ControlValueAccessor {
    /** id del campo de fecha, para que un `<label for>` lo apunte (el de la hora es `<id>-time`). */
    readonly inputId = input('');
    /** Nombre del campo para el lector de pantalla («inicio», «fin»...). */
    readonly label = input('fecha y hora');
    /** Hora con la que se completa al elegir un día sin hora. */
    readonly defaultTime = input('00:00');
    /** Primer día elegible (`AAAA-MM-DD` o `AAAA-MM-DDTHH:mm`); vacío = sin límite práctico. */
    readonly min = input('');
    /** Último día elegible (`AAAA-MM-DD` o `AAAA-MM-DDTHH:mm`); vacío = sin límite práctico. */
    readonly max = input('');
    /** Mes que se muestra al abrir el calendario si todavía no hay fecha; por defecto, hoy en Argentina. */
    readonly startAt = input('');
    /** Muestra la aclaración «Hora de Argentina». */
    readonly showZone = input(true);

    readonly date = signal('');
    readonly time = signal('');
    readonly disabled = signal(false);

    readonly minDate = computed(() => this.dayOf(this.min()) || FALLBACK_MIN_DATE);
    readonly maxDate = computed(() => this.dayOf(this.max()) || FALLBACK_MAX_DATE);
    readonly calendarStart = computed(() => this.dayOf(this.startAt()) || this.clamp(todayInArgentina()));
    readonly timeId = computed(() => (this.inputId() ? `${this.inputId()}-time` : ''));

    private onChange: (value: string) => void = () => undefined;
    private onTouched: () => void = () => undefined;

    // ------------------------------------------------------------------ ControlValueAccessor

    writeValue(value: string | null): void {
        const parts = parseLocalDateTime(value);

        this.date.set(parts?.date ?? '');
        this.time.set(parts?.time ?? '');
    }

    registerOnChange(fn: (value: string) => void): void {
        this.onChange = fn;
    }

    registerOnTouched(fn: () => void): void {
        this.onTouched = fn;
    }

    setDisabledState(disabled: boolean): void {
        this.disabled.set(disabled);
    }

    // ------------------------------------------------------------------ eventos

    onDateChange(value: string | null): void {
        this.date.set(value ?? '');

        // Al elegir un día sin hora se completa la hora por defecto, para que el valor quede completo.
        if (this.date() && !this.time()) {
            this.time.set(isTime(this.defaultTime()) ? this.defaultTime() : '00:00');
        }

        this.emit();
    }

    onTimeChange(value: string): void {
        this.time.set(isTime(value) ? value : '');
        this.emit();
    }

    onBlur(): void {
        this.onTouched();
    }

    // ------------------------------------------------------------------ interno

    private emit(): void {
        // Valor completo o vacío: nunca una fecha sin hora ni una hora sin fecha.
        this.onChange(joinLocalDateTime(this.date(), this.time()));
    }

    private dayOf(value: string): string {
        return value ? value.slice(0, 10) : '';
    }

    private clamp(day: string): string {
        const min = this.minDate();
        const max = this.maxDate();

        return day < min ? min : day > max ? max : day;
    }
}
