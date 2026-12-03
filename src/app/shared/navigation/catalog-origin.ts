import { Location } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

/** De qué listado público se entró al detalle de un producto. */
export type CatalogOriginKind = 'catalog' | 'offers' | 'campaign';

export interface CatalogOrigin {
    kind: CatalogOriginKind;
    /** La dirección del listado con su estado (búsqueda, filtros, orden y página), lista para volver a ella. */
    url: string;
    /** Solo en una campaña. */
    slug?: string;
}

/** Clave con la que el origen viaja en `history.state`: sobrevive a la recarga y al atrás/adelante del navegador. */
export const ORIGIN_STATE_KEY = 'catalogOrigin';

const MAX_URL_LENGTH = 2000;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/**
 * Valida un destino de regreso: solo se acepta la dirección interna de un listado público (`/products`, `/offers` o
 * `/campaigns/:slug`, con o sin parámetros). Cualquier otra cosa (otro sitio, el detalle mismo, la gestión, algo mal formado)
 * devuelve null, y con eso no hay ciclos ni destinos inválidos.
 */
export function parseCatalogOrigin(raw: unknown, router: Router): CatalogOrigin | null {
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_URL_LENGTH) {
        return null;
    }

    // Debe ser una ruta de esta aplicación: empieza con una sola barra (nada de «//host», «http:», «\\»).
    if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || /[\u0000-\u001f]/.test(raw)) {
        return null;
    }

    let tree;

    try {
        tree = router.parseUrl(raw);
    } catch {
        return null;
    }

    const group = tree.root.children['primary'];
    const segments = group?.segments.map(segment => segment.path) ?? [];

    if (Object.keys(tree.root.children).some(name => name !== 'primary') || (group && Object.keys(group.children).length > 0)) {
        return null;
    }

    if (segments.length === 1 && segments[0] === 'products') {
        return { kind: 'catalog', url: raw };
    }

    if (segments.length === 1 && segments[0] === 'offers') {
        return { kind: 'offers', url: raw };
    }

    if (segments.length === 2 && segments[0] === 'campaigns' && SLUG.test(segments[1])) {
        return { kind: 'campaign', url: raw, slug: segments[1] };
    }

    return null;
}

/** ¿Es la dirección del detalle público de un producto (`/products/:id`)? */
function isPublicDetail(url: string): boolean {
    const path = url.split(/[?#]/)[0];

    return /^\/products\/[^/]+$/.test(path) && path !== '/products/new';
}

/**
 * Recuerda desde qué listado público se llegó al detalle de un producto.
 *
 * - Al entrar al detalle por un enlace de la propia aplicación (tarjeta, lupa del header, etc.) y venir de un listado válido,
 *   guarda ese listado en `history.state` de la entrada del historial del detalle.
 * - Al volver, avanzar o recargar el detalle, el origen se lee de `history.state`: es el que el navegador conserva para esa
 *   entrada, así que no depende de memoria de la sesión ni de que el clic haya sido interno en esta carga.
 * - Una entrada directa (dirección escrita, marcador, otra pestaña) no tiene estado: no hay origen y el detalle usa su destino
 *   predeterminado.
 *
 * Se crea al arrancar la aplicación para no perderse la navegación anterior al detalle.
 */
@Injectable({ providedIn: 'root' })
export class CatalogOriginService {

    private readonly router = inject(Router);
    private readonly location = inject(Location);

    /** El origen de la pantalla actual; null si no es un detalle o no se sabe de dónde se vino. */
    readonly origin = signal<CatalogOrigin | null>(null);

    /** La dirección actual (la de la última navegación terminada). */
    readonly url = signal(this.router.url);

    private previousUrl: string | null = null;

    constructor() {
        this.router.events.subscribe(event => {
            if (event instanceof NavigationEnd) {
                this.onNavigated(event.urlAfterRedirects);
            }
        });
    }

    private currentState(): Record<string, unknown> {
        const state = this.location.getState();

        return state && typeof state === 'object' ? state as Record<string, unknown> : {};
    }

    private onNavigated(url: string): void {
        this.url.set(url);

        if (!isPublicDetail(url)) {
            this.origin.set(null);
            this.previousUrl = url;
            return;
        }

        const fromState = parseCatalogOrigin(this.currentState()[ORIGIN_STATE_KEY], this.router);
        const fromPrevious = this.previousUrl ? parseCatalogOrigin(this.previousUrl, this.router) : null;
        const fromOtherDetail = this.previousUrl !== null && isPublicDetail(this.previousUrl) ? this.origin() : null;

        // El estado de la entrada del historial manda (recarga, atrás, adelante); si no hay, se estrena con el listado anterior,
        // o se conserva el de un detalle anterior (de un producto a otro sin pasar por un listado).
        const origin = fromState ?? fromPrevious ?? fromOtherDetail;

        this.origin.set(origin);
        this.previousUrl = url;

        if (origin && !fromState) {
            try {
                this.location.replaceState(this.location.path(), '', { ...this.currentState(), [ORIGIN_STATE_KEY]: origin.url });
            } catch {
                // Sin acceso al historial el origen vale para esta pantalla, pero no sobrevive a una recarga.
            }
        }
    }
}
