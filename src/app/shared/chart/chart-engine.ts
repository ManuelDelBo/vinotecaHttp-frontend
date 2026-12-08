import { InjectionToken } from '@angular/core';
import { BarChart, LineChart, ScatterChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

// Solo las piezas de ECharts que se usan: el resto no entra en el paquete.
use([BarChart, LineChart, ScatterChart, GridComponent, LegendComponent, TooltipComponent, SVGRenderer]);

export interface ChartHandle {
  setOption(option: object): void;
  resize(): void;
  dispose(): void;
}

export type ChartEngine = (element: HTMLElement) => ChartHandle;

/** Se inyecta para poder probar las pantallas sin dibujar (jsdom no calcula tamaños). */
export const CHART_ENGINE = new InjectionToken<ChartEngine>('CHART_ENGINE', {
  providedIn: 'root',
  factory: () => element => {
    const size = () => ({ width: element.clientWidth || 320, height: element.clientHeight || 240 });
    const chart = init(element, undefined, { renderer: 'svg', ...size() });

    return {
      setOption: option => chart.setOption(option as Record<string, unknown>, true),
      resize: () => chart.resize(size()),
      dispose: () => chart.dispose()
    };
  }
});
