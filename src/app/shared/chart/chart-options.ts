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
