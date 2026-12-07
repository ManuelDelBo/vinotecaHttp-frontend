import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, map, merge, Observable, of, Subject, switchMap, tap } from 'rxjs';

import { GeocodingResponse, GeocodingResult } from '../../models/geocoding';
import { GeocodingService } from '../../services/geocoding.service';
import { describeFailure, GeocodingFailure } from './geocoding-error';
import { LocationMap } from './location-map';
import { GeoPoint, LocationStatus, toPoint } from './location-state';

export const SEARCH_DEBOUNCE_MS = 450;
export const SEARCH_MIN_LENGTH = 3;
export const DEFAULT_ATTRIBUTION = 'Powered by Geoapify · © OpenStreetMap contributors';

type SearchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'results'; results: GeocodingResult[] }
  | { kind: 'empty' }
  | ({ kind: 'error' } & GeocodingFailure);

type ReverseState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'found'; result: GeocodingResult }
  | { kind: 'empty' }
  | ({ kind: 'error' } & GeocodingFailure);

/**
 * Selector de ubicación: buscador con sugerencias, mapa y confirmación. Lo que pone el formulario se proyecta antes
 * y después del mapa, para que todo sea un solo recorrido. No decide qué se guarda: avisa lo que la
 * persona hace y muestra el estado que le pasa el formulario.
 */
@Component({
  selector: 'app-location-picker',
  imports: [LocationMap],
  templateUrl: './location-picker.html',
  styleUrl: './location-picker.css',
})
export class LocationPicker {

  private readonly geocoding = inject(GeocodingService);

  readonly point = input<GeoPoint | null>(null);
  readonly status = input<LocationStatus>('none');
  /** El domicilio que se edita ya tenía un punto guardado. */
  readonly hasStored = input(false);
  /** El punto confirmado es el guardado. */
  readonly fromServer = input(false);
  readonly disabled = input(false);
  /** Cambia al pasar a otro domicilio: se descarta lo buscado. */
  readonly resetKey = input<string>('');

  /** Campos escritos por la persona que el último resultado elegido reemplazó. */
  readonly replaced = input<string[]>([]);
  /** Datos obligatorios sin completar: mientras falten no se puede confirmar. */
  readonly missing = input<string[]>([]);

  readonly pointChosen = output<GeoPoint>();
  readonly undoRequested = output<void>();
  readonly addressChosen = output<GeocodingResult>();
  readonly confirmed = output<void>();
  readonly removed = output<void>();
  readonly discarded = output<void>();

  readonly query = signal('');
  readonly search = signal<SearchState>({ kind: 'idle' });
  readonly reverse = signal<ReverseState>({ kind: 'idle' });
  readonly highlighted = signal(-1);
  readonly attribution = signal(DEFAULT_ATTRIBUTION);
  /** Se completaron campos del formulario con un resultado: hay que revisarlos. */
  readonly filled = signal(false);

  private readonly typed$ = new Subject<string>();
  private readonly now$ = new Subject<string>();
  private readonly reverse$ = new Subject<GeoPoint | null>();
  private readonly cache = new Map<string, GeocodingResponse>();
  private pending: string | null = null;

  constructor() {
    merge(this.typed$.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), this.now$).pipe(
      // Mismo texto con su pedido todavía en curso: no se repite.
      distinctUntilChanged((previous, next) => previous === next && this.pending === next),
      switchMap(query => this.runSearch(query)),
      takeUntilDestroyed()
    ).subscribe(state => this.search.set(state));

    this.reverse$.pipe(
      switchMap(point => this.runReverse(point)),
      takeUntilDestroyed()
    ).subscribe(state => this.reverse.set(state));

