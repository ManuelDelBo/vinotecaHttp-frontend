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
import { ADDRESS_UNCONFIRMED_MESSAGE, AddressForm } from './address-form';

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
        input(id).dispatchEvent(new Event(id === 'countryCode' ? 'change' : 'input', { bubbles: true }));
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
    const sent = (spy: ReturnType<typeof vi.fn>) => spy.mock.calls.at(-1)!.at(-1);

    describe('new address', () => {
        beforeEach(() => start(null));

        it('is one form: search, address fields, floor and apartment, then the map', () => {
            const ids = Array.from(element.querySelectorAll('input, select, app-location-map'))
                .filter(node => !node.closest('app-location-map') || node.tagName === 'APP-LOCATION-MAP')
                .map(node => node.id || node.tagName.toLowerCase());

            expect(ids).toEqual(['location-search', 'street', 'streetNumber', 'city', 'province', 'zipCode',
                'countryCode', 'floor', 'apartmentNumber', 'app-location-map']);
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

        it('can be saved by hand without any location field', () => {
            expect(status()).toBe('none');
            expect(map().marker).toBeNull();
            fill();

            submit();

            expect(sent(service.createAddress)).toEqual({
                street: 'Belgrano', streetNumber: '742', city: 'Mar del Plata', zipCode: '7600', floor: null,
                apartmentNumber: null
            });
        });

        it('sends province and country when typed', () => {
            fill();
            type('province', '  Buenos Aires ');
            type('countryCode', 'AR');

            submit();

            expect(sent(service.createAddress)).toMatchObject({ province: 'Buenos Aires', countryCode: 'AR' });
            expect(sent(service.createAddress)).not.toHaveProperty('latitude');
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
            expect(input('countryCode').value).toBe('AR');
            expect(status()).toBe('pending');

            submit();
            expect(service.createAddress).not.toHaveBeenCalled();
            expect(element.querySelector('.alert-error')?.textContent).toContain(ADDRESS_UNCONFIRMED_MESSAGE);

            click('.location-btn.confirm');
            expect(status()).toBe('confirmed');
            expect(element.querySelector('.alert-error')).toBeNull();
            submit();

            expect(sent(service.createAddress)).toMatchObject({
                street: 'Avenida Colón', province: 'Buenos Aires', countryCode: 'AR',
                latitude: -38.011045, longitude: -57.535133, locationConfirmed: true
            });
        });

        it('a manual point can be removed and the address saved without it', () => {
            fill();
            tap();
            expect(status()).toBe('pending');

            click('.location-btn.remove');
            submit();

            expect(sent(service.createAddress)).not.toHaveProperty('locationConfirmed');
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

        it('can still be saved by hand when the geocoding service fails', () => {
            fill();
            tap();
            http.expectOne(r => r.url === `${API_URL}/api/geocoding/reverse`).flush(null, { status: 502, statusText: 'x' });
            fixture.detectChanges();
            click('.location-btn.remove');

            submit();

            expect(service.createAddress).toHaveBeenCalledTimes(1);
        });

        it('names the fields the backend rejects', () => {
            service.createAddress.mockReturnValue(throwError(() => ({ status: 400, error: { province: 'too long' } })));
            fill();

            submit();

            expect(element.querySelector('.alert-error')?.textContent).toContain('provincia');
        });
    });

    describe('editing an address with a stored point', () => {
        beforeEach(() => start(located));

        it('centres the map on it, shows it as confirmed and does not send it again', () => {
            expect(status()).toBe('confirmed');
            expect(map().marker!.getLatLng().lat).toBe(-38.011045);
            expect(map().map!.getCenter().lng).toBeCloseTo(-57.535133, 4);

            type('floor', '2');
            submit();

            expect(sent(service.updateAddress)).toEqual({
                street: 'Avenida Colón', streetNumber: '1000', city: 'Mar del Plata', zipCode: 'B7600', floor: '2',
                apartmentNumber: null
            });
        });

        it('warns that changing the address removes the point, and sends none', () => {
            type('streetNumber', '1100');

            expect(status()).toBe('stale');
            expect(element.querySelector('.confirmation')!.textContent).toContain('se quitará la ubicación');
            submit();

            expect(sent(service.updateAddress)).not.toHaveProperty('latitude');
            expect(sent(service.updateAddress)).not.toHaveProperty('locationConfirmed');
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

        it('removing the point tells the backend', () => {
            click('.location-btn.remove');

            submit();

            expect(sent(service.updateAddress)).toMatchObject({ locationConfirmed: false });
            expect(sent(service.updateAddress)).not.toHaveProperty('latitude');
        });

        it('clearing the province sends an empty value', () => {
            type('province', '');

            submit();

            expect(sent(service.updateAddress)).toMatchObject({ province: '' });
            expect(sent(service.updateAddress)).not.toHaveProperty('countryCode');
        });
    });

    describe('editing an address without a point', () => {
        beforeEach(() => start({ ...located, province: null, countryCode: null, latitude: null, longitude: null, locationConfirmedAt: null }));

        it('shows the map without a confirmed location', () => {
            expect(status()).toBe('none');
            expect(map().map).not.toBeNull();
            expect(map().marker).toBeNull();

            submit();

            expect(sent(service.updateAddress)).not.toHaveProperty('latitude');
            expect(sent(service.updateAddress)).not.toHaveProperty('locationConfirmed');
        });
    });
});
