import { TestBed } from '@angular/core/testing';

import { PeriodFilter } from './period-filter';

/**
 * jsdom no resuelve la cascada con `:host-context`, así que se revisa la hoja que Angular inyecta: las variables de la
 * tienda se redefinen solo con `html.dark` y solo dentro del rango. Los colores reales se verifican en el navegador.
 */
describe('Period filter date picker theme', () => {
  const rules = async () => {
    const fixture = TestBed.createComponent(PeriodFilter);
    fixture.componentInstance.selected.set('CUSTOM');
    fixture.detectChanges();
    await fixture.whenStable();

    const css = Array.from(document.querySelectorAll('style')).map(style => style.textContent).join('\n');

    return {
      fixture,
      // Cada regla que redefine una variable de la tienda dentro de los paneles.
      overrides: [...css.matchAll(/([^{}]+)\{[^{}]*--wine-surface:\s*var\(--dash-surface\)[^{}]*\}/g)]
    };
  };

  it('keeps both date pickers inside the themed range', async () => {
    const { fixture } = await rules();

    expect(fixture.nativeElement.querySelectorAll('.range app-date-picker').length).toBe(2);
  });

  it('overrides the shop variables only in dark mode and only in the range', async () => {
    const { overrides } = await rules();

    expect(overrides.length).toBeGreaterThan(0);
    for (const [, selector] of overrides) {
      expect(selector).toContain('html.dark');
      expect(selector).toContain('.range');
    }
  });

  it('does not change the shop variables of the document', async () => {
    await rules();

    expect(document.documentElement.style.getPropertyValue('--wine-surface')).toBe('');
  });
});
