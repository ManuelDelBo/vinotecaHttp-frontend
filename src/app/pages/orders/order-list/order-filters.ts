import { ParamMap, Params } from '@angular/router';

import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '../../../models/page';

export const ORDER_SORT_OPTIONS = [
  { value: 'newest', label: 'Más recientes primero' },
  { value: 'oldest', label: 'Más antiguos primero' },
  { value: 'total_desc', label: 'Mayor importe primero' },
  { value: 'total_asc', label: 'Menor importe primero' }
] as const;

/** Filtros del listado de gestión. Los que están en su valor por defecto no viajan ni al backend ni a la URL. */
export interface OrderFilters {
  search?: string;
  /** AAAA-MM-DD, día de Argentina. */
  from?: string;
  to?: string;
  order?: string;
}

/** Claves de la URL que describen el listado: el detalle las devuelve tal cual al volver. */
export const ORDER_LIST_QUERY_KEYS = ['userId', 'userName', 'search', 'from', 'to', 'order', 'page', 'size'] as const;

export const SEARCH_MAX_LENGTH = 100;

export interface OrderListState {
  filters: OrderFilters;
  /** Desde 0 (en la URL, desde 1). */
  page: number;
  size: number;
}

const isDate = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value) === true;

/** Arma los filtros sin los valores vacíos o por defecto. */
export function cleanFilters(filters: OrderFilters): OrderFilters {
  const search = filters.search?.trim().slice(0, SEARCH_MAX_LENGTH);
  const known = ORDER_SORT_OPTIONS.some(option => option.value === filters.order);

  return {
    ...(search ? { search } : {}),
    ...(filters.from && isDate(filters.from) ? { from: filters.from } : {}),
    ...(filters.to && isDate(filters.to) ? { to: filters.to } : {}),
    ...(known && filters.order !== 'newest' ? { order: filters.order } : {})
  };
}

/** Lee el estado desde la URL; lo que no se entiende se ignora. */
export function readListState(params: ParamMap): OrderListState {
  const page = Number(params.get('page'));
  const size = Number(params.get('size'));

  return {
    filters: cleanFilters({
      search: params.get('search') ?? '',
      from: params.get('from') ?? '',
      to: params.get('to') ?? '',
      order: params.get('order') ?? ''
    }),
    page: Number.isInteger(page) && page > 1 ? page - 1 : 0,
    size: (PAGE_SIZE_OPTIONS as readonly number[]).includes(size) ? size : DEFAULT_PAGE_SIZE
  };
}

export function listQueryParams(state: OrderListState, userId: string, userName: string): Params {
  return {
    ...(userId ? { userId, userName } : {}),
    ...state.filters,
    ...(state.page > 0 ? { page: String(state.page + 1) } : {}),
    ...(state.size !== DEFAULT_PAGE_SIZE ? { size: String(state.size) } : {})
  };
}
