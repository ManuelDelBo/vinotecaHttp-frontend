import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { API_URL } from '../../config/api';
import { GeocodingResult } from '../../models/geocoding';
import { dragMarker, geocodingResult, leafletProvider, mapOf, tapMap } from '../../testing/location-fixtures';
import { LocationPicker, SEARCH_DEBOUNCE_MS } from './location-picker';
import { GeoPoint } from './location-state';

@Component({
    imports: [LocationPicker],
    template: `
      <form (submit)="submitted = submitted + 1">
        <app-location-picker [point]="point()" (pointChosen)="point.set($event); points.push($event)"
          (addressChosen)="addresses.push($event)" />
      </form>`
})
class Host {
    point = signal<GeoPoint | null>(null);
    points: GeoPoint[] = [];
    addresses: GeocodingResult[] = [];
    submitted = 0;
}

describe('LocationPicker', () => {
    let fixture: ComponentFixture<Host>;
    let host: Host;
    let element: HTMLElement;
    let http: HttpTestingController;

    const searchUrl = `${API_URL}/api/geocoding/autocomplete`;
    const reverseUrl = `${API_URL}/api/geocoding/reverse`;
    const attribution = 'Powered by Geoapify · © OpenStreetMap contributors';

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [Host],
            providers: [provideHttpClient(), provideHttpClientTesting(), leafletProvider]
        }).compileComponents();

        // El reloj simulado tiene que estar antes de crear el componente: la espera de la búsqueda lo usa desde el inicio.
        vi.useFakeTimers();
        fixture = TestBed.createComponent(Host);
        host = fixture.componentInstance;
        element = fixture.nativeElement;
        http = TestBed.inject(HttpTestingController);
        fixture.detectChanges();
        await Promise.resolve();
        fixture.detectChanges();
    });

    afterEach(() => {
        vi.useRealTimers();
        http.verify();
    });

    const field = () => element.querySelector('#location-search') as HTMLInputElement;
    const type = (value: string, wait = SEARCH_DEBOUNCE_MS) => {
        field().value = value;
        field().dispatchEvent(new Event('input', { bubbles: true }));
        vi.advanceTimersByTime(wait);
        fixture.detectChanges();
    };
    const press = (key: string) => {
        const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
        field().dispatchEvent(event);
        fixture.detectChanges();
        return event;
    };
    const pending = () => http.match(request => request.url === searchUrl);
    const answer = (results: GeocodingResult[]) => {
        http.expectOne(request => request.url === searchUrl).flush({ results, attribution });
        fixture.detectChanges();
    };
    const suggestions = () => Array.from(element.querySelectorAll<HTMLButtonElement>('.suggestion'));
    const textOf = (selector: string) => element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
    const picker = () => mapOf(fixture.debugElement);

    describe('search', () => {
        it('waits until the person stops typing and does not search under three characters', () => {
            type('co', SEARCH_DEBOUNCE_MS);
            type('col', 100);
            type('colo', 100);
            type('colon', SEARCH_DEBOUNCE_MS - 1);
            expect(pending()).toHaveLength(0);

            vi.advanceTimersByTime(1);

            const requests = pending();
            expect(requests).toHaveLength(1);
            expect(requests[0].request.params.get('q')).toBe('colon');
            expect(requests[0].request.params.get('limit')).toBe('5');
        });

        it('shows a loading indicator, the suggestions and the attribution sent by the backend', () => {
            type('colon 1000');
            expect(textOf('.state.loading')).toContain('Buscando');

            answer([geocodingResult(), geocodingResult({ formatted: 'Colón, Balcarce', precision: 'street' })]);

            expect(element.querySelector('.state.loading')).toBeNull();
            expect(suggestions()).toHaveLength(2);
            expect(suggestions()[1].textContent).toContain('Ubicación aproximada');
            expect(textOf('.attribution')).toBe(attribution);
        });

        it('does not repeat a request that is in flight or already answered', () => {
            type('colon');
            type('colon ');
            expect(pending()).toHaveLength(1);

            type('colon 1000');
            answer([geocodingResult()]);
            type('colon');
            answer([]);
            type('colon 1000');

            expect(pending()).toHaveLength(0);
            expect(suggestions()).toHaveLength(1);
        });

        it('clears the suggestions when the text gets too short', () => {
            type('colon');
            answer([geocodingResult()]);

            type('co');

            expect(suggestions()).toHaveLength(0);
            expect(pending()).toHaveLength(0);
        });

        it('says clearly when there are no results', () => {
            type('zzzzzz');
            answer([]);

            expect(textOf('.state.empty')).toContain('No encontramos resultados');
            expect(element.querySelector('.state.error')).toBeNull();
        });

        it('accepts a partial street name and shows each repeated segment once', () => {
            type('colo');
            const request = http.expectOne(r => r.url === searchUrl);
            expect(request.request.params.get('q')).toBe('colo');
            request.flush({ results: [geocodingResult(), geocodingResult({ latitude: -38.02 }),
                geocodingResult({ formatted: 'Colón, Balcarce' })], attribution });
            fixture.detectChanges();

            expect(suggestions()).toHaveLength(2);
            suggestions()[0].click();
            expect(host.points).toEqual([{ latitude: -38.011045, longitude: -57.535133 }]);
        });

        it.each([
            [0, null, 'connection', 'No pudimos conectar'],
            [504, { code: 'GEOCODING_TIMEOUT', message: 'x' }, 'timeout', 'La dirección puede existir'],
            [429, 'Hiciste muchas búsquedas seguidas. Esperá un momento.', 'rate-limit', 'muchas búsquedas'],
            [429, { code: 'GEOCODING_QUOTA_EXCEEDED', message: 'Se alcanzó el límite de búsquedas.' }, 'rate-limit', 'Se alcanzó el límite'],
            [503, { code: 'GEOCODING_NOT_CONFIGURED', message: 'x' }, 'unavailable', 'no está disponible'],
            [502, { code: 'GEOCODING_CONNECTION', message: 'x' }, 'unavailable', 'no está disponible'],
            [500, null, 'unexpected', 'error inesperado']
        ])('explains an error %i and lets the person retry', (status, body, kind, expected) => {
            type('colon');
            const request = http.expectOne(r => r.url === searchUrl);
            if (status === 0) {
                request.error(new ProgressEvent('error'));
            } else {
                request.flush(body, { status, statusText: 'x' });
            }
            fixture.detectChanges();

            expect(textOf('.state.error')).toContain(expected);
            expect(element.querySelector('.state.error')!.getAttribute('data-error')).toBe(kind);
            expect(element.querySelector('.state.empty')).toBeNull();

            (element.querySelector('.retry') as HTMLButtonElement).click();
            answer([geocodingResult()]);
            expect(suggestions()).toHaveLength(1);
        });
    });

    describe('choosing a suggestion', () => {
        beforeEach(() => {
            type('colon');
            answer([geocodingResult(), geocodingResult({ formatted: 'Otra', latitude: -38.2, longitude: -57.7 })]);
        });

        it('reports the point and the address, closes the list and shows the marker', () => {
            suggestions()[0].click();
            fixture.detectChanges();

            expect(host.points).toEqual([{ latitude: -38.011045, longitude: -57.535133 }]);
            expect(host.addresses[0].street).toBe('Avenida Colón');
            expect(suggestions()).toHaveLength(0);
            expect(textOf('.state.filled')).toContain('revisalos');
            expect(picker().marker!.getLatLng().lat).toBe(-38.011045);
            expect(picker().map!.getCenter().lng).toBeCloseTo(-57.535133, 4);
        });

        it('works with the keyboard and Enter never submits the form', () => {
            press('ArrowDown');
            press('ArrowDown');
            const enter = press('Enter');

            expect(enter.defaultPrevented).toBe(true);
            expect(host.points).toEqual([{ latitude: -38.2, longitude: -57.7 }]);
            expect(host.submitted).toBe(0);
        });

        it('Escape closes the list without closing whatever contains it', () => {
            const escape = press('Escape');

            expect(escape.defaultPrevented).toBe(true);
            expect(suggestions()).toHaveLength(0);
        });
    });

    describe('manual point', () => {
        const reverse = () => http.expectOne(r => r.url === reverseUrl);

        it('a tap on the map picks the point and asks which address is there, without overwriting anything', () => {
            tapMap(picker(), -38.0055449, -57.5426);
            fixture.detectChanges();

            expect(host.points).toEqual([{ latitude: -38.005545, longitude: -57.5426 }]);
            const request = reverse();
            expect(request.request.params.get('lat')).toBe('-38.005545');
            expect(request.request.params.get('lon')).toBe('-57.5426');
            request.flush({ results: [geocodingResult()], attribution });
            fixture.detectChanges();

            expect(textOf('.state.found')).toContain('En ese punto: Avenida Colón 1000');
            expect(host.addresses).toHaveLength(0);

            (element.querySelector('.use-address') as HTMLButtonElement).click();
            expect(host.addresses).toHaveLength(1);
        });

        it('dragging the marker picks the new point and asks again, cancelling the previous request', () => {
            tapMap(picker(), -38, -57.5);
            fixture.detectChanges();
            const first = reverse();

            dragMarker(picker(), -38.01, -57.51);
            fixture.detectChanges();

            expect(first.cancelled).toBe(true);
            expect(host.points.at(-1)).toEqual({ latitude: -38.01, longitude: -57.51 });
            reverse().flush({ results: [], attribution });
            fixture.detectChanges();
            expect(textOf('.state.empty')).toContain('Podés confirmarlo igual');
        });

        it('keeps the point when the reverse lookup fails', () => {
            tapMap(picker(), -38, -57.5);
            fixture.detectChanges();

            reverse().flush({ code: 'GEOCODING_TIMEOUT', message: 'El servicio de mapas tardó demasiado.' },
                { status: 504, statusText: 'x' });
            fixture.detectChanges();

            expect(textOf('.state.error')).toContain('tardó demasiado');
            expect(picker().marker).not.toBeNull();
        });
    });
});
