import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { StatsQuery } from '../../../models/stats';
import { ActivitySection } from './activity-section';
import { CustomersSection } from './customers-section';
import { InventorySection } from './inventory-section';
import { PeriodFilter } from '../../../shared/stats/period-filter';
import { SummarySection } from './summary-section';

/** Panel del empleado: estadísticas operativas. No muestra ni pide ningún dato financiero. */
@Component({
  selector: 'app-employee-dashboard',
  imports: [RouterLink, PeriodFilter, SummarySection, ActivitySection, CustomersSection, InventorySection],
  styleUrl: '../../../shared/stats/dashboard.css',
  template: `
    <div class="dashboard">
      <a class="back" routerLink="/management">← Gestión interna</a>
      <header>
        <h1>Panel del empleado</h1>
        <p class="lead">Ventas, clientes e inventario de la vinoteca.</p>
      </header>

      <app-period-filter (changed)="query.set($event)" />
      <app-summary-section [query]="query()" />
      <app-activity-section [query]="query()" />
      <app-customers-section [query]="query()" />
      <app-inventory-section [query]="query()" />
    </div>
  `
})
export class EmployeeDashboard {
  readonly query = signal<StatsQuery>({ period: 'CURRENT_MONTH' });
}