    effect(() => {
      this.resetKey();

      untracked(() => {
        this.query.set('');
        this.clearSearch();
        this.reverse$.next(null);
        this.filled.set(false);
      });
    });
  }

  onInput(value: string): void {
    this.query.set(value);
    this.highlighted.set(-1);

    const query = this.normalize(value);

    if (query.length < SEARCH_MIN_LENGTH) {
      this.search.set({ kind: 'idle' });
      this.typed$.next('');
      return;
    }

    this.typed$.next(query);
  }

  /** Enter nunca envía el formulario del domicilio: elige la sugerencia marcada o busca ya. */
  onKey(event: KeyboardEvent): void {
    const state = this.search();
    const results = state.kind === 'results' ? state.results : [];

    if (event.key === 'Enter') {
      event.preventDefault();

      if (results[this.highlighted()]) {
        this.choose(results[this.highlighted()]);
      } else {
        this.searchNow();
      }
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && results.length) {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.highlighted.set((this.highlighted() + step + results.length) % results.length);
    } else if (event.key === 'Escape' && state.kind !== 'idle') {
      // Cierra las sugerencias sin cerrar el popup que contiene el formulario.
      event.preventDefault();
      event.stopPropagation();
      this.clearSearch();
    }
  }

  searchNow(): void {
    const query = this.normalize(this.query());

    if (query.length >= SEARCH_MIN_LENGTH && !this.disabled()) {
      this.now$.next(query);
    }
  }

  choose(result: GeocodingResult): void {
    if (this.disabled()) {
      return;
    }

    this.query.set(result.formatted ?? this.query());
    this.clearSearch();
    this.reverse$.next(null);
    this.filled.set(true);
    this.addressChosen.emit(result);
    this.pointChosen.emit(toPoint(result.latitude, result.longitude));
  }

  /** Punto marcado a mano: se averigua qué dirección hay ahí, sin pisar lo escrito. */
  onMapPick(point: GeoPoint): void {
    this.filled.set(false);
    this.pointChosen.emit(point);
    this.reverse$.next(point);
  }

  useReverse(result: GeocodingResult): void {
    this.filled.set(true);
    this.addressChosen.emit(result);
    this.reverse$.next(null);
  }

  remove(): void {
    this.reverse$.next(null);
    this.removed.emit();
  }

  discard(): void {
    this.reverse$.next(null);
    this.discarded.emit();
  }

  label(result: GeocodingResult): string {
    return result.formatted
      ?? [[result.street, result.streetNumber].filter(Boolean).join(' '), result.city, result.province].filter(Boolean).join(', ');
  }

  isApproximate(result: GeocodingResult): boolean {
    return result.precision !== 'building' && result.precision !== 'amenity';
  }

  isAbroad(result: GeocodingResult): boolean {
    return !!result.countryCode && result.countryCode !== 'AR';
  }

  private clearSearch(): void {
    this.pending = null;
    this.highlighted.set(-1);
    this.search.set({ kind: 'idle' });
    this.typed$.next('');
    this.now$.next('');
  }

  private runSearch(query: string): Observable<SearchState> {
    this.pending = null;

    if (!query) {
      return of<SearchState>({ kind: 'idle' });
    }

    const cached = this.cache.get(query.toLowerCase());
    if (cached) {
      return of(this.toState(cached));
    }

    this.pending = query;
    this.search.set({ kind: 'loading' });

    return this.geocoding.autocomplete(query).pipe(
      tap(response => this.cache.set(query.toLowerCase(), response)),
      map(response => this.toState(response)),
      catchError(error => of<SearchState>({ kind: 'error', ...describeFailure(error) })),
      tap(() => this.pending = null)
    );
  }

  private runReverse(point: GeoPoint | null): Observable<ReverseState> {
    if (!point) {
      return of<ReverseState>({ kind: 'idle' });
    }

    this.reverse.set({ kind: 'loading' });

    return this.geocoding.reverse(point.latitude, point.longitude).pipe(
      map((response): ReverseState => {
        this.attribution.set(response.attribution || DEFAULT_ATTRIBUTION);
        return response.results.length ? { kind: 'found', result: response.results[0] } : { kind: 'empty' };
      }),
      catchError(error => of<ReverseState>({ kind: 'error', ...describeFailure(error) }))
    );
  }

  private toState(response: GeocodingResponse): SearchState {
    this.attribution.set(response.attribution || DEFAULT_ATTRIBUTION);

    // El proveedor repite la misma calle por cada tramo: se muestra una sola vez.
    const results = [...new Map(response.results.map(result => [this.label(result), result] as const).reverse()).values()].reverse();

    return results.length ? { kind: 'results', results } : { kind: 'empty' };
  }

  private normalize(value: string): string {
    return value.replace(/\s+/g, ' ').trim().slice(0, 200);
  }
}
