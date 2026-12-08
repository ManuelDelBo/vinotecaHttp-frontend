import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { ProfitabilityBy, ProfitabilityRow } from '../../../models/finance-stats';
import { StatsQuery } from '../../../models/stats';
import { FinanceStatsService } from '../../../services/finance-stats.service';
import { Chart } from '../../../shared/chart/chart';
import { stacked } from '../../../shared/chart/chart-options';
import { MoneyPipe } from '../../../shared/money/money';
import { BlockState } from '../../../shared/stats/block-state';
import { DateNote } from '../../../shared/stats/date-note';
import { BasisItem, BasisTable } from './basis-table';
import { basisSeries, count } from './finance-format';

const DIMENSIONS: { by: ProfitabilityBy; label: string; noun: string }[] = [
  { by: 'PRODUCT', label: 'Producto', noun: 'producto' },
  { by: 'CATEGORY', label: 'Categoría', noun: 'categoría' },
  { by: 'SUPPLIER', label: 'Proveedor', noun: 'proveedor' }
];
const CHART_ROWS = 8;

const item = (row: ProfitabilityRow): BasisItem => ({
  title: row.name,
  subtitle: count(row.units, 'unidad', 'unidades'),
  groups: row.byCostBasis
});

@Component({
  selector: 'app-finance-profitability',
  imports: [BasisTable, BlockState, Chart, DateNote, MoneyPipe],
  styleUrl: '../../../shared/stats/dashboard.css',
  template: `
    <section aria-labelledby="profitabilityTitle">
      <h2 id="profitabilityTitle">Rentabilidad comercial</h2>
      <article class="card">
        <header class="card-head">
          <h3>Por {{ dimension().noun }}</h3>
          <div class="toggle" role="group" aria-label="Agrupar por">
            @for (option of dimensions; track option.by) {
              <button type="button" class="chip" [attr.aria-pressed]="by() === option.by" (click)="by.set(option.by)">{{ option.label }}</button>
            }
          </div>
        </header>
        @if (by() === 'SUPPLIER') {
          <p class="hint">
            Se atribuye al proveedor principal del producto al momento de la venta. No es trazabilidad exacta por lote.
          </p>
        }
        <app-block-state [loading]="data.isLoading()" [failed]="data.status() === 'error'" (retry)="data.reload()" />

        @if (data.hasValue()) {
          @let result = data.value();
          @if (result.rows.length === 0 && !result.unclassified) {
            <p class="empty">No hay ventas en este período.</p>
          } @else if (result.rows.length === 0) {
            <p class="empty">
              Las ventas de este período no guardaron su {{ dimension().noun }}: no se puede analizar sin ese dato
              histórico y no se completa con el actual.
            </p>
          } @else {
            <app-chart [build]="chart()" [height]="chartHeight()" [label]="'Ventas netas por ' + dimension().noun" />
            <app-basis-table [items]="items()" [heading]="dimension().label" [caption]="'Rentabilidad por ' + dimension().noun" />
            <p class="hint">Hasta 20 filas, ordenadas por ganancia y después por venta.</p>
          }

          @if (result.unclassified; as other) {
            <p class="warning">
              Sin datos históricos de {{ dimension().noun }}: {{ other.netSales | money }} de
              {{ result.totalNetSales | money }} en ventas netas.
            </p>
            <app-basis-table [items]="unclassified()" heading="Sin clasificar" caption="Ventas sin dato histórico" />
          }
          <app-date-note [quality]="result.dateQuality" />
        }
      </article>
    </section>
  `
})
export class FinanceProfitabilitySection {
  readonly query = input.required<StatsQuery>();

  private finance = inject(FinanceStatsService);

  readonly dimensions = DIMENSIONS;
  readonly by = signal<ProfitabilityBy>('PRODUCT');
  readonly dimension = computed(() => DIMENSIONS.find(option => option.by === this.by())!);

  readonly data = rxResource({
    params: () => ({ query: this.query(), by: this.by() }),
    stream: ({ params }) => this.finance.profitability(params.query, params.by)
  });

  private rows = computed(() => this.data.hasValue() ? this.data.value().rows : []);
  readonly items = computed(() => this.rows().map(item));
  readonly unclassified = computed(() => {
    const other = this.data.hasValue() ? this.data.value().unclassified : null;

    return other ? [item(other)] : [];
  });

  readonly chartHeight = computed(() => 90 + Math.min(this.rows().length, CHART_ROWS) * 32);
  readonly chart = computed(() => {
    const rows = this.rows().slice(0, CHART_ROWS);

    return stacked(rows.map(row => row.name), basisSeries(rows.map(row => row.byCostBasis)), true);
  });
}
