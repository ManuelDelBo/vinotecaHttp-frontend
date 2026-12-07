import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { API_URL } from '../../config/api';
import { Address } from '../../models/address';
import { AddressService } from '../../services/address.service';
import { dragMarker, geocodingResult, leafletProvider, mapOf, tapMap } from '../../testing/location-fixtures';
import { SEARCH_DEBOUNCE_MS } from '../location-picker/location-picker';
import { ADDRESS_LOCATION_REQUIRED_MESSAGE, AddressForm } from './address-form';

const located: Address = {
    externalId: 'addr-1', userExternalId: 'user-1', street: 'Avenida Colón', streetNumber: '1000', floor: null,
    apartmentNumber: null, city: 'Mar del Plata', zipCode: 'B7600', province: 'Buenos Aires', countryCode: 'AR',
    latitude: -38.011045, longitude: -57.535133, locationConfirmedAt: '2026-12-01T10:00:00'
};

@Component({
    imports: [AddressForm],
    template: `<app-address-form [address]="address()" />`
})
class Host {
    address = signal<Address | null>(null);
}

describe('AddressForm with location', () => {
    let fixture: ComponentFixture<Host>;
    let element: HTMLElement;
    let http: HttpTestingController;
    let service: { createAddress: ReturnType<typeof vi.fn>; updateAddress: ReturnType<typeof vi.fn> };

    const start = async (address: Address | null) => {
        service = {
            createAddress: vi.fn().mockImplementation((request: any) => of({ ...request, externalId: 'new' })),
            updateAddress: vi.fn().mockImplementation((id: string, request: any) => of({ ...request, externalId: id }))
        };

        await TestBed.configureTestingModule({
            imports: [Host],
            providers: [provideHttpClient(), provideHttpClientTesting(), leafletProvider,
                { provide: AddressService, useValue: service }]
        }).compileComponents();

        fixture = TestBed.createComponent(Host);
        fixture.componentInstance.address.set(address);
        element = fixture.nativeElement;
        http = TestBed.inject(HttpTestingController);
        fixture.detectChanges();
        await Promise.resolve();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    const input = (id: string) => element.querySelector(`#${id}`) as HTMLInputElement;
    const type = (id: string, value: string) => {
        input(id).value = value;
        input(id).dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();
    };
    const fill = () => {
        type('street', 'Belgrano');
        type('streetNumber', '742');
        type('city', 'Mar del Plata');
        type('zipCode', '7600');
    };
    const submit = () => {
        element.querySelector('form')!.dispatchEvent(new Event('submit'));
        fixture.detectChanges();
    };
    const click = (selector: string) => {
        (element.querySelector(selector) as HTMLButtonElement).click();
        fixture.detectChanges();
    };
    const status = () => element.querySelector('.confirmation')!.getAttribute('data-status');
    const map = () => mapOf(fixture.debugElement);
    const tap = (latitude = -38.0055, longitude = -57.5426) => {
        tapMap(map(), latitude, longitude);
        fixture.detectChanges();
    };
    const saveButton = () => element.querySelector('.btn-primary') as HTMLButtonElement;
    const sent = (spy: ReturnType<typeof vi.fn>) => spy.mock.calls.at(-1)!.at(-1);

    describe('new address', () => {
        beforeEach(() => start(null));

        const fields = () => element.querySelector('#manual-fields') as HTMLElement;
        const toggle = () => element.querySelector('.manual-toggle') as HTMLButtonElement;
        const confirmButton = () => element.querySelector('.location-btn.confirm') as HTMLButtonElement;
        const suggest = async (changes = {}) => {
            type('location-search', 'colon 1000');
            await new Promise(resolve => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 60));
            http.expectOne(r => r.url === `${API_URL}/api/geocoding/autocomplete`)
                .flush({ results: [geocodingResult(changes)], attribution: 'x' });
            fixture.detectChanges();
            click('.suggestion');
        };

        it('starts with search, map, floor and apartment; the address fields stay folded', () => {
            expect(fields().hidden).toBe(true);
            expect(toggle().textContent).toContain('¿No encontraste tu dirección? Agregar manualmente');
            expect(toggle().getAttribute('aria-expanded')).toBe('false');
            expect(input('floor').closest('[hidden]')).toBeNull();
            const order = Array.from(element.querySelectorAll('#location-search, app-location-map, .manual-toggle, #floor'))
                .map(node => node.id || node.className.split(' ')[1] || node.tagName.toLowerCase());
            expect(order).toEqual(['location-search', 'app-location-map', 'manual-toggle', 'floor']);
        });

        it('a complete suggestion is shown as a summary and saved with only floor typed and the confirmation', async () => {
            type('floor', '3');
            await suggest();

            expect(fields().hidden).toBe(true);
            expect(element.querySelector('.summary')!.textContent).toContain('Avenida Colón 1000, Mar del Plata');
            expect(map().marker!.getLatLng().lat).toBe(-38.011045);
            click('.location-btn.confirm');
            submit();

            expect(sent(service.createAddress)).toMatchObject({
                street: 'Avenida Colón', streetNumber: '1000', zipCode: 'B7600', floor: '3', countryCode: 'AR',
                locationConfirmed: true
            });
        });

        it('opens the fields when the suggestion lacks a required value, and confirms once completed', async () => {
            await suggest({ zipCode: null });

            expect(fields().hidden).toBe(false);
            expect(confirmButton().disabled).toBe(true);
            expect(element.querySelector('.missing')!.textContent).toContain('código postal');

            type('zipCode', '7600');

            expect(confirmButton().disabled).toBe(false);
        });

        it('a summary can be corrected without losing anything, asking to confirm again', async () => {
            await suggest();
            type('apartmentNumber', 'B');
            click('.location-btn.confirm');

            click('.edit-data');
            expect(fields().hidden).toBe(false);
            expect(input('street').value).toBe('Avenida Colón');
            type('streetNumber', '1002');

            expect(status()).toBe('stale');
            expect(input('apartmentNumber').value).toBe('B');
        });

        it('manual entry: unfold, type, mark the point on the map and confirm', () => {
            click('.manual-toggle');
            expect(fields().hidden).toBe(false);
            tap();
            expect(confirmButton().disabled).toBe(true);

            fill();
            click('.location-btn.confirm');
            submit();

            expect(sent(service.createAddress)).toMatchObject({ street: 'Belgrano', locationConfirmed: true });
        });

        it('does not allow confirming when the map did not load', () => {
            fill();
            tap();
            map().failed.set(true);
            fixture.detectChanges();

            expect(confirmButton().disabled).toBe(true);
        });

        const chooseSuggestion = async () => {
            type('location-search', 'colon 1000');
            await new Promise(resolve => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 60));
            http.expectOne(r => r.url === `${API_URL}/api/geocoding/autocomplete`)
                .flush({ results: [geocodingResult()], attribution: 'x' });
            fixture.detectChanges();
            click('.suggestion');
        };

        it('keeps floor and apartment typed before choosing, and can undo what a suggestion replaced', async () => {
            type('street', 'Colon');
            type('floor', '3');
            type('apartmentNumber', 'B');

            await chooseSuggestion();

            expect(input('floor').value).toBe('3');
            expect(input('apartmentNumber').value).toBe('B');
            expect(input('street').value).toBe('Avenida Colón');
            expect(element.querySelector('.state.filled')!.textContent).toContain('en: calle.');

            click('.undo');

            expect(input('street').value).toBe('Colon');
            expect(input('streetNumber').value).toBe('1000');
            expect(element.querySelector('.undo')).toBeNull();
        });

        it('offers no undo when the suggestion only completes empty fields', async () => {
            await chooseSuggestion();

            expect(element.querySelector('.state.filled')).not.toBeNull();
            expect(element.querySelector('.undo')).toBeNull();

            type('streetNumber', '1002');
            expect(input('streetNumber').value).toBe('1002');
        });

        it('cannot be saved without a confirmed location, and says why', () => {
            fill();

            expect(status()).toBe('none');
            expect(saveButton().disabled).toBe(true);
            expect(element.querySelector('.location-required')!.textContent).toContain(ADDRESS_LOCATION_REQUIRED_MESSAGE);
            submit();
            expect(service.createAddress).not.toHaveBeenCalled();
        });

        it('typed by hand it is saved once a point is marked and confirmed, always in Argentina', () => {
            fill();
            tap();
            expect(saveButton().disabled).toBe(true);
            click('.location-btn.confirm');
            expect(saveButton().disabled).toBe(false);
            expect(element.querySelector('.location-required')).toBeNull();

            submit();

            expect(sent(service.createAddress)).toEqual({
                street: 'Belgrano', streetNumber: '742', city: 'Mar del Plata', zipCode: '7600', floor: null,
                apartmentNumber: null, countryCode: 'AR', latitude: -38.0055, longitude: -57.5426, locationConfirmed: true
            });
        });

        it('shows Argentina as a fixed country', () => {
            expect(element.querySelector('select')).toBeNull();
            expect(input('country').value).toBe('Argentina');
            expect(input('country').readOnly).toBe(true);
        });

        it('a chosen suggestion fills the fields but is not saved until it is confirmed', async () => {
            type('location-search', 'colon 1000');
            await new Promise(resolve => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 60));
            http.expectOne(r => r.url === `${API_URL}/api/geocoding/autocomplete`)
                .flush({ results: [geocodingResult()], attribution: 'x' });
            fixture.detectChanges();

            click('.suggestion');

            expect(input('street').value).toBe('Avenida Colón');
            expect(input('streetNumber').value).toBe('1000');
            expect(input('province').value).toBe('Buenos Aires');
            expect(input('country').value).toBe('Argentina');
            expect(status()).toBe('pending');

            submit();
            expect(service.createAddress).not.toHaveBeenCalled();
            expect(element.querySelector('.alert-error')?.textContent).toContain(ADDRESS_LOCATION_REQUIRED_MESSAGE);

            click('.location-btn.confirm');
            expect(status()).toBe('confirmed');
            expect(element.querySelector('.alert-error')).toBeNull();
            submit();

            expect(sent(service.createAddress)).toMatchObject({
                street: 'Avenida Colón', province: 'Buenos Aires', countryCode: 'AR',
                latitude: -38.011045, longitude: -57.535133, locationConfirmed: true
            });
        });

        it('removing the point blocks saving again', () => {
            fill();
            tap();
            click('.location-btn.confirm');

            click('.location-btn.remove');

            expect(saveButton().disabled).toBe(true);
            expect(map().marker).toBeNull();
        });

        it('editing floor or apartment keeps the confirmation; editing the street asks to confirm again', () => {
            fill();
            tap();
            click('.location-btn.confirm');

            type('floor', '3');
            type('apartmentNumber', 'B');
            expect(status()).toBe('confirmed');

            type('street', 'Rivadavia');
            expect(status()).toBe('stale');
            submit();
            expect(service.createAddress).not.toHaveBeenCalled();

            click('.location-btn.confirm');
            submit();
            expect(sent(service.createAddress)).toMatchObject({ street: 'Rivadavia', locationConfirmed: true });
        });

        it('a point can still be confirmed when the geocoding service fails', () => {
            fill();
            tap();
            http.expectOne(r => r.url === `${API_URL}/api/geocoding/reverse`).flush(null, { status: 502, statusText: 'x' });
            fixture.detectChanges();

            click('.location-btn.confirm');
            submit();

            expect(service.createAddress).toHaveBeenCalledTimes(1);
        });

        it('does not take the data of a point outside Argentina', () => {
            tap(-34.9, -56.16);
            http.expectOne(r => r.url === `${API_URL}/api/geocoding/reverse`)
                .flush({ results: [geocodingResult({ countryCode: 'UY' })], attribution: 'x' });
            fixture.detectChanges();

            expect(element.querySelector('.abroad')!.textContent).toContain('fuera de Argentina');
            expect(element.querySelector('.use-address')).toBeNull();
        });

        it('names the fields the backend rejects', () => {
            service.createAddress.mockReturnValue(throwError(() => ({ status: 400, error: { province: 'too long' } })));
            fill();
            tap();
            click('.location-btn.confirm');

            submit();

            expect(element.querySelector('.alert-error')?.textContent).toContain('provincia');
        });
    });

    describe('editing an address with a stored point', () => {
        beforeEach(() => start(located));

        it('shows the saved data without having to search', () => {
            expect((element.querySelector('#manual-fields') as HTMLElement).hidden).toBe(false);
            expect((element.querySelector('.btn-primary') as HTMLButtonElement).disabled).toBe(false);
        });

        it('centres the map on it, shows it as confirmed and does not send it again', () => {
            expect(status()).toBe('confirmed');
            expect(map().marker!.getLatLng().lat).toBe(-38.011045);
            expect(map().map!.getCenter().lng).toBeCloseTo(-57.535133, 4);

            type('floor', '2');
            submit();

            expect(sent(service.updateAddress)).toEqual({
                street: 'Avenida Colón', streetNumber: '1000', city: 'Mar del Plata', zipCode: 'B7600', floor: '2',
                apartmentNumber: null, countryCode: 'AR'
            });
        });

        it('changing the address asks to confirm the point again before saving', () => {
            type('streetNumber', '1100');

            expect(status()).toBe('stale');
            expect(saveButton().disabled).toBe(true);
            submit();
            expect(service.updateAddress).not.toHaveBeenCalled();

            click('.location-btn.confirm');
            submit();
            expect(sent(service.updateAddress)).toMatchObject({ streetNumber: '1100', locationConfirmed: true });
        });

        it('moving the marker needs a new confirmation', () => {
            dragMarker(map(), -38.02, -57.54);
            fixture.detectChanges();

            expect(status()).toBe('pending');
            submit();
            expect(service.updateAddress).not.toHaveBeenCalled();

            click('.location-btn.confirm');
            submit();

            expect(sent(service.updateAddress)).toMatchObject({ latitude: -38.02, longitude: -57.54, locationConfirmed: true });
        });

        it('a moved point can be discarded to keep the stored one', () => {
            tap(-38.5, -57.9);

            click('.location-btn.discard');

            expect(status()).toBe('confirmed');
            expect(map().marker!.getLatLng().lat).toBe(-38.011045);
        });

        it('removing the point blocks saving', () => {
            click('.location-btn.remove');

            expect(saveButton().disabled).toBe(true);
        });

        it('clearing the province changes the address, so the point is confirmed again', () => {
            type('province', '');
            expect(status()).toBe('stale');

            click('.location-btn.confirm');
            submit();

            expect(sent(service.updateAddress)).toMatchObject({ province: '', countryCode: 'AR' });
        });
    });

    describe('editing an address without a point', () => {
        beforeEach(() => start({ ...located, province: null, countryCode: null, latitude: null, longitude: null, locationConfirmedAt: null }));

        it('cannot be saved until a point is confirmed', () => {
            expect(status()).toBe('none');
            expect(map().map).not.toBeNull();
            expect(saveButton().disabled).toBe(true);

            tap();
            click('.location-btn.confirm');
            submit();

            expect(sent(service.updateAddress)).toMatchObject({ countryCode: 'AR', locationConfirmed: true });
        });
    });
});
