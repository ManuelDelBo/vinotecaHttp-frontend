import { HttpClient } from '@angular/common/http';
import { computed, inject, Service, signal } from '@angular/core';
import { BehaviorSubject, catchError, map, Observable, of, tap, throwError } from 'rxjs';

import {
    Cart, CartItem, CartItemAvailability, CartItemRequest, CartMergeResult, CartMergeStrategy, CartRequest,
    CartTransferProblem, GuestCartLine, PriceSource, UnavailablePolicy
} from '../models/cart';
import { API_URL } from '../config/api';
import { AuthService } from './auth.service';
import { GUEST_CART_MAX_LINES, GUEST_CART_MAX_QUANTITY, GuestCartStore } from './guest-cart.store';

/**
 * Cómo responde el backend: el identificador llega como `externalId` y se traduce a `id` solo acá (`mapCart`).
 * Los campos opcionales pueden faltar en respuestas antiguas o parciales.
 */
interface CartItemResponse {
    externalId?: string;
    productVariantExternalId: string;
    productName: string;
    variantAttribute: string;
    quantity: number;
    unitPrice: number;
    originalUnitPrice?: number | null;
    originalTotal?: number | null;
    discountAmount?: number | null;
    lineTotal?: number | null;
    priceSource?: PriceSource | null;
    promotionName?: string | null;
    promotionDetail?: string | null;
    available?: boolean;
    availability?: CartItemAvailability;
    availableStock?: number;
}

interface CartResponse {
    externalId: string;
    userExternalId: string;
    lastUpdated: string;
    totalAmount: number;
    itemsOriginalTotal?: number | null;
    promotionsDiscountTotal?: number | null;
    cartItems?: CartItemResponse[] | null;
    purchasable?: boolean;
}

interface CartMergeResponse {
    cart: CartResponse;
    transferredLines?: number;
    skippedLines?: number;
    skipped?: CartTransferProblem[];
    replayed?: boolean;
}

/** Quién es el dueño del carrito que se está mostrando: una cuenta de cliente, un invitado o nadie (personal). */
export type CartMode = 'account' | 'guest' | 'none';

/**
 * Carrito de la aplicación, con una única interfaz para clientes e invitados:
 *
 *  - Cliente con sesión: el carrito vive en su cuenta (API `/api/carts`).
 *  - Invitado (sin sesión): las líneas viven en `GuestCartStore` (navegador) y los precios y la disponibilidad se
 *    calculan con la vista previa pública del backend. Las mismas operaciones (agregar, cambiar, quitar, vaciar)
 *    funcionan igual, así el header, el contador, el aviso y la página del carrito no distinguen el caso.
 */
@Service()
export class CartService {

    private http: HttpClient = inject(HttpClient);
    private auth = inject(AuthService);
    private guestStore = inject(GuestCartStore);
    private url = `${API_URL}/api/carts`;

    private cartSubject = new BehaviorSubject<Cart | null>(null);
    cart$ = this.cartSubject.asObservable();

    private readonly cartState = signal<Cart | null>(null);

    private readonly modeState = signal<CartMode>(this.currentMode());

    /** Quién es el dueño del carrito actual. Se actualiza con la sesión (ver `CartSessionSync`). */
    readonly mode = this.modeState.asReadonly();

    /** El carrito actual como señal (la misma información que `cart$`). */
    readonly cart = this.cartState.asReadonly();

    /**
     * Contador del header: TOTAL DE UNIDADES de todos los productos del carrito (la suma de las cantidades),
     * sin importar si hoy están disponibles. Es el único criterio de «cantidad de artículos» de la aplicación.
     * Para el invitado sale directamente de lo guardado en el navegador, sin esperar a la red.
     */
    readonly unitCount = computed(() => {
        switch (this.modeState()) {
            case 'guest':
                return this.guestStore.unitCount();
            case 'account':
                return (this.cartState()?.cartItems ?? []).reduce((total, item) => total + item.quantity, 0);
            default:
                return 0;
        }
    });

    /** Cada vez que se limpia el estado local se descartan las lecturas que todavía estaban en camino. */
    private generation = 0;

    constructor() {
        // Otra pestaña cambió el carrito de invitado: se relee para que esta muestre lo mismo.
        this.guestStore.external$.subscribe(() => {
            if (this.syncMode() === 'guest') {
                this.refresh();
            }
        });
    }

