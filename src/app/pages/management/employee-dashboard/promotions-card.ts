import { Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { StatsQuery } from '../../../models/stats';
import { StatsService } from '../../../services/stats.service';
import { BlockState } from '../../../shared/stats/block-state';
import { DateNote } from '../../../shared/stats/date-note';

@Component({
  selector: 'app-promotions-card',
  imports: [BlockState, DateNote],
  styleUrl: '../../../shared/stats/dashboard.css',
  template: `
    <article class="card">
      <header class="card-head"><h3>Promociones utilizadas</h3></header>
      <app-block-state [loading]="data.isLoading()" [failed]="data.status() === 'error'" (retry)="data.reload()" />
      @if (data.hasValue()) {
        @let result = data.value();
        @if (result.rows.length === 0) {
          <p class="empty">No se registraron promociones en las ventas de este período.</p>
        } @else {
          <p class="hint">{{ result.promotionUnits }} de {{ result.totalUnits }} unidades se vendieron con promoción.</p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th scope="col">Promoción</th><th scope="col">Campaña</th><th scope="col" class="num">Ventas</th><th scope="col" class="num">Unidades</th></tr>
              </thead>
              <tbody>
                @for (row of result.rows; track $index) {
                  <tr><td>{{ row.name }}</td><td>{{ row.campaignName ?? '—' }}</td><td class="num">{{ row.sales }}</td><td class="num">{{ row.units }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        }
        @if (result.unknownPromotionUnits > 0) {
          <p class="hint">
            De {{ result.unknownPromotionUnits }} unidades no se sabe si tuvieron promoción: esas ventas no guardaron ese dato.
          </p>
        }
        <app-date-note [quality]="result.dateQuality" />
      }
    </article>
  `
})
export class PromotionsCard {
  readonly query = input.required<StatsQuery>();

  private stats = inject(StatsService);

  readonly data = rxResource({ params: () => this.query(), stream: ({ params }) => this.stats.promotions(params) });
}
