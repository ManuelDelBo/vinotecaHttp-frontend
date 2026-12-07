import { AfterViewInit, Component, effect, ElementRef, inject, input, OnDestroy, output, signal, untracked, viewChild } from '@angular/core';
import type { LeafletMouseEvent, Map as LeafletMap, Marker } from 'leaflet';

import { Leaflet, LeafletLoader } from './leaflet-loader';
import { GeoPoint, toPoint } from './location-state';

/** Centro inicial cuando no hay punto: Mar del Plata. */
export const DEFAULT_CENTER: [number, number] = [-38.0023, -57.5575];
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

/** Marcador dibujado en SVG con los colores de la tienda (los íconos de imagen de Leaflet no sobreviven al empaquetado). */
const PIN = `<svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
  <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7z" style="fill:var(--wine-primary-fill);stroke:#fff;stroke-width:1.5"/>
  <circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>`;

/** Mapa de OpenStreetMap con un marcador arrastrable. Emite el punto que la persona toca o suelta. */
@Component({
  selector: 'app-location-map',
  template: `
    <div #canvas class="map-canvas" role="application" aria-label="Mapa para marcar la ubicación"></div>
    @if (failed()) {
    <p class="map-error" role="alert">No se pudo cargar el mapa. Sin él no se puede confirmar la ubicación: revisá tu conexión y volvé a abrir el formulario.</p>
    }`,
  styles: `
    :host { display: block; position: relative; isolation: isolate; }
    .map-canvas { height: 260px; border: 1px solid var(--wine-border); border-radius: 11px; background: var(--wine-surface-alt); }
    .map-error { margin: 8px 0 0; color: #c05c65; font-size: 12px; }
    @media (max-width: 600px) { .map-canvas { height: 220px; } }`,
})
export class LocationMap implements AfterViewInit, OnDestroy {

  private readonly loader = inject(LeafletLoader);
  private readonly canvas = viewChild.required<ElementRef<HTMLDivElement>>('canvas');

  readonly point = input<GeoPoint | null>(null);
  readonly disabled = input(false);
  readonly picked = output<GeoPoint>();

  readonly failed = signal(false);

  /** Visibles para las pruebas. */
  map: LeafletMap | null = null;
  marker: Marker | null = null;

  private leaflet: Leaflet | null = null;
  private observer: ResizeObserver | null = null;
  private destroyed = false;
  private tilesLoaded = false;

  constructor() {
    effect(() => {
      const point = this.point();
      const disabled = this.disabled();

      untracked(() => this.sync(point, disabled));
    });
  }

  ngAfterViewInit(): void {
    this.loader.load().then(leaflet => this.create(leaflet)).catch(() => this.failed.set(true));
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.observer?.disconnect();
    this.map?.remove();
    this.map = null;
  }

  private create(leaflet: Leaflet): void {
    if (this.destroyed) {
      return;
    }

    this.leaflet = leaflet;
    const element = this.canvas().nativeElement;
    // Sin zoom con la rueda: dentro de un formulario que se desplaza atraparía el scroll.
    const map = leaflet.map(element, { center: DEFAULT_CENTER, zoom: 12, scrollWheelZoom: false });
    this.map = map;

    leaflet.tileLayer(TILE_URL, { maxZoom: 19, attribution: OSM_ATTRIBUTION })
      // Solo cuenta como caído si no cargó ninguna imagen: un recuadro suelto que falla no impide ubicarse.
      .on('tileerror', () => this.failed.set(!this.tilesLoaded))
      .on('tileload', () => {
        this.tilesLoaded = true;
        this.failed.set(false);
      })
      .addTo(map);

    map.on('click', (event: LeafletMouseEvent) => this.pick(event.latlng.wrap()));

    // El popup del checkout entra con animación: el mapa se vuelve a medir cuando cambia su tamaño.
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.map?.invalidateSize());
      this.observer.observe(element);
    }

    this.sync(this.point(), this.disabled());
  }

  private pick(position: { lat: number; lng: number }): void {
    if (!this.disabled()) {
      this.picked.emit(toPoint(position.lat, position.lng));
    }
  }

  private sync(point: GeoPoint | null, disabled: boolean): void {
    const { map, leaflet } = this;

    if (!map || !leaflet) {
      return;
    }

    if (!point) {
      this.marker?.remove();
      this.marker = null;
      return;
    }

    const position: [number, number] = [point.latitude, point.longitude];

    if (!this.marker) {
      const marker = leaflet.marker(position, {
        draggable: true,
        keyboard: true,
        title: 'Ubicación elegida (arrastrá para corregirla)',
        icon: leaflet.divIcon({ className: 'location-pin', html: PIN, iconSize: [34, 34], iconAnchor: [17, 32] })
      });
      marker.on('dragend', () => this.pick(marker.getLatLng().wrap()));
      this.marker = marker.addTo(map);
    } else {
      this.marker.setLatLng(position);
    }

    if (disabled) {
      this.marker.dragging?.disable();
    } else {
      this.marker.dragging?.enable();
    }

    if (map.getZoom() < 14 || !map.getBounds().contains(position)) {
      map.setView(position, 17);
    }
  }
}
