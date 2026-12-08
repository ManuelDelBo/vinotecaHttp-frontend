import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';

import { API_URL } from '../config/api';
import {
  Customers, IdleStock, IdleStockPage, LowStock, Promotions, Ranking, RankingBy, SalesHistory, StatsQuery,
  StatsSummary, StockHistory
} from '../models/stats';

/** El servidor acepta hasta 100 filas por página. */
const MAX_PAGE = 100;

/** Estadísticas OPERATIVAS. A propósito no conoce los endpoints financieros. */
@Injectable({ providedIn: 'root' })
export class StatsService {
  private http = inject(HttpClient);
  private apiUrl = `${API_URL}/api/stats/operations`;

  summary(query: StatsQuery): Observable<StatsSummary> {
    return this.get('summary', query);
  }

  salesHistory(query: StatsQuery): Observable<SalesHistory> {
    return this.get('sales-history', query);
  }

  top(query: StatsQuery, by: RankingBy, limit = 8): Observable<Ranking> {
    return this.get('top', query, { by, limit });
  }

  customers(query: StatsQuery, limit = 8): Observable<Customers> {
    return this.get('customers', query, { limit });
  }

  promotions(query: StatsQuery): Observable<Promotions> {
    return this.get('promotions', query);
  }

  stockHistory(query: StatsQuery): Observable<StockHistory> {
    return this.get('stock-history', query);
  }

  /** Situación actual: no depende del período. */
  lowStock(page: number, size = 8): Observable<LowStock> {
    return this.get('low-stock', undefined, { page, size });
  }

  /** Situación actual. Recorre todas las páginas porque el servidor no informa el total de unidades. */
  idleStock(): Observable<IdleStock> {
    const fetch = (page: number) => this.get<IdleStockPage>('idle-stock', undefined, { page, size: MAX_PAGE });

    return fetch(0).pipe(
      switchMap(first => {
        const rest = Array.from({ length: Math.max(0, first.page.totalPages - 1) }, (_, i) => fetch(i + 1));

        return (rest.length ? forkJoin(rest) : of([] as IdleStockPage[])).pipe(map(others => {
          const rows = [first, ...others].flatMap(page => page.content);

          return {
            idleDays: first.idleDays,
            count: first.count,
            units: rows.reduce((total, row) => total + row.stock, 0),
            rows
          };
        }));
      })
    );
  }

  private get<T>(path: string, query?: StatsQuery, extra: Record<string, string | number> = {}): Observable<T> {
    let params = new HttpParams({ fromObject: extra });

    if (query) {
      params = params.set('period', query.period);

      if (query.period === 'CUSTOM') {
        params = params.set('from', query.from!).set('to', query.to!);
      }
    }

    return this.http.get<T>(`${this.apiUrl}/${path}`, { params });
  }
}
