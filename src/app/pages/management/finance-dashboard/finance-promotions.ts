import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { CostBasis, FinancePromotionRow } from '../../../models/finance-stats';
import { StatsQuery } from '../../../models/stats';
import { FinanceStatsService } from '../../../services/finance-stats.service';
import { formatMoney, MoneyPipe } from '../../../shared/money/money';
import { BlockState } from '../../../shared/stats/block-state';
import { DateNote } from '../../../shared/stats/date-note';
import { BasisItem, BasisTable } from './basis-table';
import { count } from './finance-format';

/** Completa: todas sus líneas tienen costo informado o estimado. */
export function promotionStatus(row: FinancePromotionRow): { complete: boolean; reason: string } {
  const lines = (basis: CostBasis) => row.byCostBasis.find(group => group.basis === basis)?.lines ?? 0;
  const noun = (count: number) => `${count} ${count === 1 ? 'línea' : 'líneas'}`;
  const problems = [
    lines('MISSING') ? `${noun(lines('MISSING'))} sin costo` : '',
    lines('UNVERIFIABLE') ? `${noun(lines('UNVERIFIABLE'))} con costo no verificable` : ''
  ].filter(Boolean);

  if (problems.length) {
    return { complete: false, reason: `No se puede calcular toda su rentabilidad: ${problems.join(' y ')}.` };
  }

  return { complete: true, reason: lines('ESTIMATED') ? 'Incluye costos estimados.' : '' };
}

@Component({
  selector: 'app-finance-promotions',
  imports: [BasisTable, BlockState, DateNote, MoneyPipe],
  styleUrl: '../../../shared/stats/dashboard.css',
  template: `
    <section aria-labelledby="financePromotionsTitle">
      <h2 id="financePromotionsTitle">Promociones</h2>
      <article class="card">
        <app-block-state [loading]="data.isLoading()" [failed]="data.status() === 'error'" (retry)="data.reload()" />
        @if (data.hasValue()) {
          @let result = data.value();
          @if (result.rows.length === 0) {
            <p class="empty">No se registraron promociones en las ventas de este período.</p>
          } @else {
            <dl class="figures">
              <div><dt>Promociones utilizadas</dt><dd>{{ result.rows.length }}</dd></div>
              <div><dt>Unidades vendidas</dt><dd>{{ units() }}</dd></div>
              <div><dt>Ventas netas</dt><dd>{{ result.promotionNetSales | money }}</dd></div>
              <div><dt>Descuentos</dt><dd>{{ result.promotionDiscount | money }}</dd></div>
            </dl>
            <app-basis-table [items]="items()" heading="Promoción" caption="Resultados por promoción y origen del costo" />
            <p class="hint">Completa: todas las líneas tienen costo informado o estimado.</p>
          }
          @if (result.unknownPromotionNetSales > 0) {
            <p class="warning">
              De {{ result.unknownPromotionNetSales | money }} en ventas no se sabe si tuvieron promoción: esas ventas no
              guardaron el dato.
            </p>
          }
          <app-date-note [quality]="result.dateQuality" />
        }
      </article>
    </section>
  `
})
export class FinancePromotionsSection {
  readonly query = input.required<StatsQuery>();

  private finance = inject(FinanceStatsService);

  readonly data = rxResource({ params: () => this.query(), stream: ({ params }) => this.finance.promotions(params) });
  readonly units = computed(() => this.data.hasValue() ? this.data.value().rows.reduce((total, row) => total + row.units, 0) : 0);

  readonly items = computed<BasisItem[]>(() => (this.data.hasValue() ? this.data.value().rows : []).map(row => {
    const status = promotionStatus(row);

    return {
      title: row.name,
      badge: status.complete ? 'Completa' : 'Incompleta',
      subtitle: `${row.campaignName ? row.campaignName + ' · ' : ''}${count(row.units, 'unidad', 'unidades')} · ${formatMoney(row.netSales)} netos · `
        + `${formatMoney(row.discount)} de descuento`,
      note: status.reason,
      groups: row.byCostBasis
    };
  }));
}
