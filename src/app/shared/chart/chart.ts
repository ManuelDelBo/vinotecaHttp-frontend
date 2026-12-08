import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';

import { ThemeService } from '../../services/theme.service';
import { CHART_ENGINE, ChartHandle } from './chart-engine';

/** Colores tomados de las variables CSS del panel, para que acompañen el modo claro u oscuro. */
export interface ChartColors {
  main: string;
  text: string;
  line: string;
  surface: string;
  /** Un color fijo por origen del costo. */
  informed: string;
  estimated: string;
  unverifiable: string;
  missing: string;
  /** Fuente real de la pantalla: ECharts la necesita para medir las etiquetas. */
  font: string;
}

/**
 * Gráfico de ECharts. `build` arma la opción con los colores actuales; `label` lo describe para lectores de pantalla
 * (los valores también se ofrecen como tabla en cada pantalla).
 */
@Component({
  selector: 'app-chart',
  template: '<div #box class="box" role="img" [attr.aria-label]="label()" [style.height.px]="height()"></div>',
  styles: ':host { display: block; min-width: 0; } .box { width: 100%; }'
})
export class Chart {
  readonly build = input.required<(colors: ChartColors) => object>();
  readonly label = input.required<string>();
  readonly height = input(240);

  private box = viewChild.required<ElementRef<HTMLElement>>('box');
  private engine = inject(CHART_ENGINE);
  private theme = inject(ThemeService);
  private chart = signal<ChartHandle | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const element = this.box().nativeElement;
      const chart = this.engine(element);
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => chart.resize()) : null;

      observer?.observe(element);
      destroyRef.onDestroy(() => {
        observer?.disconnect();
        chart.dispose();
      });
      this.chart.set(chart);
    });

    effect(() => {
      this.theme.theme();

      const chart = this.chart();
      const build = this.build();

      chart?.setOption(build(this.colors()));
    });
  }

  private colors(): ChartColors {
    const style = getComputedStyle(this.box().nativeElement);
    const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;

    return {
      main: read('--dash-green', '#4d7c5f'),
      text: read('--dash-muted', '#5f6661'),
      line: read('--dash-line', '#e3e7e3'),
      surface: read('--dash-surface', '#ffffff'),
      informed: read('--dash-informed', '#2f7d53'),
      estimated: read('--dash-estimated', '#c07a12'),
      unverifiable: read('--dash-unverifiable', '#3d6fb4'),
      missing: read('--dash-missing', '#a3aaa5'),
      font: style.fontFamily || 'sans-serif'
    };
  }
}
