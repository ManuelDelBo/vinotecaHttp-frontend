import { Component, input } from '@angular/core';

import { DateQuality } from '../../../models/stats';

/** Aviso de fechas de venta recuperadas: no son aprobaciones verificadas. */
@Component({
  selector: 'app-date-note',
  styleUrl: './dashboard.css',
  template: `
    @if (quality().containsApproximateDates) {
      <p class="date-note">
        Fechas aproximadas en {{ quality().approximateSales }} de {{ quality().sales }} ventas: no son aprobaciones
        verificadas.
      </p>
    }
  `
})
export class DateNote {
  readonly quality = input.required<DateQuality>();
}