    private currentMode(): CartMode {
        if (!this.auth.isLoggedIn()) {
            return 'guest';
        }

        return this.auth.hasRole('ROLE_CUSTOMER') ? 'account' : 'none';
    }

    /** Alinea el modo con la sesión actual y lo devuelve. */
    syncMode(): CartMode {
        const mode = this.currentMode();

        if (mode !== this.modeState()) {
            this.modeState.set(mode);
        }

        return mode;
    }

    /** Único lugar donde cambia el carrito en memoria: mantiene `cart$`, `cart` y `unitCount` juntos. */
    private setCart(cart: Cart | null): void {
        this.cartState.set(cart);
        this.cartSubject.next(cart);
    }

    private mapCart(cart: CartResponse): Cart {
        const cartItems: CartItem[] = (cart.cartItems ?? []).map((item): CartItem => ({
            id: item.externalId ?? item.productVariantExternalId,
            productVariantId: item.productVariantExternalId,
            productName: item.productName,
            variantAttribute: item.variantAttribute,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            originalUnitPrice: item.originalUnitPrice ?? null,
            originalTotal: item.originalTotal ?? null,
            discountAmount: item.discountAmount ?? null,
            lineTotal: item.lineTotal ?? null,
            priceSource: item.priceSource ?? null,
            promotionName: item.promotionName ?? null,
            promotionDetail: item.promotionDetail ?? null,
            available: item.available ?? true,
            availability: item.availability ?? 'AVAILABLE',
            availableStock: item.availableStock ?? 0
        }));

        return {
            id: cart.externalId,
            userId: cart.userExternalId,
            lastUpdated: cart.lastUpdated,
            totalAmount: cart.totalAmount,
            itemsOriginalTotal: cart.itemsOriginalTotal ?? null,
            promotionsDiscountTotal: cart.promotionsDiscountTotal ?? null,
            cartItems,
            purchasable: cart.purchasable ?? cartItems.length > 0
        };
    }

    private isGuest(): boolean {
        return this.syncMode() === 'guest';
    }

