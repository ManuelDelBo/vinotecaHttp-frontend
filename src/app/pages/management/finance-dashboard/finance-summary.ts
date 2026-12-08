import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { CostBasis, CostGroup } from '../../../models/finance-stats';
import { StatsQuery } from '../../../models/stats';
import { FinanceStatsService } from '../../../services/finance-stats.service';
import { Chart } from '../../../shared/chart/chart';
import { stacked } from '../../../shared/chart/chart-options';
import { formatMoney, MoneyPipe } from '../../../shared/money/money';
import { BlockState } from '../../../shared/stats/block-state';
import { changeText, formatDate } from '../../../shared/stats/dashboard-format';
import { DateNote } from '../../../shared/stats/date-note';
import { BASIS_LABELS, basisSeries, onlyInformed, percent, pointsChange, presentBases, profitTone, relativeChange } from './finance-format';

/** Los orígenes con costo calculable. «Sin costo» se informa aparte. */
const WITH_COST: CostBasis[] = ['INFORMED', 'ESTIMATED', 'UNVERIFIABLE'];

@Component({
  selector: 'app-finance-summary',
  imports: [BlockState, Chart, DateNote, MoneyPipe],
  styleUrl: '../../../shared/stats/dashboard.css',
  templateUrl: './finance-summary.html'
})
export class FinanceSummarySection {
  readonly query = input.required<StatsQuery>();

  private finance = inject(FinanceStatsService);

  readonly data = rxResource({ params: () => this.query(), stream: ({ params }) => this.finance.summary(params) });
  readonly formatDate = formatDate;
  readonly changeText = changeText;

  readonly amounts = computed(() => {
    if (!this.data.hasValue()) {
      return [];
    }

    const { current, previous, revenueChangePercent, averageTicketChangePercent } = this.data.value();
    const money = (value: number | null) => value === null ? '—' : formatMoney(value);

    return [
      { label: 'Facturación', value: money(current.revenue), before: money(previous.revenue), change: previous.revenue ? revenueChangePercent : null },
      { label: 'Ticket promedio', value: money(current.averageTicket), before: money(previous.averageTicket), change: previous.averageTicket ? averageTicketChangePercent : null },
      { label: 'Descuentos aplicados', value: money(current.discounts), before: money(previous.discounts), change: relativeChange(current.discounts, previous.discounts) }
    ];
  });

  /** Costo, ganancia y margen: un valor por origen, nunca un total combinado. */
  readonly byBasis = computed(() => {
    if (!this.data.hasValue()) {
      return [];
    }

    const { current, previous } = this.data.value();
    const find = (groups: CostGroup[], basis: CostBasis) => groups.find(group => group.basis === basis);
    const card = (label: string, field: 'cost' | 'grossProfit' | 'marginPercent') => ({
      label,
      rows: WITH_COST.filter(basis => find(current.byCostBasis, basis)?.lines).map(basis => {
        const now = find(current.byCostBasis, basis);
        const then = find(previous.byCostBasis, basis);
        const value = now?.lines ? now[field] : null;
        const before = then?.lines ? then[field] : null;
        const points = field === 'marginPercent';
        const format = (amount: number | null) => points ? percent(amount) : amount === null ? '—' : formatMoney(amount);

        return {
          basis,
          label: BASIS_LABELS[basis],
          value: format(value),
          tone: field === 'grossProfit' ? profitTone(value) : '',
          before: format(before),
          change: points ? pointsChange(value, before) : relativeChange(value, before),
          unit: points ? 'puntos' : '%'
        };
      })
    });

    return [card('Costo de ventas', 'cost'), card('Ganancia comercial bruta', 'grossProfit'), card('Margen comercial', 'marginPercent')]
      .map(item => ({ ...item, plain: item.rows.length === 1 && item.rows[0].basis === 'INFORMED' }));
  });

  readonly missing = computed(() => this.data.hasValue()
    ? this.data.value().current.byCostBasis.find(group => group.basis === 'MISSING' && group.lines > 0) ?? null
    : null);

  readonly missingShare = computed(() => percent(this.missing()?.salesSharePercent ?? null));

  readonly mixedOrigins = computed(() => this.data.hasValue()
    && !onlyInformed(presentBases([this.data.value().current.byCostBasis, this.data.value().previous.byCostBasis])));

  readonly chart = computed(() => {
    const data = this.data.hasValue() ? this.data.value() : null;

    return stacked(['Actual', 'Anterior'], basisSeries(data ? [data.current.byCostBasis, data.previous.byCostBasis] : []), true);
  });
}
