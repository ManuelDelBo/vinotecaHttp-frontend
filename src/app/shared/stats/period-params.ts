import { HttpParams } from '@angular/common/http';

import { StatsQuery } from '../../models/stats';

/** Parámetros de un pedido de estadísticas: `from` y `to` solo viajan con el rango personalizado. */
export function periodParams(query?: StatsQuery, extra: Record<string, string | number> = {}): HttpParams {
  let params = new HttpParams({ fromObject: extra });

  if (query) {
    params = params.set('period', query.period);

    if (query.period === 'CUSTOM') {
      params = params.set('from', query.from!).set('to', query.to!);
    }
  }

  return params;
}