    getCart(): Observable<Cart> {
        if (this.isGuest()) {
            return this.guestCart();
        }

        return this.http.get<CartResponse>(this.url).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    /**
     * Recupera el carrito actual. Si el usuario todavía no tiene uno (o el invitado no tiene productos), retorna null.
     */
    getCartOrNull(): Observable<Cart | null> {
        if (this.isGuest()) {
            if (this.guestStore.lines().length === 0) {
                this.setCart(null);
                return of(null);
            }

            return this.guestCart();
        }

        return this.getCart().pipe(
            catchError(error => {
                if (error?.status === 404) {
                    this.setCart(null);
                    return of(null);
                }

                return throwError(() => error);
            })
        );
    }

    createOrUpdateCart(items: CartItemRequest[]): Observable<Cart> {
        if (this.syncMode() === 'none') {
            return throwError(() => new Error('Este perfil no puede usar el carrito.'));
        }

        const request: CartRequest = { items };

        return this.http.post<CartResponse>(this.url, request).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    /**
     * Agrega una variante al carrito, o suma unidades si ya estaba. El backend
     * valida solo esa variante: el resto del carrito no influye.
     */
    addItem(productVariantId: string, quantity: number): Observable<Cart> {
        if (this.syncMode() === 'none') {
            return throwError(() => new Error('Este perfil no puede usar el carrito.'));
        }

        if (this.isGuest()) {
            return this.guestAdd(productVariantId, quantity);
        }

        const request: CartItemRequest = { productVariantId, quantity };

        return this.http.post<CartResponse>(`${this.url}/items`, request).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    updateItemQuantity(productVariantId: string, quantity: number): Observable<Cart> {
        if (this.isGuest()) {
            return this.guestUpdate(productVariantId, quantity);
        }

        return this.http.patch<CartResponse>(`${this.url}/items/${productVariantId}`, { quantity }).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    removeItem(productVariantId: string): Observable<Cart> {
        if (this.isGuest()) {
            return this.guestRemove(productVariantId);
        }

        return this.http.delete<CartResponse>(`${this.url}/items/${productVariantId}`).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    clearCart(): Observable<void> {
        if (this.isGuest()) {
            this.guestStore.clear();
            this.setCart(null);
            return of(undefined);
        }

        return this.http.delete<void>(this.url).pipe(
            tap(() => this.setCart(null))
        );
    }

    /**
     * Relee el carrito para actualizar el contador. Sin sesión, recalcula el de invitado; con sesión de cliente,
     * el de la cuenta (sin carrito, queda en cero). Si el estado se limpia mientras la lectura está en camino
     * (por ejemplo, se cierra la sesión), el resultado tardío se descarta: nunca reaparece el carrito de la
     * cuenta anterior.
     */
    refresh(): void {
        const generation = this.generation;

        if (this.isGuest()) {
            const lines = this.guestStore.lines();

            if (lines.length === 0) {
                this.setCart(null);
                return;
            }

            this.previewGuest(lines).subscribe({
                next: cart => {
                    if (generation === this.generation && this.modeState() === 'guest') {
                        this.setCart(cart);
                    }
                },
                // Sin red: se conserva lo que había; el contador sale de lo guardado y no se pierde.
                error: () => undefined
            });
            return;
        }

        this.http.get<CartResponse>(this.url).pipe(map(cart => this.mapCart(cart))).subscribe({
            next: cart => {
                if (generation === this.generation) {
                    this.setCart(cart);
                }
            },
            error: error => {
                // 404: la cuenta todavía no tiene carrito. Otros errores: se conserva lo que había.
                if (generation === this.generation && error?.status === 404) {
                    this.setCart(null);
                }
            }
        });
    }

    /** Olvida por completo el carrito en memoria (cierre de sesión, sesión vencida, pedido confirmado). */
    clearLocalState(): void {
        this.generation++;
        this.setCart(null);
    }

    // ---------------------------------------------------------------------------
    // Transferencia del carrito de invitado a la cuenta (la orquesta GuestCartTransfer)
    // ---------------------------------------------------------------------------

    /** Lee el carrito de la cuenta SIN pasar por el modo (para decidir qué hacer con el de invitado). */
    fetchAccountCart(): Observable<Cart | null> {
        return this.http.get<CartResponse>(this.url).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart)),
            catchError(error => {
                if (error?.status === 404) {
                    this.setCart(null);
                    return of(null);
                }

                return throwError(() => error);
            })
        );
    }

    /** Vista previa pública: precios y disponibilidad actuales de estas líneas. No guarda nada. */
    previewGuest(lines: GuestCartLine[]): Observable<Cart> {
        return this.http.post<{ cart?: CartResponse }>(`${this.url}/guest/preview`, { items: lines }).pipe(
            map(response => this.mapPreview(response, lines))
        );
    }

    /** POST /api/carts/merge. El llamador decide `transferId` (idempotencia), estrategia y política. */
    mergeGuestCart(
        transferId: string,
        strategy: CartMergeStrategy,
        onUnavailable: UnavailablePolicy,
        items: GuestCartLine[]
    ): Observable<CartMergeResult> {
        return this.http.post<CartMergeResponse>(`${this.url}/merge`, { transferId, strategy, onUnavailable, items }).pipe(
            map(response => ({
                cart: this.mapCart(response.cart),
                transferredLines: response.transferredLines ?? 0,
                skippedLines: response.skippedLines ?? 0,
                skipped: response.skipped ?? [],
                replayed: response.replayed === true
            })),
            tap(result => this.setCart(result.cart.cartItems.length > 0 ? result.cart : null))
        );
    }

    // ---------------------------------------------------------------------------
    // Carrito de invitado
    // ---------------------------------------------------------------------------

    private guestCart(): Observable<Cart> {
        return this.previewGuest(this.guestStore.lines()).pipe(
            tap(cart => this.setCart(cart))
        );
    }

    private mapPreview(response: { cart?: CartResponse }, lines: GuestCartLine[]): Cart {
        const mapped = this.mapCart(response.cart ?? ({} as CartResponse));
        const known = new Map(mapped.cartItems.map(item => [item.productVariantId, item]));

        // Mismo orden que las líneas guardadas. Una variante que ya no existe se muestra como no disponible
        // (para poder quitarla) en lugar de desaparecer sin avisar.
        const cartItems = lines.map(line => known.get(line.productVariantId) ?? ({
            id: line.productVariantId,
            productVariantId: line.productVariantId,
            productName: 'Producto no disponible',
            variantAttribute: '',
            quantity: line.quantity,
            unitPrice: 0,
            available: false,
            availability: 'VARIANT_INACTIVE',
            availableStock: 0
        } as CartItem));

        return {
            id: 'guest',
            userId: '',
            lastUpdated: new Date().toISOString(),
            totalAmount: mapped.totalAmount ?? 0,
            itemsOriginalTotal: mapped.itemsOriginalTotal ?? null,
            promotionsDiscountTotal: mapped.promotionsDiscountTotal ?? null,
            cartItems,
            purchasable: cartItems.length > 0 && cartItems.every(item => item.available)
        };
    }

    /** Rechazo con la misma forma que un error HTTP del backend, para que las pantallas lo muestren igual. */
    private rejection(message: string): Observable<never> {
        return throwError(() => ({ status: 409, error: message }));
    }

    private lineLabel(item: CartItem): string {
        return `"${item.variantAttribute ? `${item.productName} - ${item.variantAttribute}` : item.productName}"`;
    }

    /** Mensajes equivalentes a los del backend para el carrito de la cuenta. */
    private unavailableMessage(item: CartItem): string {
        const label = this.lineLabel(item);

        switch (item.availability) {
            case 'OUT_OF_STOCK':
                return `${label} no tiene stock disponible.`;
            case 'INSUFFICIENT_STOCK':
                return `No hay stock suficiente de ${label}: la cantidad solicitada es ${item.quantity} y `
                    + `quedan ${item.availableStock}.`;
            default:
                return `${label} ya no está disponible para la venta.`;
        }
    }

    /**
     * Guarda las líneas nuevas SOLO si la variante tocada se puede comprar con esa cantidad (misma regla que la
     * cuenta). El resto de las líneas no bloquea: una variante que se deshabilitó no impide modificar las demás.
     */
    private commitGuest(next: GuestCartLine[], touchedId: string | null): Observable<Cart> {
        return this.previewGuest(next).pipe(
            map(cart => {
                const touched = touchedId ? cart.cartItems.find(item => item.productVariantId === touchedId) : null;

                if (touched && !touched.available) {
                    throw { status: 409, error: this.unavailableMessage(touched) };
                }

                this.guestStore.replaceAll(next);
                this.setCart(next.length > 0 ? cart : null);

                return cart;
            })
        );
    }

    private guestAdd(productVariantId: string, quantity: number): Observable<Cart> {
        const lines = this.guestStore.lines();
        const current = lines.find(line => line.productVariantId === productVariantId);
        const total = (current?.quantity ?? 0) + quantity;

        if (!Number.isInteger(quantity) || quantity < 1) {
            return throwError(() => ({ status: 400, error: 'La cantidad mínima es 1.' }));
        }

        if (total > GUEST_CART_MAX_QUANTITY) {
            return this.rejection(`La cantidad máxima por producto es ${GUEST_CART_MAX_QUANTITY}.`);
        }

        if (!current && lines.length >= GUEST_CART_MAX_LINES) {
            return this.rejection(`El carrito no puede tener más de ${GUEST_CART_MAX_LINES} productos distintos.`);
        }

        const next = current
            ? lines.map(line => line.productVariantId === productVariantId ? { ...line, quantity: total } : line)
            : [...lines, { productVariantId, quantity: total }];

        return this.commitGuest(next, productVariantId);
    }

    private guestUpdate(productVariantId: string, quantity: number): Observable<Cart> {
        const lines = this.guestStore.lines();
        const current = lines.find(line => line.productVariantId === productVariantId);

        if (!current) {
            return throwError(() => ({ status: 404, error: 'El producto no está en el carrito.' }));
        }

        if (!Number.isInteger(quantity) || quantity < 1) {
            return throwError(() => ({ status: 400, error: 'La cantidad mínima es 1.' }));
        }

        if (quantity > GUEST_CART_MAX_QUANTITY) {
            return this.rejection(`La cantidad máxima por producto es ${GUEST_CART_MAX_QUANTITY}.`);
        }

        const next = lines.map(line => line.productVariantId === productVariantId ? { ...line, quantity } : line);

        // Como en la cuenta: solo se revalida si se piden MÁS unidades.
        return this.commitGuest(next, quantity > current.quantity ? productVariantId : null);
    }

    private guestRemove(productVariantId: string): Observable<Cart> {
        const next = this.guestStore.lines().filter(line => line.productVariantId !== productVariantId);

        if (next.length === 0) {
            this.guestStore.clear();
            this.setCart(null);

            return of(this.mapPreview({}, []));
        }

        return this.commitGuest(next, null);
    }
}
