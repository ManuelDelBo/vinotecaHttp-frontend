import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { Granularity, StatsQuery } from '../../../models/stats';
import { StatsService } from '../../../services/stats.service';
import { Chart } from '../../../shared/chart/chart';
import { columns } from '../../../shared/chart/chart-options';
import { BlockState } from '../../../shared/stats/block-state';
import { bucketLabel, formatDate } from '../../../shared/stats/dashboard-format';
import { DateNote } from '../../../shared/stats/date-note';
import { PromotionsCard } from './promotions-card';
import { RankingCard } from './ranking-card';

const GRANULARITY: Record<Granularity, string> = { DAY: 'por día', WEEK: 'por semana', MONTH: 'por mes' };

@Component({
  selector: 'app-activity-section',
  imports: [BlockState, Chart, DateNote, PromotionsCard, RankingCard],
  styleUrl: '../../../shared/stats/dashboard.css',
  templateUrl: './activity-section.html'
})
export class ActivitySection {
  readonly query = input.required<StatsQuery>();

  private stats = inject(StatsService);

  readonly history = rxResource({ params: () => this.query(), stream: ({ params }) => this.stats.salesHistory(params) });
  readonly measure = signal<'sales' | 'units'>('sales');
  readonly formatDate = formatDate;
  readonly granularity = GRANULARITY;

  readonly measureName = computed(() => this.measure() === 'sales' ? 'Ventas' : 'Unidades');
  readonly hasSales = computed(() => this.history.hasValue() && this.history.value().points.some(p => p.sales > 0));

  readonly chart = computed(() => {
    const data = this.history.hasValue() ? this.history.value() : null;
    const points = data?.points ?? [];
    const measure = this.measure();

    return columns(
      this.measureName(),
      points.map(point => bucketLabel(point, data!.granularity)),
      points.map(point => point[measure])
    );
  });
}
