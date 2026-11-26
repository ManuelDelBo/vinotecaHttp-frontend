import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { DatePicker } from './date-picker';
import { birthDateValidator } from '../validation/user-rules';

@Component({
  imports: [DatePicker, ReactiveFormsModule],
  template: `
    <label for="bd">Fecha</label>
    <app-date-picker inputId="bd" label="fecha de nacimiento" [formControl]="control" [max]="max" />
    <button id="outside" type="button">afuera</button>
  `
})
class Host {
  control = new FormControl('', { nonNullable: true, validators: [birthDateValidator] });
  max: string | undefined = '2026-06-15';
}

describe('DatePicker', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  const trigger = () => element.querySelector('.dp-trigger') as HTMLButtonElement;
  const panel = () => element.querySelector('.dp-panel') as HTMLElement | null;
  const title = () => element.querySelector('.dp-title')!.textContent!.replace(/\s+/g, ' ').trim();
  const day = (iso: string) => element.querySelector(`[data-iso="${iso}"]`) as HTMLButtonElement;
  const byText = (selector: string, text: string) =>
    Array.from(element.querySelectorAll<HTMLButtonElement>(selector)).find(b => b.textContent!.trim() === text)!;
  const click = (target: HTMLElement) => {
    target.click();
    fixture.detectChanges();
  };
  const tick = () => new Promise<void>(resolve => setTimeout(resolve));
  const open = () => {
    click(trigger());
    // jsdom no implementa el Popover API y trata todo `[popover]` como oculto (no deja enfocar adentro).
    // En el navegador la capa se muestra con showPopover(); acá se la deja como un elemento común.
    element.querySelector('.dp-layer')?.removeAttribute('popover');
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('shows a placeholder when there is no date and DD/MM/AAAA when there is one', () => {
    expect(trigger().textContent).toContain('DD/MM/AAAA');

    host.control.setValue('1990-05-20');
    fixture.detectChanges();

    expect(trigger().textContent).toContain('20/05/1990');
    expect(trigger().getAttribute('aria-label')).toBe('fecha de nacimiento: 20/05/1990');
  });

  it('is connected to its label and does not submit a surrounding form', () => {
    expect(trigger().id).toBe('bd');
    expect(trigger().type).toBe('button');
    expect(trigger().getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('opens on the month of the selected date, with that day marked', () => {
    host.control.setValue('1990-05-20');
    fixture.detectChanges();
    open();

    expect(panel()).not.toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(title()).toBe('mayo 1990');
    expect(day('1990-05-20').classList).toContain('dp-selected');
    expect(day('1990-05-20').getAttribute('aria-label')).toBe('20 de mayo de 1990');
    expect(panel()!.textContent).toContain('Fecha elegida: 20/05/1990');
  });

  it('opens on the month of the maximum date when nothing is chosen yet', () => {
    open();

    expect(title()).toBe('junio 2026');
    expect(panel()!.textContent).toContain('Todavía no elegiste una fecha');
  });

  it('starts the week on Monday', () => {
    open();

    const labels = Array.from(element.querySelectorAll('.dp-weekdays span')).map(s => s.textContent!.trim());
    expect(labels).toEqual(['L', 'M', 'M', 'J', 'V', 'S', 'D']);
    // 1 de junio de 2026 es lunes: no hay lugares vacíos antes del día 1.
    expect(element.querySelector('.dp-grid')!.firstElementChild!.getAttribute('data-iso')).toBe('2026-06-01');
  });

  it('chooses a day: updates the form, shows it and closes', () => {
    open();
    click(day('2026-06-10'));

    expect(host.control.value).toBe('2026-06-10');
    expect(panel()).toBeNull();
    expect(trigger().textContent).toContain('10/06/2026');
  });

  it('does not let you pick days after the maximum date', () => {
    open();

    expect(day('2026-06-15').disabled).toBe(false);
    expect(day('2026-06-16').disabled).toBe(true);

    click(day('2026-06-16'));
    expect(host.control.value).toBe('');
    expect(panel()).not.toBeNull();
  });

  it('moves month by month and disables the arrow when there is nothing further', () => {
    open();

    click(element.querySelector<HTMLButtonElement>('[aria-label="Mes anterior"]')!);
    expect(title()).toBe('mayo 2026');
    click(element.querySelector<HTMLButtonElement>('[aria-label="Mes anterior"]')!);
    expect(title()).toBe('abril 2026');

    click(element.querySelector<HTMLButtonElement>('[aria-label="Mes siguiente"]')!);
    click(element.querySelector<HTMLButtonElement>('[aria-label="Mes siguiente"]')!);
    expect(title()).toBe('junio 2026');
    expect(element.querySelector<HTMLButtonElement>('[aria-label="Mes siguiente"]')!.disabled).toBe(true);
  });

  it('crosses the year when moving between December and January', () => {
    host.control.setValue('2020-01-15');
    fixture.detectChanges();
    open();

    click(element.querySelector<HTMLButtonElement>('[aria-label="Mes anterior"]')!);
    expect(title()).toBe('diciembre 2019');
  });

  it('reaches a date many years back by choosing the year, then the month, then the day', () => {
    open();

    click(element.querySelector<HTMLButtonElement>('[aria-label="Elegir año"]')!);
    expect(title()).toBe('2015 – 2026');

    // Páginas de 12 años hacia atrás hasta 1985.
    for (let i = 0; i < 3; i++) {
      click(element.querySelector<HTMLButtonElement>('[aria-label="Años anteriores"]')!);
    }
    expect(title()).toBe('1979 – 1990');

    click(byText('.dp-choice', '1985'));
    expect(title()).toBe('1985');

    click(byText('.dp-choice', 'mar'));
    expect(title()).toBe('marzo 1985');

    click(day('1985-03-10'));
    expect(host.control.value).toBe('1985-03-10');
    expect(trigger().textContent).toContain('10/03/1985');
  });

  it('jumps straight to the month list from the month name', () => {
    open();

    click(element.querySelector<HTMLButtonElement>('[aria-label="Elegir mes"]')!);
    expect(element.querySelectorAll('.dp-choice').length).toBe(12);

    click(byText('.dp-choice', 'ene'));
    expect(title()).toBe('enero 2026');
  });

  it('browses years inside the month list with the arrows', () => {
    open();
    click(element.querySelector<HTMLButtonElement>('[aria-label="Elegir mes"]')!);

    click(element.querySelector<HTMLButtonElement>('[aria-label="Año anterior"]')!);
    expect(title()).toBe('2025');
    // Después del máximo (2026) no hay más años.
    click(element.querySelector<HTMLButtonElement>('[aria-label="Año siguiente"]')!);
    expect(element.querySelector<HTMLButtonElement>('[aria-label="Año siguiente"]')!.disabled).toBe(true);
  });

  it('disables the months after the maximum date in the last year', () => {
    open();
    click(element.querySelector<HTMLButtonElement>('[aria-label="Elegir mes"]')!);

    expect(byText('.dp-choice', 'jun').disabled).toBe(false);
    expect(byText('.dp-choice', 'jul').disabled).toBe(true);
  });

  it('does not offer years before 1900 or after the maximum', () => {
    host.control.setValue('1905-03-01');
    fixture.detectChanges();
    open();
    click(element.querySelector<HTMLButtonElement>('[aria-label="Elegir año"]')!);

    expect(byText('.dp-choice', '1899') === undefined || byText('.dp-choice', '1899').disabled).toBe(true);
    expect(byText('.dp-choice', '1900').disabled).toBe(false);
  });

  it('closes with Escape, returns the focus to the field and marks it as touched', async () => {
    open();
    expect(host.control.touched).toBe(false);

    panel()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await tick();

    expect(panel()).toBeNull();
    expect(host.control.touched).toBe(true);
    expect(document.activeElement).toBe(trigger());
  });

  it('closes when clicking outside, and stays open when clicking inside', () => {
    open();

    click(element.querySelector('.dp-header') as HTMLElement);
    expect(panel()).not.toBeNull();

    // El clic sobre la capa (fuera del calendario) lo cierra.
    click(element.querySelector('.dp-layer') as HTMLElement);
    expect(panel()).toBeNull();
    expect(host.control.touched).toBe(true);
  });

  it('closes with the Cerrar button without changing the value', () => {
    host.control.setValue('1990-05-20');
    fixture.detectChanges();
    open();

    click(element.querySelector<HTMLButtonElement>('.dp-close')!);

    expect(panel()).toBeNull();
    expect(host.control.value).toBe('1990-05-20');
  });

  it('moves between days with the arrow keys, even across months', async () => {
    host.control.setValue('2026-05-31');
    fixture.detectChanges();
    open();
    await tick();
    expect(document.activeElement).toBe(day('2026-05-31'));

    day('2026-05-31').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    await tick();

    expect(title()).toBe('junio 2026');
    expect(document.activeElement).toBe(day('2026-06-01'));

    day('2026-06-01').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    await tick();
    expect(document.activeElement).toBe(day('2026-06-08'));

    // No pasa del máximo.
    day('2026-06-08').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    await tick();
    expect(document.activeElement).toBe(day('2026-06-15'));
    day('2026-06-15').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    await tick();
    expect(document.activeElement).toBe(day('2026-06-15'));
  });

  it('does not open when the field is disabled', () => {
    host.control.disable();
    fixture.detectChanges();

    expect(trigger().disabled).toBe(true);
    trigger().click();
    fixture.detectChanges();
    expect(panel()).toBeNull();
  });

  it('only chooses the date: the age rule is still applied by the form validator', () => {
    // 2026-06-15 es el máximo del selector, pero para el validador esa persona es menor de edad.
    open();
    click(day('2026-06-15'));

    expect(host.control.value).toBe('2026-06-15');
    expect(host.control.hasError('birthDate_underage') || host.control.hasError('birthDate_future')).toBe(true);
  });

  it('keeps the value when it is replaced from the form', () => {
    host.control.setValue('1999-12-31');
    fixture.detectChanges();
    expect(trigger().textContent).toContain('31/12/1999');

    host.control.reset('');
    fixture.detectChanges();
    expect(trigger().textContent).toContain('DD/MM/AAAA');
  });
});
