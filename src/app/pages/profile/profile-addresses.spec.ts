import { confirmLocationIn } from '../../testing/location-fixtures';
﻿import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AddressForm } from '../../shared/address-form/address-form';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Address } from '../../models/address';
import { User } from '../../models/user';
import { AddressService } from '../../services/address.service';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import { Profile } from './profile';

/**
 * «Mis direcciones» de Mi perfil, probado desde la pantalla (clics, campos, mensajes): describe el
 * comportamiento que NO debe cambiar aunque el formulario sea un componente compartido.
 */
const customer: User = {
  id: 'user-1', email: 'ana@test.com', name: 'Ana', lastName: 'Pérez',
  roles: ['ROLE_CUSTOMER'], active: true, birthDate: '1990-05-20'
};

const saved: Address = {
  externalId: 'addr-1', street: 'Av. San Martín', streetNumber: '1234', floor: '3', apartmentNumber: 'B',
  city: 'Rosario', zipCode: '2000', userExternalId: 'user-1'
};

describe('Profile addresses', () => {
  let fixture: ComponentFixture<Profile>;
  let element: HTMLElement;
  let addressService: {
    getAddressesByUser: ReturnType<typeof vi.fn>;
    createAddress: ReturnType<typeof vi.fn>;
    updateAddress: ReturnType<typeof vi.fn>;
    deleteAddress: ReturnType<typeof vi.fn>;
  };

  const configure = async (addresses: Address[] = []) => {
    addressService = {
      getAddressesByUser: vi.fn().mockReturnValue(of(addresses)),
      createAddress: vi.fn().mockImplementation((request: any) => of({ ...saved, ...request, externalId: 'addr-new' })),
      updateAddress: vi.fn().mockImplementation((id: string, request: any) => of({ ...saved, ...request, externalId: id })),
      deleteAddress: vi.fn().mockReturnValue(of(void 0))
    };

    await TestBed.configureTestingModule({
      imports: [Profile],
      providers: [
        { provide: UserService, useValue: { getMe: () => of(customer), updateMyProfile: vi.fn(), resendEmailChangeVerification: vi.fn() } },
        { provide: AddressService, useValue: addressService },
        { provide: AuthService, useValue: { logout: vi.fn(), isPasswordRecoveryEnabled: () => of(false) } },
        { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) }, queryParamMap: of(convertToParamMap({})) } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Profile);
    element = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const input = (id: string) => element.querySelector(`#${id}`) as HTMLInputElement;
  const type = (id: string, value: string) => {
    const field = input(id);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const buttonByText = (text: string) =>
    Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent?.trim() === text);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const submit = async () => {
    confirmLocationIn(fixture.debugElement);
    fixture.detectChanges();
    (element.querySelector('form.address-form, .address-form form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle();
  };
  const fillRequired = () => {
    type('street', '  Belgrano ');
    type('streetNumber', '742');
    type('city', 'Córdoba');
    type('zipCode', 'X5000');
  };

  describe('create', () => {
    beforeEach(() => configure([]));

    it('shows the empty state and opens an empty «Nueva dirección» form', async () => {
      expect(element.querySelector('.empty-state')?.textContent).toContain('Todavía no tenés direcciones');

      buttonByText('Agregar dirección')!.click();
      await settle();

      expect(element.querySelector('.address-form h3')?.textContent).toContain('Nueva dirección');
      for (const id of ['street', 'streetNumber', 'city', 'zipCode', 'floor', 'apartmentNumber']) {
        expect(input(id).value).toBe('');
      }
    });

    it('does not save an empty form: explains what is missing', async () => {
      buttonByText('Agregar dirección')!.click();
      await settle();

      await submit();

      expect(addressService.createAddress).not.toHaveBeenCalled();
      expect(element.querySelector('.alert-error')?.textContent).toContain('Completá calle, altura, ciudad y código postal.');
      const errors = Array.from(element.querySelectorAll('.address-form .field-error')).map(e => e.textContent?.trim());
      expect(errors).toEqual([
        'La calle es obligatoria.', 'La altura es obligatoria.', 'La ciudad es obligatoria.', 'El código postal es obligatorio.'
      ]);
    });

    it('treats fields with only spaces as empty', async () => {
      buttonByText('Agregar dirección')!.click();
      await settle();
      fillRequired();
      type('street', '   ');

      await submit();

      expect(addressService.createAddress).not.toHaveBeenCalled();
      expect(element.querySelector('.address-form .field-error')?.textContent).toContain('La calle es obligatoria.');
    });

    it('creates the address with trimmed values and null for the empty optional fields', async () => {
      buttonByText('Agregar dirección')!.click();
      await settle();
      fillRequired();

      await submit();

      expect(addressService.createAddress).toHaveBeenCalledWith({
        street: 'Belgrano', streetNumber: '742', city: 'Córdoba', zipCode: 'X5000', floor: null, apartmentNumber: null,
        countryCode: 'AR', latitude: -38, longitude: -57.55, locationConfirmed: true
      });
      expect(element.querySelector('.alert-success')?.textContent).toContain('Dirección agregada correctamente.');
      expect(element.querySelector('.address-form')).toBeNull();
      // Vuelve a leer la lista.
      expect(addressService.getAddressesByUser).toHaveBeenCalledTimes(2);
    });

    it('offers the map in the shared form and saves the confirmed point', async () => {
      buttonByText('Agregar dirección')!.click();
      await settle();
      fillRequired();
      expect(element.querySelector('.address-form app-location-picker')).not.toBeNull();

      const form = fixture.debugElement.query(By.directive(AddressForm)).componentInstance as AddressForm;
      form.choosePoint({ latitude: -38.0055, longitude: -57.5426 });
      await settle();
      (element.querySelector('.location-btn.confirm') as HTMLButtonElement).click();
      await submit();

      expect(addressService.createAddress).toHaveBeenCalledWith(
        expect.objectContaining({ latitude: -38.0055, longitude: -57.5426, locationConfirmed: true }));
    });

    it('sends the optional floor and apartment when filled in', async () => {
      buttonByText('Agregar dirección')!.click();
      await settle();
      fillRequired();
      type('floor', ' 4 ');
      type('apartmentNumber', 'C');

      await submit();

      expect(addressService.createAddress).toHaveBeenCalledWith(expect.objectContaining({ floor: '4', apartmentNumber: 'C' }));
    });

    it('cancelling closes the form without saving', async () => {
      buttonByText('Agregar dirección')!.click();
      await settle();
      fillRequired();

      buttonByText('Cancelar')!.click();
      await settle();

      expect(element.querySelector('.address-form')).toBeNull();
      expect(addressService.createAddress).not.toHaveBeenCalled();
    });

    it('shows the backend message and keeps the form (and what was typed) when saving fails', async () => {
      addressService.createAddress.mockReturnValue(throwError(() => ({ status: 400, error: 'No se pudo guardar por un motivo' })));
      buttonByText('Agregar dirección')!.click();
      await settle();
      fillRequired();

      await submit();

      expect(element.querySelector('.alert-error')?.textContent).toContain('No se pudo guardar por un motivo');
      expect(element.querySelector('.address-form')).not.toBeNull();
      expect(input('city').value).toBe('Córdoba');
    });
  });

  describe('edit', () => {
    beforeEach(() => configure([saved]));

    it('lists the address and opens the form with its data', async () => {
      expect(element.querySelector('.address-card h3')?.textContent).toContain('Av. San Martín 1234');

      buttonByText('Editar')!.click();
      await settle();

      expect(element.querySelector('.address-form h3')?.textContent).toContain('Editar dirección');
      expect(input('street').value).toBe('Av. San Martín');
      expect(input('streetNumber').value).toBe('1234');
      expect(input('floor').value).toBe('3');
      expect(input('apartmentNumber').value).toBe('B');
      expect(input('city').value).toBe('Rosario');
      expect(input('zipCode').value).toBe('2000');
      expect(buttonByText('Guardar cambios')).toBeDefined();
    });

    it('updates the address through its id', async () => {
      buttonByText('Editar')!.click();
      await settle();
      type('city', 'Santa Fe');

      await submit();

      expect(addressService.updateAddress).toHaveBeenCalledWith('addr-1', {
        street: 'Av. San Martín', streetNumber: '1234', city: 'Santa Fe', zipCode: '2000', floor: '3', apartmentNumber: 'B',
        countryCode: 'AR', latitude: -38, longitude: -57.55, locationConfirmed: true
      });
      expect(addressService.createAddress).not.toHaveBeenCalled();
      expect(element.querySelector('.alert-success')?.textContent).toContain('Dirección actualizada correctamente.');
      expect(element.querySelector('.address-form')).toBeNull();
    });

    it('validates while editing: an emptied required field blocks the update', async () => {
      buttonByText('Editar')!.click();
      await settle();
      type('zipCode', '');

      await submit();

      expect(addressService.updateAddress).not.toHaveBeenCalled();
      expect(element.querySelector('.address-form .field-error')?.textContent).toContain('El código postal es obligatorio.');
    });

    it('clears the optional floor and apartment when they are emptied (null)', async () => {
      buttonByText('Editar')!.click();
      await settle();
      type('floor', '');
      type('apartmentNumber', '  ');

      await submit();

      expect(addressService.updateAddress).toHaveBeenCalledWith('addr-1', expect.objectContaining({ floor: null, apartmentNumber: null }));
    });
  });

  describe('delete', () => {
    beforeEach(() => configure([saved]));

    it('asks for confirmation and deletes through the service', async () => {
      buttonByText('Eliminar')!.click();
      await settle();
      expect(element.querySelector('app-confirm-dialog')).not.toBeNull();

      (element.querySelector('app-confirm-dialog .btn-confirm') as HTMLButtonElement).click();
      await settle();

      expect(addressService.deleteAddress).toHaveBeenCalledWith('addr-1');
    });
  });

  it('marks the saved addresses that still need a confirmed location', async () => {
    await configure([saved, { ...saved, externalId: 'addr-2', countryCode: 'AR', latitude: -38, longitude: -57.55,
      locationConfirmedAt: '2026-12-01T10:00:00' }]);

    const cards = Array.from(element.querySelectorAll('.address-card'));

    expect(cards.map(card => !!card.querySelector('.address-pending'))).toEqual([true, false]);
  });
});
