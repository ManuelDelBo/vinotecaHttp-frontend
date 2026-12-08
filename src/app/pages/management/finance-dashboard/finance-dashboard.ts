import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { StatsQuery } from '../../../models/stats';
import { PeriodFilter } from '../../../shared/stats/period-filter';
import { FinanceCostsSection } from './finance-costs';
import { FinanceInventorySection } from './finance-inventory';
import { FinanceProfitabilitySection } from './finance-profitability';
import { FinancePromotionsSection } from './finance-promotions';
import { FinanceSummarySection } from './finance-summary';

/** Panel administrador: estadísticas financieras (`PROFITABILITY_READ`). */
@Component({
  selector: 'app-finance-dashboard',
  imports: [
    RouterLink, PeriodFilter, FinanceSummarySection, FinanceProfitabilitySection, FinancePromotionsSection,
    FinanceInventorySection, FinanceCostsSection
  ],
  styleUrl: '../../../shared/stats/dashboard.css',
  template: `
    <div class="dashboard">
      <a class="back" routerLink="/management">← Gestión interna</a>
      <header>
        <h1>Panel administrador</h1>
        <p class="lead">Facturación, rentabilidad comercial e inventario valorizado. Importes con IVA.</p>
      </header>

      <app-period-filter (changed)="query.set($event)" />

      <p class="date-note">La ganancia y el margen son comerciales: no contemplan gastos operativos.</p>

      <app-finance-summary [query]="query()" />
      <app-finance-profitability [query]="query()" />
      <app-finance-promotions [query]="query()" />
      <app-finance-inventory [query]="query()" />
      <app-finance-costs [query]="query()" />
    </div>
  `
})
export class FinanceDashboard {
  readonly query = signal<StatsQuery>({ period: 'CURRENT_MONTH' });
}
