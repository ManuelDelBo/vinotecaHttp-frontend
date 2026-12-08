import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { StatsQuery } from '../../../models/stats';
import { StatsService } from '../../../services/stats.service';
import { BlockState } from '../../../shared/stats/block-state';
import { changeText, formatDate } from '../../../shared/stats/dashboard-format';
import { DateNote } from '../../../shared/stats/date-note';

interface Kpi {
  label: string;
  value: number;
  previous: number;
  change: number | null;
}

@Component({
  selector: 'app-summary-section',
  imports: [BlockState, DateNote],
  styleUrl: '../../../shared/stats/dashboard.css',
  templateUrl: './summary-section.html'
})
export class SummarySection {
  readonly query = input.required<StatsQuery>();

  private stats = inject(StatsService);

  readonly data = rxResource({ params: () => this.query(), stream: ({ params }) => this.stats.summary(params) });
  readonly formatDate = formatDate;
  readonly changeText = changeText;

  readonly kpis = computed<Kpi[]>(() => {
    if (!this.data.hasValue()) {
      return [];
    }

    const { current, previous, changePercent } = this.data.value();

    return [
      { label: 'Ventas', value: current.sales, previous: previous.sales, change: changePercent.sales },
      { label: 'Unidades vendidas', value: current.units, previous: previous.units, change: changePercent.units },
      { label: 'Compradores', value: current.buyers, previous: previous.buyers, change: changePercent.buyers },
      { label: 'Pedidos creados', value: current.orders.total, previous: previous.orders.total, change: changePercent.orders }
    ];
  });

  readonly orderStates = computed(() => {
    if (!this.data.hasValue()) {
      return [];
    }

    const current = this.data.value().current.orders;
    const previous = this.data.value().previous.orders;

    return [
      { label: 'Pagados', value: current.paid, previous: previous.paid },
      { label: 'Pendientes de pago', value: current.pendingPayment, previous: previous.pendingPayment },
      { label: 'Cancelados', value: current.cancelled, previous: previous.cancelled }
    ];
  });
}
