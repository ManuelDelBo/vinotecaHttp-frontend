import { Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { StatsQuery } from '../../../models/stats';
import { StatsService } from '../../../services/stats.service';
import { BlockState } from '../../../shared/stats/block-state';
import { DateNote } from '../../../shared/stats/date-note';

/** Solo nombre, apellido y cantidad de compras. */
@Component({
  selector: 'app-customers-section',
  imports: [BlockState, DateNote],
  styleUrl: '../../../shared/stats/dashboard.css',
  template: `
    <section aria-labelledby="customersTitle">
      <h2 id="customersTitle">Clientes</h2>
      <article class="card">
        <app-block-state [loading]="data.isLoading()" [failed]="data.status() === 'error'" (retry)="data.reload()" />
        @if (data.hasValue()) {
          @let result = data.value();
          <dl class="figures">
            <div><dt>Compradores</dt><dd>{{ result.buyers }}</dd></div>
            <div><dt>Recurrentes</dt><dd>{{ result.repeatBuyers }}</dd></div>
          </dl>
          @if (result.rows.length === 0) {
            <p class="empty">No hubo compras aprobadas en este período.</p>
          } @else {
            <h3>Clientes con más compras</h3>
            <div class="table-wrap">
              <table>
                <thead><tr><th scope="col">Nombre</th><th scope="col">Apellido</th><th scope="col" class="num">Compras</th></tr></thead>
                <tbody>
                  @for (row of result.rows; track row.customerId) {
                    <tr><td>{{ row.name }}</td><td>{{ row.lastName ?? '—' }}</td><td class="num">{{ row.purchases }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          }
          <app-date-note [quality]="result.dateQuality" />
        }
      </article>
    </section>
  `
})
export class CustomersSection {
  readonly query = input.required<StatsQuery>();

  private stats = inject(StatsService);

  readonly data = rxResource({ params: () => this.query(), stream: ({ params }) => this.stats.customers(params) });
}
