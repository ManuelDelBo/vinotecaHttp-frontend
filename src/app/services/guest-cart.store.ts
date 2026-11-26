import { Injectable, computed, signal } from '@angular/core';
import { Subject } from 'rxjs';

import { GuestCartLine } from '../models/cart';

export const GUEST_CART_KEY = 'vinoteca.guestCart.v1';
/** Mismos límites que valida el backend (GuestCartService). */
export const GUEST_CART_MAX_LINES = 50;
export const GUEST_CART_MAX_QUANTITY = 999;

/**
 * Carrito de invitado: vive en `localStorage` (sobrevive a recargas y navegación, y se comparte entre pestañas
 * del mismo navegador). Guarda SOLO variante y cantidad: nunca precios, que siempre los calcula el backend.
 *
 * Lo guardado no es de fiar (puede estar dañado o editado a mano): al leerlo se descartan las líneas inválidas,
 * se suman las repetidas y se aplican los topes. Si el almacenamiento no está disponible, el carrito sigue
 * funcionando en memoria durante la visita.
 */
@Injectable({ providedIn: 'root' })
export class GuestCartStore {

    private readonly state = signal<GuestCartLine[]>(readLines());

    readonly lines = this.state.asReadonly();

    /** Total de unidades de todas las líneas: lo que muestra el contador del header. */
    readonly unitCount = computed(() => this.state().reduce((total, line) => total + line.quantity, 0));

    /** Cambios hechos por OTRA pestaña (evento `storage`). */
    readonly external$ = new Subject<void>();

    constructor() {
        if (typeof window !== 'undefined') {
            window.addEventListener('storage', event => {
                if (event.key === GUEST_CART_KEY || event.key === null) {
                    this.state.set(readLines());
                    this.external$.next();
                }
            });
        }
    }

    quantityOf(productVariantId: string): number {
        return this.state().find(line => line.productVariantId === productVariantId)?.quantity ?? 0;
    }

    /** Reemplaza todas las líneas (ya validadas por quien llama; igual se normalizan). */
    replaceAll(lines: GuestCartLine[]): void {
        const normalized = normalize(lines);
        this.state.set(normalized);
        write(normalized);
    }

    clear(): void {
        this.replaceAll([]);
    }
}

/** Lee y sanea lo guardado. Nunca lanza. */
function readLines(): GuestCartLine[] {
    try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(GUEST_CART_KEY) : null;

        if (!raw) {
            return [];
        }

        const parsed = JSON.parse(raw);

        return Array.isArray(parsed) ? normalize(parsed) : [];
    } catch {
        return [];
    }
}

function write(lines: GuestCartLine[]): void {
    try {
        if (lines.length === 0) {
            localStorage.removeItem(GUEST_CART_KEY);
        } else {
            localStorage.setItem(GUEST_CART_KEY, JSON.stringify(lines));
        }
    } catch {
        // Sin almacenamiento: el carrito queda solo en memoria.
    }
}

/** Descarta lo inválido, suma las líneas repetidas y aplica los topes de líneas y de cantidad. */
export function normalize(input: unknown[]): GuestCartLine[] {
    const byVariant = new Map<string, number>();

    for (const entry of input) {
        const line = entry as Partial<GuestCartLine> | null;
        const id = typeof line?.productVariantId === 'string' ? line.productVariantId.trim() : '';
        const quantity = line?.quantity;

        if (!id || id.length > 64 || typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1) {
            continue;
        }

        if (!byVariant.has(id) && byVariant.size >= GUEST_CART_MAX_LINES) {
            continue;
        }

        byVariant.set(id, Math.min((byVariant.get(id) ?? 0) + quantity, GUEST_CART_MAX_QUANTITY));
    }

    return [...byVariant.entries()].map(([productVariantId, quantity]) => ({ productVariantId, quantity }));
}
