import { Component, computed, input } from '@angular/core';

import { CostGroup } from '../../../models/finance-stats';
import { MoneyPipe } from '../../../shared/money/money';
import { BASIS_LABELS, onlyInformed, percent, presentBases, profitTone } from './finance-format';

export interface BasisItem {
  title: string;
  subtitle: string;
  badge?: string;
  note?: string;
  groups: CostGroup[];
}

/** Una fila por origen del costo de cada elemento. A propósito no suma los orígenes entre sí. */
@Component({
  selector: 'app-basis-table',
  imports: [MoneyPipe],
  styleUrl: '../../../shared/stats/dashboard.css',
  template: `
    <div class="table-wrap">
      <table class="stack">
        <caption class="visually-hidden">{{ caption() }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ heading() }}</th>
            @if (!plain()) { <th scope="col">Origen del costo</th> }
            <th scope="col" class="num">Ventas netas</th><th scope="col" class="num">Costo</th>
            <th scope="col" class="num">Ganancia comercial bruta</th><th scope="col" class="num">Margen comercial</th>
            @if (!plain()) { <th scope="col" class="num">Cobertura</th> }
          </tr>
        </thead>
        <tbody>
          @for (item of rows(); track $index) {
            @for (group of item.groups; track group.basis) {
              <tr [class.group-start]="$first">
                @if ($first) {
                  <th scope="rowgroup" [attr.rowspan]="item.groups.length">
                    {{ item.title }}
                    @if (item.badge) { <span class="badge">{{ item.badge }}</span> }
                    <small>{{ item.subtitle }}</small>
                    @if (item.note) { <small>{{ item.note }}</small> }
                  </th>
                }
                @if (!plain()) {
                  <td data-label="Origen del costo"><span class="swatch swatch-{{ group.basis }}" aria-hidden="true"></span>{{ labels[group.basis] }}</td>
                }
                <td class="num" data-label="Ventas netas">{{ group.netSales | money }}</td>
                <td class="num" data-label="Costo">{{ group.cost === null ? '—' : (group.cost | money) }}</td>
                <td class="num {{ profitTone(group.grossProfit) }}" data-label="Ganancia comercial bruta">{{ group.grossProfit === null ? '—' : (group.grossProfit | money) }}</td>
                <td class="num" data-label="Margen comercial">{{ percent(group.marginPercent) }}</td>
                @if (!plain()) { <td class="num" data-label="Cobertura">{{ percent(group.salesSharePercent) }}</td> }
              </tr>
            }
          }
        </tbody>
      </table>
    </div>
  `
})
export class BasisTable {
  readonly items = input.required<BasisItem[]>();
  readonly heading = input.required<string>();
  readonly caption = input.required<string>();

  readonly labels = BASIS_LABELS;
  readonly percent = percent;
  readonly profitTone = profitTone;

  readonly plain = computed(() => onlyInformed(presentBases(this.items().map(item => item.groups))));

  /** Solo los orígenes con ventas. */
  readonly rows = computed(() => this.items().map(item => ({ ...item, groups: item.groups.filter(group => group.lines > 0) })));
}
