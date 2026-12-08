import { CostBasis, CostGroup, CostSource } from '../../../models/finance-stats';
import { formatNumber } from '../../../shared/stats/dashboard-format';

export const BASIS_LABELS: Record<CostBasis, string> = {
  INFORMED: 'Informado',
  ESTIMATED: 'Estimado',
  UNVERIFIABLE: 'No verificable',
  MISSING: 'Sin costo'
};

export const BASES: CostBasis[] = ['INFORMED', 'ESTIMATED', 'UNVERIFIABLE', 'MISSING'];

export const SOURCE_LABELS: Record<CostSource, string> = {
  ESTIMATED_INITIAL_COST: 'Estimado (65 % del precio de lista)',
  DECLARED: 'Informado al crear la variante',
  PURCHASE: 'Informado por compras',
  MIXED: 'Combinado (compras y costo previo)'
};

export const percent = (value: number | null) => value === null ? '—' : `${formatNumber(value)} %`;

/** Color de una ganancia según su signo; lo que se muestra como cero queda neutro, igual que la falta de dato. */
export function profitTone(value: number | null): 'gain' | 'loss' | '' {
  const cents = Math.round((value ?? 0) * 100);

  return cents > 0 ? 'gain' : cents < 0 ? 'loss' : '';
}

/** Variación relativa respecto del período anterior; sin valor anterior (o en cero) no hay comparación. */
export function relativeChange(current: number | null, previous: number | null): number | null {
  return current === null || previous === null || previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100;
}

/** Diferencia de márgenes en puntos porcentuales, con el mismo criterio. */
export function pointsChange(current: number | null, previous: number | null): number | null {
  return current === null || previous === null || previous === 0 ? null : current - previous;
}

/** Los orígenes que tienen ventas en alguno de los grupos. */
export function presentBases(items: CostGroup[][]): CostBasis[] {
  return BASES.filter(basis => items.some(groups => groups.some(group => group.basis === basis && group.lines > 0)));
}

/** Con todo el costo informado no hace falta distinguir orígenes. */
export const onlyInformed = (bases: CostBasis[]) => bases.every(basis => basis === 'INFORMED');

/** Ventas netas de cada origen con datos, listas para el gráfico apilado. */
export function basisSeries(items: CostGroup[][]) {
  const bases = presentBases(items);

  return bases.map(basis => ({
    name: onlyInformed(bases) ? 'Ventas netas' : BASIS_LABELS[basis],
    tone: basis.toLowerCase() as 'informed' | 'estimated' | 'unverifiable' | 'missing',
    values: items.map(groups => groups.find(group => group.basis === basis)?.netSales ?? 0)
  }));
}

/** `1 unidad`, `2 unidades`. */
export const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;
