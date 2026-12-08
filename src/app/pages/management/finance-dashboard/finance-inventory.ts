import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { CostBasis, InventoryGroup } from '../../../models/finance-stats';
import { StatsQuery } from '../../../models/stats';
import { FinanceStatsService } from '../../../services/finance-stats.service';
import { Chart } from '../../../shared/chart/chart';
import { stacked } from '../../../shared/chart/chart-options';
import { MoneyPipe } from '../../../shared/money/money';
import { BlockState } from '../../../shared/stats/block-state';
import { formatDate } from '../../../shared/stats/dashboard-format';
import { BASIS_LABELS, count, onlyInformed } from './finance-format';

const VALUED: CostBasis[] = ['INFORMED', 'ESTIMATED', 'UNVERIFIABLE'];
const group = (groups: InventoryGroup[], basis: CostBasis) => groups.find(item => item.basis === basis);

@Component({
  selector: 'app-finance-inventory',
  imports: [BlockState, Chart, MoneyPipe],
  styleUrl: '../../../shared/stats/dashboard.css',
  templateUrl: './finance-inventory.html'
})
export class FinanceInventorySection {
  readonly query = input.required<StatsQuery>();

  private finance = inject(FinanceStatsService);

  readonly current = rxResource({ stream: () => this.finance.inventoryValue() });
  readonly history = rxResource({ params: () => this.query(), stream: ({ params }) => this.finance.inventoryHistory(params) });
  readonly formatDate = formatDate;
  readonly labels = BASIS_LABELS;
  readonly count = count;

  /** Solo los orígenes con inventario. */
  readonly cards = computed(() => {
    if (!this.current.hasValue()) {
      return [];
    }

    const groups = this.current.value().activeVariants;

    return VALUED.map(basis => ({ basis, data: group(groups, basis) }))
      .filter(card => !!card.data?.variants);
  });

  readonly missing = computed(() => this.current.hasValue()
    ? group(this.current.value().activeVariants, 'MISSING') ?? null
    : null);

  readonly inactive = computed(() => this.current.hasValue()
    ? this.current.value().inactiveVariants.reduce((total, item) => total + item.variants, 0)
    : 0);

  /** Los orígenes presentes en alguna captura del período. */
  readonly bases = computed(() => VALUED.filter(basis =>
    this.history.hasValue() && this.history.value().points.some(point => group(point.byCostBasis, basis)?.variants)));

  readonly plain = computed(() => onlyInformed(this.bases()));

  readonly points = computed(() => (this.history.hasValue() ? this.history.value().points : []).map(point => ({
    date: point.date,
    late: point.timing === 'LATE',
    values: this.bases().map(basis => group(point.byCostBasis, basis)?.costValue ?? 0),
    unitsWithoutCost: group(point.byCostBasis, 'MISSING')?.units ?? 0
  })));

  /** Solo las fechas capturadas: los días sin captura no se interpolan. */
  readonly estimated = computed(() => this.cards().some(card => card.basis === 'ESTIMATED'));
  readonly unitsWithoutCost = computed(() => this.points().some(point => point.unitsWithoutCost > 0));

  readonly chart = computed(() => {
    const points = this.points();

    return stacked(
      points.map(point => formatDate(point.date).slice(0, 5)),
      this.bases().map((basis, index) => ({
        name: this.plain() ? 'Valor al costo' : BASIS_LABELS[basis],
        tone: basis.toLowerCase() as 'informed' | 'estimated' | 'unverifiable',
        values: points.map(point => point.values[index])
      }))
    );
  });
}
