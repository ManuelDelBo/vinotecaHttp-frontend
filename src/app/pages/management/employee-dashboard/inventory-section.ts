import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { StatsQuery } from '../../../models/stats';
import { StatsService } from '../../../services/stats.service';
import { Chart } from '../../../shared/chart/chart';
import { line } from '../../../shared/chart/chart-options';
import { BlockState } from '../../../shared/stats/block-state';
import { daysBetween, formatDate } from '../../../shared/stats/dashboard-format';

const IDLE_PAGE = 8;

@Component({
  selector: 'app-inventory-section',
  imports: [BlockState, Chart, RouterLink],
  styleUrl: '../../../shared/stats/dashboard.css',
  templateUrl: './inventory-section.html'
})
export class InventorySection {
  readonly query = input.required<StatsQuery>();

  private stats = inject(StatsService);

  readonly lowPage = signal(0);
  readonly idlePage = signal(0);
  readonly low = rxResource({ params: () => this.lowPage(), stream: ({ params }) => this.stats.lowStock(params) });
  readonly idle = rxResource({ stream: () => this.stats.idleStock() });
  readonly history = rxResource({ params: () => this.query(), stream: ({ params }) => this.stats.stockHistory(params) });
  readonly formatDate = formatDate;

  readonly idlePages = computed(() => this.idle.hasValue() ? Math.ceil(this.idle.value().rows.length / IDLE_PAGE) : 0);
  readonly idleRows = computed(() => this.idle.hasValue()
    ? this.idle.value().rows.slice(this.idlePage() * IDLE_PAGE, (this.idlePage() + 1) * IDLE_PAGE)
    : []);

  readonly unknownAge = computed(() => this.idle.hasValue() ? this.idle.value().rows.filter(row => !row.ageKnown).length : 0);

  readonly hasLateCaptures = computed(() => this.history.hasValue() && this.history.value().points.some(p => p.timing === 'LATE'));

  /** Un punto por día del período; sin captura queda vacío. */
  readonly chart = computed(() => {
    if (!this.history.hasValue()) {
      return line('Unidades en stock', [], []);
    }

    const { period, points } = this.history.value();
    const byDate = new Map(points.map(point => [point.date, point.activeUnits]));
    const days = daysBetween(period.from, period.to);

    return line('Unidades en stock', days.map(day => formatDate(day).slice(0, 5)), days.map(day => byDate.get(day) ?? null));
  });
}
