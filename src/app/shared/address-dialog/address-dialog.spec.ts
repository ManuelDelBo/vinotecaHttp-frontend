import { confirmLocationIn } from '../../testing/location-fixtures';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { Address } from '../../models/address';
import { AddressService } from '../../services/address.service';
import { AddressDialog } from './address-dialog';

@Component({
  imports: [AddressDialog],
  template: `
    <button id="opener" type="button" (click)="open = true">Agregar</button>
    @if (open) {
      <app-address-dialog (saved)="saved.push($event); open = false" (closed)="closedCount = closedCount + 1; open = false" />
    }`
})
class Host {
  open = false;
  saved: Address[] = [];
  closedCount = 0;
}

describe('AddressDialog', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<Host>>;
  let host: Host;
  let element: HTMLElement;

  beforeEach(async () => {
    // El documento se comparte entre archivos de prueba: se parte sin el desplazamiento bloqueado por otro.
    document.documentElement.style.overflow = '';
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [{
        provide: AddressService,
        useValue: { createAddress: (request: any) => of({ ...request, externalId: 'new', userExternalId: 'u' }) }
      }]
    }).compileComponents();

    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  const dialog = () => element.querySelector('dialog') as HTMLDialogElement | null;
  const opener = () => element.querySelector('#opener') as HTMLButtonElement;
  const open = () => {
    opener().focus();
    opener().click();
    fixture.detectChanges();
  };

  it('is a labelled dialog with the title, the hint and the shared form', () => {
    open();

    expect(dialog()).not.toBeNull();
    expect(dialog()!.hasAttribute('open')).toBe(true);
    expect(dialog()!.getAttribute('aria-labelledby')).toBe('address-dialog-title');
    expect(dialog()!.querySelector('#address-dialog-title')?.textContent).toContain('Agregar nuevo domicilio');
    expect(dialog()!.querySelector('#address-dialog-hint')?.textContent).toContain('queda seleccionado');
    expect(dialog()!.querySelectorAll('.form-grid input').length).toBe(8);
    expect(dialog()!.querySelector('app-location-picker')).not.toBeNull();
  });

  it('puts the focus on the first field and locks the page scroll while it is open', () => {
    open();

    expect(document.activeElement).toBe(dialog()!.querySelector('#location-search'));
    expect(document.documentElement.style.overflow).toBe('hidden');
  });

  it('gives the scroll and the focus back when it closes', () => {
    open();

    (dialog()!.querySelector('.dialog-close') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(dialog()).toBeNull();
    expect(document.documentElement.style.overflow).not.toBe('hidden');
    expect(document.activeElement).toBe(opener());
  });

  it('closes with the X button, the Cancelar button and Escape', () => {
    open();
    (dialog()!.querySelector('.dialog-close') as HTMLButtonElement).click();
    fixture.detectChanges();

    open();
    (dialog()!.querySelector('.btn-secondary') as HTMLButtonElement).click();
    fixture.detectChanges();

    open();
    const escape = new Event('cancel', { cancelable: true });
    dialog()!.dispatchEvent(escape);
    fixture.detectChanges();

    expect(escape.defaultPrevented).toBe(true);   // el cierre lo decide la aplicación
    expect(host.closedCount).toBe(3);
    expect(dialog()).toBeNull();
  });

  it('emits the created address when it is saved', () => {
    open();
    for (const [id, value] of [['street', 'Belgrano'], ['streetNumber', '1'], ['city', 'Rosario'], ['zipCode', '2000']]) {
      const field = dialog()!.querySelector(`#${id}`) as HTMLInputElement;
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }

    confirmLocationIn(fixture.debugElement);
    dialog()!.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(host.saved).toEqual([expect.objectContaining({ externalId: 'new', street: 'Belgrano' })]);
  });

  it('a click on the background closes it only while the form is untouched', () => {
    open();
    dialog()!.click();
    fixture.detectChanges();
    expect(dialog()).toBeNull();

    open();
    const field = dialog()!.querySelector('#street') as HTMLInputElement;
    field.value = 'x';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    dialog()!.click();
    fixture.detectChanges();
    expect(dialog()).not.toBeNull();
  });

  it('a click inside the card does not close it', () => {
    open();

    (dialog()!.querySelector('.dialog-card') as HTMLElement).click();
    fixture.detectChanges();

    expect(dialog()).not.toBeNull();
  });
});
