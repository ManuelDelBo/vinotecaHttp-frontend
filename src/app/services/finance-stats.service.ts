import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_URL } from '../config/api';
import {
  CostEvolution, FinancePromotions, FinanceSummary, InventoryHistory, InventoryValue, Profitability, ProfitabilityBy
} from '../models/finance-stats';
import { StatsQuery } from '../models/stats';
import { periodParams } from '../shared/stats/period-params';

/** Estadísticas FINANCIERAS. El servidor exige `PROFITABILITY_READ` en cada pedido. */
@Injectable({ providedIn: 'root' })
export class FinanceStatsService {
  private http = inject(HttpClient);
  private apiUrl = `${API_URL}/api/stats/finance`;

  summary(query: StatsQuery): Observable<FinanceSummary> {
    return this.get('summary', query);
  }

  profitability(query: StatsQuery, by: ProfitabilityBy, limit = 20): Observable<Profitability> {
    return this.get('profitability', query, { by, limit });
  }

  promotions(query: StatsQuery): Observable<FinancePromotions> {
    return this.get('promotions', query);
  }

  /** Situación de hoy: no depende del período. */
  inventoryValue(): Observable<InventoryValue> {
    return this.get('inventory-value');
  }

  inventoryHistory(query: StatsQuery): Observable<InventoryHistory> {
    return this.get('inventory-history', query);
  }

  costEvolution(query: StatsQuery, variantId: string): Observable<CostEvolution> {
    return this.get('cost-evolution', query, { variantId });
  }

  private get<T>(path: string, query?: StatsQuery, extra: Record<string, string | number> = {}): Observable<T> {
    return this.http.get<T>(`${this.apiUrl}/${path}`, { params: periodParams(query, extra) });
  }
}
