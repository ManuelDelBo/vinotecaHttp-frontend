import { Granularity, SalesPoint } from '../../models/stats';

/** `2026-12-08` → `08/12/2026`, sin pasar por `Date` (evita corrimientos de zona horaria). */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-');

  return `${day}/${month}/${year}`;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function bucketLabel(point: SalesPoint, granularity: Granularity): string {
  const [year, month, day] = point.from.split('-');

  return granularity === 'MONTH' ? `${MONTHS[Number(month) - 1]} ${year.slice(2)}` : `${day}/${month}`;
}

/** Todos los días entre dos fechas, ambas incluidas. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  const end = Date.parse(`${to}T00:00:00Z`);

  for (let time = Date.parse(`${from}T00:00:00Z`); time <= end; time += 86_400_000) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }

  return days;
}

export function formatNumber(value: number): string {
  return value.toLocaleString('es-AR', { maximumFractionDigits: 1 });
}

/** Variación relativa (o en puntos, con otra unidad) con su flecha. */
export function changeText(change: number, unit = '%'): string {
  const arrow = change > 0 ? '▲' : change < 0 ? '▼' : '=';

  return `${arrow} ${formatNumber(Math.abs(change))} ${unit}`;
}
