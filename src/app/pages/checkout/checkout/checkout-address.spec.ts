import { confirmLocationIn } from '../../../testing/location-fixtures';
import { By } from '@angular/platform-browser';
import { AddressForm } from '../../../shared/address-form/address-form';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Address } from '../../../models/address';
import { Cart as CartModel } from '../../../models/cart';
import { AddressService } from '../../../services/address.service';
import { CartService } from '../../../services/cart.service';
import { OrderService } from '../../../services/order.service';
import { UserService } from '../../../services/user.service';
import { Checkout } from './checkout';

/** Agregar un domicilio desde el checkout con un popup, sin salir de la pantalla. */
const cart: CartModel = {
  id: 'cart-1', userId: 'user-1', lastUpdated: '2026-01-10T12:00:00Z', totalAmount: 3000, purchasable: true,
  cartItems: [{
    id: 'item-1', productVariantId: 'variant-1', productName: 'Malbec Reserva', variantAttribute: '750 ml',
    quantity: 2, unitPrice: 1500, available: true, availability: 'AVAILABLE', availableStock: 10
  }]
};

const home: Address = {
  externalId: 'addr-1', userExternalId: 'user-1', street: 'Av. Siempre Viva', streetNumber: '742',
  city: 'Buenos Aires', zipCode: '1000', floor: null, apartmentNumber: null,
  countryCode: 'AR', latitude: -38, longitude: -57.55, locationConfirmedAt: '2026-12-01T10:00:00'
};
const work: Address = {
  externalId: 'addr-2', userExternalId: 'user-1', street: 'Belgrano', streetNumber: '100',
  city: 'Rosario', zipCode: '2000', floor: '2', apartmentNumber: 'A',
  countryCode: 'AR', latitude: -38, longitude: -57.55, locationConfirmedAt: '2026-12-01T10:00:00'
};

