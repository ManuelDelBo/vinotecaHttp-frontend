import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { RankingBy, StatsQuery } from '../../../models/stats';
import { StatsService } from '../../../services/stats.service';
import { Chart } from '../../../shared/chart/chart';
import { ranking } from '../../../shared/chart/chart-options';
import { BlockState } from '../../../shared/stats/block-state';
import { DateNote } from '../../../shared/stats/date-note';

const MISSING: Record<RankingBy, string> = { PRODUCT: 'el producto', CATEGORY: 'la categoría', BRAND: 'la marca' };

@Component({
  selector: 'app-ranking-card',
  imports: [BlockState, Chart, DateNote],
  styleUrl: '../../../shared/stats/dashboard.css',
  template: `
    <article class="card">
      <header class="card-head"><h3>{{ heading() }} <small>por unidades</small></h3></header>
      <app-block-state [loading]="data.isLoading()" [failed]="data.status() === 'error'" (retry)="data.reload()" />
      @if (data.hasValue()) {
        @let result = data.value();
        @if (result.totalUnits === 0) {
          <p class="empty">No hubo ventas aprobadas en este período.</p>
        } @else if (result.rows.length === 0) {
          <p class="empty">
            Sin datos históricos: las ventas de este período se registraron sin guardar {{ missing() }}. No se completa
            con la información actual del producto.
          </p>
        } @else {
          <app-chart [build]="chart()" [label]="heading() + ' por unidades'" [height]="32 * result.rows.length + 16" />
          <table class="visually-hidden">
            <caption>{{ heading() }}</caption>
            <tbody>
              @for (row of result.rows; track $index) {
                <tr><th scope="row">{{ row.name }}</th><td>{{ row.units }} unidades</td></tr>
              }
            </tbody>
          </table>
          @if (result.unclassifiedUnits > 0) {
            <p class="hint">{{ result.unclassifiedUnits }} de {{ result.totalUnits }} unidades sin datos históricos.</p>
          }
        }
        <app-date-note [quality]="result.dateQuality" />
      }
    </article>
  `
})
export class RankingCard {
  readonly query = input.required<StatsQuery>();
  readonly by = input.required<RankingBy>();
  readonly heading = input.required<string>();

  private stats = inject(StatsService);

  readonly data = rxResource({
    params: () => ({ query: this.query(), by: this.by() }),
    stream: ({ params }) => this.stats.top(params.query, params.by)
  });
  readonly missing = computed(() => MISSING[this.by()]);

  readonly chart = computed(() => {
    const rows = this.data.hasValue() ? this.data.value().rows : [];

    return ranking('Unidades', rows.map(row => row.name), rows.map(row => row.units));
  });
}
