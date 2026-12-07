import { confirmLocationIn } from '../../testing/location-fixtures';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';

import { Address } from '../../models/address';
import { AddressService } from '../../services/address.service';
import { AddressForm } from './address-form';

const existing: Address = {
  externalId: 'addr-1', userExternalId: 'user-1', street: 'Av. San Martín', streetNumber: '1234',
  floor: '3', apartmentNumber: 'B', city: 'Rosario', zipCode: '2000'
};
const other: Address = { ...existing, externalId: 'addr-2', street: 'Belgrano', streetNumber: '9', floor: null, apartmentNumber: null };

@Component({
  imports: [AddressForm],
  template: `
    <app-address-form [address]="address()" [inlineError]="inline()"
      (saved)="events.push(['saved', $event])" (cancelled)="events.push(['cancelled', null])"
      (failed)="events.push(['failed', $event])" (busyChange)="events.push(['busy', $event])" />`
})
class Host {
  address = signal<Address | null>(null);
  inline = signal(true);
  events: [string, unknown][] = [];
}

describe('AddressForm', () => {
  let host: Host;
  let fixture: ReturnType<typeof TestBed.createComponent<Host>>;
  let element: HTMLElement;
  let service: { createAddress: ReturnType<typeof vi.fn>; updateAddress: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      createAddress: vi.fn().mockImplementation((request: any) => of({ ...request, externalId: 'new', userExternalId: 'user-1' })),
      updateAddress: vi.fn().mockImplementation((id: string, request: any) => of({ ...request, externalId: id, userExternalId: 'user-1' }))
    };

    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [{ provide: AddressService, useValue: service }]
    }).compileComponents();

    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  const input = (id: string) => element.querySelector(`#${id}`) as HTMLInputElement;
  const type = (id: string, value: string) => {
    input(id).value = value;
    input(id).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const submit = () => {
    confirmLocationIn(fixture.debugElement);
    fixture.detectChanges();
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };
  const fill = () => {
    type('street', 'Belgrano');
    type('streetNumber', '742');
    type('city', 'Córdoba');
    type('zipCode', 'X5000');
  };
  const eventsOf = (name: string) => host.events.filter(([n]) => n === name).map(([, value]) => value);

  describe('create', () => {
    it('starts empty and its button says «Agregar dirección»', () => {
      for (const id of ['street', 'streetNumber', 'city', 'zipCode', 'floor', 'apartmentNumber']) {
        expect(input(id).value).toBe('');
      }
      expect(element.querySelector('.btn-primary')?.textContent?.trim()).toBe('Agregar dirección');
    });

    it('creates with trimmed values and null optional fields, then emits «saved» with the created address', () => {
      fill();
      type('street', '  Belgrano  ');

      submit();

      expect(service.createAddress).toHaveBeenCalledWith({
        street: 'Belgrano', streetNumber: '742', city: 'Córdoba', zipCode: 'X5000', floor: null, apartmentNumber: null,
        countryCode: 'AR', latitude: -38, longitude: -57.55, locationConfirmed: true
      });
      expect(service.updateAddress).not.toHaveBeenCalled();
      expect(eventsOf('saved')).toEqual([expect.objectContaining({ externalId: 'new', city: 'Córdoba' })]);
    });

    it.each(['street', 'streetNumber', 'city', 'zipCode'])('requires %s (also when it only has spaces)', id => {
      fill();
      type(id, '   ');

      submit();

      expect(service.createAddress).not.toHaveBeenCalled();
      expect(eventsOf('failed')).toEqual(['Completá calle, altura, ciudad y código postal.']);
      expect(element.querySelectorAll('.field-error').length).toBe(1);
    });

    it('explains every missing required field on an empty submit', () => {
      submit();

      expect(Array.from(element.querySelectorAll('.field-error')).map(e => e.textContent?.trim())).toEqual([
        'La calle es obligatoria.', 'La altura es obligatoria.', 'La ciudad es obligatoria.', 'El código postal es obligatorio.'
      ]);
      expect(element.querySelector('.alert-error')?.textContent).toContain('Completá calle, altura, ciudad y código postal.');
    });

    it('does not mark the fields as wrong before the person touches them', () => {
      expect(element.querySelectorAll('.field-error').length).toBe(0);
      expect(element.querySelector('.alert-error')).toBeNull();
    });
  });

  describe('edit', () => {
    beforeEach(() => {
      host.address.set(existing);
      fixture.detectChanges();
    });

    it('loads the address and its button says «Guardar cambios»', () => {
      expect(input('street').value).toBe('Av. San Martín');
      expect(input('floor').value).toBe('3');
      expect(input('apartmentNumber').value).toBe('B');
      expect(element.querySelector('.btn-primary')?.textContent?.trim()).toBe('Guardar cambios');
    });

    it('updates through the id of the address and does not create another one', () => {
      type('city', 'Santa Fe');

      submit();

      expect(service.updateAddress).toHaveBeenCalledWith('addr-1', {
        street: 'Av. San Martín', streetNumber: '1234', city: 'Santa Fe', zipCode: '2000', floor: '3', apartmentNumber: 'B',
        countryCode: 'AR', latitude: -38, longitude: -57.55, locationConfirmed: true
      });
      expect(service.createAddress).not.toHaveBeenCalled();
      expect(eventsOf('saved')).toHaveLength(1);
    });

    it('turns emptied optional fields into null', () => {
      type('floor', '');
      type('apartmentNumber', '   ');

      submit();

      expect(service.updateAddress).toHaveBeenCalledWith('addr-1', expect.objectContaining({ floor: null, apartmentNumber: null }));
    });

    it('rebuilds the form when the address to edit changes, and back to an empty one for a new address', () => {
      host.address.set(other);
      fixture.detectChanges();
      expect(input('street').value).toBe('Belgrano');
      expect(input('floor').value).toBe('');

      host.address.set(null);
      fixture.detectChanges();
      expect(input('street').value).toBe('');
      expect(element.querySelector('.btn-primary')?.textContent?.trim()).toBe('Agregar dirección');
    });
  });

  describe('errors and state', () => {
    it('shows the backend message inside the form and emits «failed»', () => {
      service.createAddress.mockReturnValue(throwError(() => ({ status: 409, error: 'Dirección duplicada' })));
      fill();

      submit();

      expect(element.querySelector('.alert-error')?.textContent).toContain('Dirección duplicada');
      expect(eventsOf('failed')).toEqual(['Dirección duplicada']);
      expect(eventsOf('saved')).toEqual([]);
      expect(input('city').value).toBe('Córdoba');
    });

    it('uses a generic message when the backend gives none', () => {
      service.createAddress.mockReturnValue(throwError(() => ({ status: 500 })));
      fill();

      submit();

      expect(element.querySelector('.alert-error')?.textContent).toContain('No se pudo guardar la dirección.');
    });

    it('can leave the error to whoever uses it (inlineError = false)', () => {
      host.inline.set(false);
      fixture.detectChanges();
      submit();

      expect(element.querySelector('.alert-error')).toBeNull();
      expect(eventsOf('failed')).toHaveLength(1);
    });

    it('disables both buttons while saving, reports it, and ignores a second submit', () => {
      const pending = new Subject<Address>();
      service.createAddress.mockReturnValue(pending as Observable<Address>);
      fill();

      submit();
      submit();

      expect(service.createAddress).toHaveBeenCalledTimes(1);
      expect(Array.from(element.querySelectorAll('button')).every(b => b.disabled)).toBe(true);
      expect(element.querySelector('.btn-primary')?.textContent?.trim()).toBe('Guardando...');
      expect(eventsOf('busy')).toEqual([true]);

      pending.next({ ...existing, externalId: 'new' });
      pending.complete();
      fixture.detectChanges();

      expect(eventsOf('busy')).toEqual([true, false]);
      expect(Array.from(element.querySelectorAll('button')).some(b => b.disabled)).toBe(false);
    });

    it('«Cancelar» emits «cancelled» without saving', () => {
      fill();

      (element.querySelector('.btn-secondary') as HTMLButtonElement).click();

      expect(eventsOf('cancelled')).toHaveLength(1);
      expect(service.createAddress).not.toHaveBeenCalled();
    });

    it('knows when there is typed data that was not saved (dirty)', () => {
      const form = fixture.debugElement.children[0].componentInstance as AddressForm;
      expect(form.dirty).toBe(false);

      type('street', 'x');
      expect(form.dirty).toBe(true);
    });
  });
});
