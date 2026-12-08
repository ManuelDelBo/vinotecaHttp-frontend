import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { CostPoint } from '../../../models/finance-stats';
import { StatsQuery } from '../../../models/stats';
import { FinanceStatsService } from '../../../services/finance-stats.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { Chart } from '../../../shared/chart/chart';
import { costTrend } from '../../../shared/chart/chart-options';
import { MoneyPipe } from '../../../shared/money/money';
import { BlockState } from '../../../shared/stats/block-state';
import { formatDate } from '../../../shared/stats/dashboard-format';
import { BASIS_LABELS, SOURCE_LABELS } from './finance-format';

const PAGE = 8;
const TYPES: Record<CostPoint['type'], string> = {
  ENTRY: 'Ingreso', SALE: 'Venta', CANCELLATION: 'Cancelación', ADJUSTMENT: 'Ajuste'
};

@Component({
  selector: 'app-finance-costs',
  imports: [BlockState, Chart, MoneyPipe],
  styleUrl: '../../../shared/stats/dashboard.css',
  templateUrl: './finance-costs.html'
})
export class FinanceCostsSection {
  readonly query = input.required<StatsQuery>();

  private finance = inject(FinanceStatsService);
  private variants = inject(ProductVariantService);

  readonly search = signal<{ term: string; page: number } | undefined>(undefined);
  readonly selected = signal<string | null>(null);
  readonly labels = BASIS_LABELS;
  readonly sources = SOURCE_LABELS;
  readonly types = TYPES;
  readonly formatDate = formatDate;

  readonly results = rxResource({
    params: () => this.search(),
    stream: ({ params }) => this.variants.getStock({ search: params.term }, { page: params.page, size: PAGE })
  });

  readonly data = rxResource({
    params: () => {
      const id = this.selected();

      return id ? { id, query: this.query() } : undefined;
    },
    stream: ({ params }) => this.finance.costEvolution(params.query, params.id)
  });

  readonly chart = computed(() => {
    const points = this.data.hasValue() ? this.data.value().points : [];

    return costTrend(
      points.map(point => formatDate(point.date.slice(0, 10)).slice(0, 5)),
      points.map(point => point.averageCostAfter),
      points.map(point => point.purchase ? point.unitCost : null)
    );
  });

  find(event: Event, term: string): void {
    event.preventDefault();
    this.search.set({ term: term.trim(), page: 0 });
  }

  goTo(page: number): void {
    this.search.update(current => current && { ...current, page });
  }
}