describe('Checkout: new address popup', () => {
  let fixture: ComponentFixture<Checkout>;
  let component: Checkout;
  let element: HTMLElement;
  let router: Router;
  let orderService: { checkout: ReturnType<typeof vi.fn> };
  let addressService: { getAddressesByUser: ReturnType<typeof vi.fn>; createAddress: ReturnType<typeof vi.fn> };

  const configure = async (addresses: Address[]) => {
    orderService = { checkout: vi.fn().mockReturnValue(of({ order: { id: 'order-1' }, replayed: false })) };
    addressService = {
      getAddressesByUser: vi.fn().mockReturnValue(of(addresses)),
      createAddress: vi.fn().mockImplementation((request: any) =>
        of({ ...request, externalId: 'addr-new', userExternalId: 'user-1', locationConfirmedAt: '2026-12-07T10:00:00' }))
    };

    await TestBed.configureTestingModule({
      imports: [Checkout],
      providers: [
        provideRouter([]),
        { provide: CartService, useValue: { getCartOrNull: () => of(cart), clearLocalState: vi.fn() } },
        { provide: OrderService, useValue: orderService },
        { provide: UserService, useValue: { getMe: () => of({ id: 'user-1' }) } },
        { provide: AddressService, useValue: addressService }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(Checkout);
    component = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const addButton = () => element.querySelector('[data-testid="add-address"]') as HTMLButtonElement | null;
  const dialog = () => element.querySelector('app-address-dialog dialog') as HTMLDialogElement | null;
  const input = (id: string) => dialog()!.querySelector(`#${id}`) as HTMLInputElement;
  const type = (id: string, value: string) => {
    const field = input(id);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const fillRequired = () => {
    type('street', 'San Lorenzo');
    type('streetNumber', '55');
    type('city', 'Córdoba');
    type('zipCode', 'X5000');
  };
  const submit = async () => {
    confirmLocationIn(fixture.debugElement);
    fixture.detectChanges();
    dialog()!.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
  };
  const selectedAddressId = () => component.form.value.addressId;
  const radios = () => Array.from(element.querySelectorAll<HTMLInputElement>('.address-option input[type=radio]'));
  const addressOptionTexts = () =>
    Array.from(element.querySelectorAll('.address-option')).map(option => option.textContent?.replace(/\s+/g, ' ').trim());

  describe('with saved addresses', () => {
    beforeEach(() => configure([home, work]));

    it('lists every address, selects the first one and always offers «Agregar nuevo domicilio»', () => {
      expect(addressOptionTexts().length).toBe(2);
      expect(selectedAddressId()).toBe('addr-1');
      expect(addButton()?.textContent?.trim()).toBe('+ Agregar nuevo domicilio');
      expect(addButton()?.type).toBe('button');
      expect(dialog()).toBeNull();
    });

    it('lets the person select any existing address', async () => {
      component.form.patchValue({ addressId: 'addr-2' });
      await settle();

      expect(selectedAddressId()).toBe('addr-2');
      expect(element.querySelector('.address-option.selected')?.textContent).toContain('Belgrano 100');
    });

    it('opens the popup on top of the checkout without redirecting', async () => {
      addButton()!.click();
      await settle();

      expect(dialog()).not.toBeNull();
      expect(dialog()!.querySelector('h2')?.textContent).toContain('Agregar nuevo domicilio');
      expect(router.navigate).not.toHaveBeenCalled();
      expect(router.url).toBe('/');
      // El formulario del popup no queda dentro del <form> del checkout (no se anidan formularios).
      expect(dialog()!.closest('form.checkout-content')).toBeNull();
    });

    it('saves the new address, closes the popup, updates the list and selects the new one', async () => {
      component.form.patchValue({ addressId: 'addr-2' });   // tenia elegido otro domicilio
      addButton()!.click();
      await settle();
      fillRequired();

      await submit();

      expect(addressService.createAddress).toHaveBeenCalledWith({
        street: 'San Lorenzo', streetNumber: '55', city: 'Córdoba', zipCode: 'X5000', floor: null, apartmentNumber: null,
        countryCode: 'AR', latitude: -38, longitude: -57.55, locationConfirmed: true
      });
      expect(dialog()).toBeNull();
      expect(addressOptionTexts().length).toBe(3);
      expect(addressOptionTexts().at(-1)).toContain('San Lorenzo 55');
      expect(selectedAddressId()).toBe('addr-new');
      expect(element.querySelector('.address-option.selected')?.textContent).toContain('San Lorenzo 55');
      // El radio del domicilio nuevo (el ultimo de la lista) es el que queda marcado.
      expect(radios().map(radio => radio.checked)).toEqual([false, false, true]);
    });

    it('offers the map in the popup and saves the confirmed point, selecting the new address', async () => {
      addButton()!.click();
      await settle();
      fillRequired();
      expect(dialog()!.querySelector('app-location-picker')).not.toBeNull();

      const form = fixture.debugElement.query(By.directive(AddressForm)).componentInstance as AddressForm;
      form.choosePoint({ latitude: -31.42, longitude: -64.18 });
      await settle();
      (dialog()!.querySelector('.location-btn.confirm') as HTMLButtonElement).click();
      await submit();

      expect(addressService.createAddress).toHaveBeenCalledWith(
        expect.objectContaining({ latitude: -31.42, longitude: -64.18, locationConfirmed: true }));
      expect(selectedAddressId()).toBe('addr-new');
      expect(orderService.checkout).not.toHaveBeenCalled();
    });

    it('keeps everything already completed in the checkout (delivery type, cart, selection) when adding an address', async () => {
      addButton()!.click();
      await settle();
      fillRequired();
      await submit();

      expect(component.form.value.deliveryType).toBe('DELIVERY');
      expect(component.cart?.cartItems.length).toBe(1);
      expect(element.textContent).toContain('Malbec Reserva');
      expect(component.errorMessage).toBe('');
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('lets the person confirm the order with the new address right away', async () => {
      addButton()!.click();
      await settle();
      fillRequired();
      await submit();

      component.confirm();

      expect(orderService.checkout).toHaveBeenCalledWith(
        { deliveryType: 'DELIVERY', addressId: 'addr-new' },
        expect.any(String),
        expect.any(Number)
      );
    });

    it('cancelling returns to the checkout untouched: same selection, nothing saved', async () => {
      component.form.patchValue({ addressId: 'addr-2' });
      addButton()!.click();
      await settle();
      fillRequired();

      (dialog()!.querySelector('.btn-secondary') as HTMLButtonElement).click();
      await settle();

      expect(dialog()).toBeNull();
      // El foco vuelve al botón que abrió el popup.
      await new Promise(resolve => setTimeout(resolve));
      expect(document.activeElement).toBe(addButton());
      expect(addressService.createAddress).not.toHaveBeenCalled();
      expect(selectedAddressId()).toBe('addr-2');
      expect(addressOptionTexts().length).toBe(2);
      expect(component.form.value.deliveryType).toBe('DELIVERY');
    });

    it('closes with the X button and with Escape, without saving', async () => {
      addButton()!.click();
      await settle();
      (dialog()!.querySelector('.dialog-close') as HTMLButtonElement).click();
      await settle();
      expect(dialog()).toBeNull();

      addButton()!.click();
      await settle();
      dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }));   // Escape
      await settle();
      expect(dialog()).toBeNull();
      expect(addressService.createAddress).not.toHaveBeenCalled();
    });

    it('validates inside the popup: an empty form is not saved and the missing fields are explained', async () => {
      addButton()!.click();
      await settle();

      await submit();

      expect(addressService.createAddress).not.toHaveBeenCalled();
      expect(dialog()).not.toBeNull();
      expect(dialog()!.querySelector('.alert-error')?.textContent).toContain('Completá calle, altura, ciudad y código postal.');
      expect(dialog()!.querySelectorAll('.field-error').length).toBe(4);
    });

    it('shows the backend error inside the popup and keeps it open with the typed data', async () => {
      addressService.createAddress.mockReturnValue(throwError(() => ({ status: 400, error: 'La dirección no es válida' })));
      addButton()!.click();
      await settle();
      fillRequired();

      await submit();

      expect(dialog()).not.toBeNull();
      expect(dialog()!.querySelector('.alert-error')?.textContent).toContain('La dirección no es válida');
      expect(input('city').value).toBe('Córdoba');
      expect(addressOptionTexts().length).toBe(2);
    });

    it('a click on the background closes the popup only when nothing was typed', async () => {
      addButton()!.click();
      await settle();
      dialog()!.click();
      await settle();
      expect(dialog()).toBeNull();

      addButton()!.click();
      await settle();
      type('street', 'Algo');
      dialog()!.click();
      await settle();
      expect(dialog()).not.toBeNull();   // hay datos escritos: no se pierden por un clic de mas
    });

    it('does not change the pickup option: no addresses, no popup', async () => {
      component.form.patchValue({ deliveryType: 'PICKUP' });
      await settle();

      expect(element.querySelector('.address-options')).toBeNull();
      expect(addButton()).toBeNull();

      component.confirm();
      expect(orderService.checkout).toHaveBeenCalledWith({ deliveryType: 'PICKUP', addressId: null }, expect.any(String), expect.any(Number));
    });
  });

  describe('without saved addresses', () => {
    beforeEach(() => configure([]));

    it('offers to add one right away, in the same screen (no link to the profile)', () => {
      expect(element.querySelector('.empty-address')?.textContent).toContain('No tenés direcciones guardadas');
      expect(addButton()?.textContent?.trim()).toBe('Agregar dirección');
      expect(element.querySelector('.empty-address a[href]')).toBeNull();
      expect(element.querySelector('a[href="/profile"]')).toBeNull();
    });

    it('adds the first address from the popup and leaves it selected', async () => {
      addButton()!.click();
      await settle();
      fillRequired();

      await submit();

      expect(dialog()).toBeNull();
      expect(element.querySelector('.empty-address')).toBeNull();
      expect(addressOptionTexts().length).toBe(1);
      expect(selectedAddressId()).toBe('addr-new');
      // Con una lista ya cargada tambien se ofrece agregar otro.
      expect(addButton()?.textContent?.trim()).toBe('+ Agregar nuevo domicilio');
    });

    it('requires an address to confirm a home delivery until one is added', async () => {
      component.confirm();

      expect(component.showAddressError).toBe(true);
      expect(orderService.checkout).not.toHaveBeenCalled();
    });
  });

  describe('with an address saved before the location was required', () => {
    const old: Address = {
      externalId: 'addr-old', userExternalId: 'user-1', street: 'Calle Vieja', streetNumber: '1',
      city: 'Rosario', zipCode: '2000', floor: null, apartmentNumber: null
    };

    it('cannot be chosen and points to the profile; the first valid one is selected', async () => {
      await configure([old, home]);

      expect(radios().length).toBe(1);
      expect(selectedAddressId()).toBe('addr-1');
      const unavailable = element.querySelector('.address-option.unavailable')!;
      expect(unavailable.textContent).toContain('Falta confirmar su ubicación');
      expect(unavailable.querySelector('a')!.getAttribute('href')).toBe('/profile');
    });

    it('when it is the only one, or is from another country, nothing is selected', async () => {
      await configure([old, { ...home, countryCode: 'BO' }]);

      expect(radios().length).toBe(0);
      expect(selectedAddressId()).toBeFalsy();
    });
  });
});
