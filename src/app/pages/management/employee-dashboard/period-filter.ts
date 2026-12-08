import { Component, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { StatsPeriodType, StatsQuery } from '../../../models/stats';
import { DatePicker } from '../../../shared/date-picker/date-picker';
import { todayIso } from '../../../shared/validation/user-rules';

export const PERIODS: { type: StatsPeriodType; label: string }[] = [
  { type: 'LAST_7_DAYS', label: 'Últimos 7 días' },
  { type: 'LAST_30_DAYS', label: 'Últimos 30 días' },
  { type: 'LAST_90_DAYS', label: 'Últimos 90 días' },
  { type: 'CURRENT_MONTH', label: 'Mes actual' },
  { type: 'CURRENT_YEAR', label: 'Año actual' },
  { type: 'PREVIOUS_YEAR', label: 'Año anterior' },
  { type: 'CUSTOM', label: 'Personalizado' }
];

/** Filtro de período. El rango personalizado recién se aplica con el botón y si es válido. */
@Component({
  selector: 'app-period-filter',
  imports: [ReactiveFormsModule, DatePicker],
  styleUrl: './dashboard.css',
  template: `
    <div class="periods" role="group" aria-label="Período">
      @for (period of periods; track period.type) {
        <button type="button" class="chip" [attr.aria-pressed]="selected() === period.type" (click)="select(period.type)">
          {{ period.label }}
        </button>
      }
    </div>

    @if (selected() === 'CUSTOM') {
      <div class="range">
        <div class="range-field">
          <label for="statsFrom">Desde</label>
          <app-date-picker inputId="statsFrom" label="fecha desde" min="2000-01-01" [formControl]="from" />
        </div>
        <div class="range-field">
          <label for="statsTo">Hasta</label>
          <app-date-picker inputId="statsTo" label="fecha hasta" min="2000-01-01" [formControl]="to" />
        </div>
        <button type="button" class="dash-btn apply" (click)="apply()">Aplicar</button>
        @if (error()) {
          <p class="range-error" role="alert">{{ error() }}</p>
        }
      </div>
    }
  `
})
export class PeriodFilter {
  readonly changed = output<StatsQuery>();

  readonly periods = PERIODS;
  readonly selected = signal<StatsPeriodType>('CURRENT_MONTH');
  readonly error = signal('');
  readonly from = new FormControl('', { nonNullable: true });
  readonly to = new FormControl('', { nonNullable: true });

  select(type: StatsPeriodType): void {
    this.selected.set(type);
    this.error.set('');

    if (type !== 'CUSTOM') {
      this.changed.emit({ period: type });
    }
  }

  /** Las mismas reglas que valida el servidor. */
  apply(): void {
    const from = this.from.value;
    const to = this.to.value;
    let error = '';

    if (!from || !to) {
      error = 'Elegí las dos fechas.';
    } else if (from > to) {
      error = 'La fecha «desde» no puede ser posterior a «hasta».';
    } else if (to > todayIso()) {
      error = 'El rango no puede incluir fechas futuras.';
    } else if (to >= `${Number(from.slice(0, 4)) + 2}${from.slice(4)}`) {
      error = 'El rango no puede superar los 2 años.';
    }

    this.error.set(error);

    if (!error) {
      this.changed.emit({ period: 'CUSTOM', from, to });
    }
  }
}
