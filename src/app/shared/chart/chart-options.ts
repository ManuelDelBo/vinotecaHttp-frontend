import { formatMoney } from '../money/money';
import { ChartColors } from './chart';

const base = (colors: ChartColors) => ({
  animationDuration: 300,
  textStyle: { fontFamily: colors.font, color: colors.text },
  tooltip: {
    trigger: 'axis',
    confine: true,
    backgroundColor: colors.surface,
    borderColor: colors.line,
    textStyle: { color: colors.text }
  }
});

const valueAxis = (colors: ChartColors) => ({
  type: 'value',
  minInterval: 1,
  axisLabel: { color: colors.text },
  splitLine: { lineStyle: { color: colors.line } }
});

const categoryAxis = (colors: ChartColors, data: string[]) => ({
  type: 'category',
  data,
  axisLabel: { color: colors.text, hideOverlap: true },
  axisLine: { lineStyle: { color: colors.line } },
  axisTick: { show: false }
});

export function columns(name: string, labels: string[], values: number[]) {
  return (colors: ChartColors) => ({
    ...base(colors),
    grid: { left: 8, right: 8, top: 12, bottom: 4, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
    xAxis: categoryAxis(colors, labels),
    yAxis: valueAxis(colors),
    series: [{ name, type: 'bar', data: values, barMaxWidth: 28, itemStyle: { color: colors.main, borderRadius: [4, 4, 0, 0] } }]
  });
}

/** Barras horizontales, la primera arriba. Los nombres largos se recortan. */
export function ranking(name: string, labels: string[], values: number[]) {
  return (colors: ChartColors) => ({
    ...base(colors),
    grid: { left: 8, right: 36, top: 4, bottom: 4, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
    xAxis: { ...valueAxis(colors), axisLabel: { show: false }, splitLine: { show: false } },
    yAxis: {
      ...categoryAxis(colors, labels),
      inverse: true,
      axisLine: { show: false },
      axisLabel: { color: colors.text, fontFamily: colors.font, width: 130, overflow: 'truncate' }
    },
    series: [{
      name,
      type: 'bar',
      data: values,
      barMaxWidth: 18,
      itemStyle: { color: colors.main, borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', color: colors.text }
    }]
  });
}

/** Los valores `null` quedan como huecos: no se unen ni se estiman. */
export function line(name: string, labels: string[], values: (number | null)[]) {
  return (colors: ChartColors) => ({
    ...base(colors),
    grid: { left: 8, right: 12, top: 12, bottom: 4, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
    xAxis: categoryAxis(colors, labels),
    yAxis: { ...valueAxis(colors), scale: true },
    series: [{
      name,
      type: 'line',
      data: values,
      connectNulls: false,
      showSymbol: true,
      symbolSize: 8,
      lineStyle: { color: colors.main, width: 2 },
      itemStyle: { color: colors.main }
    }]
  });
}

export type SeriesTone = 'informed' | 'estimated' | 'unverifiable' | 'missing';

/** Importe abreviado para los ejes, con el signo antes del símbolo como en `formatMoney`. */
export const compactMoney = (value: number) =>
  `${value < 0 ? '-' : ''}$ ${Math.abs(value).toLocaleString('es-AR', { notation: 'compact', maximumFractionDigits: 1 })}`;

const legend = (colors: ChartColors) => ({
  top: 0,
  left: 0,
  itemWidth: 12,
  itemHeight: 12,
  textStyle: { color: colors.text, fontFamily: colors.font }
});

const moneyAxis = (colors: ChartColors) => ({
  ...valueAxis(colors),
  axisLabel: { color: colors.text, formatter: compactMoney, hideOverlap: true }
});

/** Importes apilados por origen del costo. `horizontal` para nombres largos. */
export function stacked(
  labels: string[],
  series: { name: string; tone: SeriesTone; values: number[] }[],
  horizontal = false
) {
  return (colors: ChartColors) => {
    const categories = {
      ...categoryAxis(colors, labels),
      ...(horizontal && {
        inverse: true,
        axisLabel: { color: colors.text, fontFamily: colors.font, width: 120, overflow: 'truncate' }
      })
    };

    return {
      ...base(colors),
      tooltip: { ...base(colors).tooltip, axisPointer: { type: 'shadow' }, valueFormatter: formatMoney },
      legend: legend(colors),
      grid: { left: 8, right: 16, top: 56, bottom: 4, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
      xAxis: horizontal ? moneyAxis(colors) : categories,
      yAxis: horizontal ? categories : moneyAxis(colors),
      series: series.map(item => ({
        name: item.name,
        type: 'bar',
        stack: 'total',
        data: item.values,
        barMaxWidth: horizontal ? 18 : 36,
        // El borde del color de la superficie separa los tramos contiguos.
        itemStyle: { color: colors[item.tone], borderColor: colors.surface, borderWidth: 1 }
      }))
    };
  };
}

/** Costo promedio después de cada movimiento (escalones) y precio unitario de las compras, en la misma escala. */
export function costTrend(labels: string[], average: number[], purchases: (number | null)[]) {
  return (colors: ChartColors) => ({
    ...base(colors),
    tooltip: { ...base(colors).tooltip, valueFormatter: (value: number | null) => value == null ? '—' : formatMoney(value) },
    legend: legend(colors),
    grid: { left: 8, right: 16, top: 56, bottom: 4, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
    xAxis: categoryAxis(colors, labels),
    yAxis: { ...moneyAxis(colors), minInterval: 0, scale: true },
    series: [
      {
        name: 'Costo promedio',
        type: 'line',
        data: average,
        symbolSize: 8,
        lineStyle: { color: colors.main, width: 2 },
        itemStyle: { color: colors.main }
      },
      {
        name: 'Compra registrada (costo unitario)',
        type: 'scatter',
        symbol: 'diamond',
        symbolSize: 13,
        data: purchases,
        itemStyle: { color: colors.text, borderColor: colors.surface, borderWidth: 2 }
      }
    ]
  });
}

