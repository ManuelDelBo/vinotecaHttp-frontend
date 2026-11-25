import { HttpClient } from '@angular/common/http';
import { computed, inject, Service, signal } from '@angular/core';
import { BehaviorSubject, catchError, map, Observable, of, tap, throwError } from 'rxjs';

import { Cart, CartItem, CartItemRequest, CartRequest } from '../models/cart';
import { API_URL } from '../config/api';

@Service()
export class CartService {

    private http: HttpClient = inject(HttpClient);
    private url = `${API_URL}/api/carts`;

    private cartSubject = new BehaviorSubject<Cart | null>(null);
    cart$ = this.cartSubject.asObservable();

    private readonly cartState = signal<Cart | null>(null);

    /** El carrito actual como señal (la misma información que `cartimport { HttpClient } from '@angular/common/http';
import { computed, inject, Service, signal } from '@angular/core';
import { BehaviorSubject, catchError, map, Observable, of, tap, throwError } from 'rxjs';

import { Cart, CartItem, CartItemRequest, CartRequest } from '../models/cart';
import { API_URL } from '../config/api';

@Service()
export class CartService {

    private http: HttpClient = inject(HttpClient);
    private url = `${API_URL}/api/carts`;

). */
    readonly cart = this.cartState.asReadonly();

    /**
     * Contador del header: TOTAL DE UNIDADES de todos los productos del carrito (la suma de las cantidades),
     * sin importar si hoy están disponibles. Es el único criterio de «cantidad de artículos» de la aplicación.
     */
    readonly unitCount = computed(() =>
        (this.cartState()?.cartItems ?? []).reduce((total, item) => total + item.quantity, 0));

    /** Cada vez que se limpia el estado local se descartan las lecturas que todavía estaban en camino. */
    private generation = 0;

    /** Único lugar donde cambia el carrito en memoria: mantiene `cartimport { HttpClient } from '@angular/common/http';
import { computed, inject, Service, signal } from '@angular/core';
import { BehaviorSubject, catchError, map, Observable, of, tap, throwError } from 'rxjs';

import { Cart, CartItem, CartItemRequest, CartRequest } from '../models/cart';
import { API_URL } from '../config/api';

@Service()
export class CartService {

    private http: HttpClient = inject(HttpClient);
    private url = `${API_URL}/api/carts`;

, `cart` y `unitCount` juntos. */
    private setCart(cart: Cart | null): void {
        this.cartState.set(cart);
        this.cartSubject.next(cart);
    }

    private mapCart(cart: any): Cart {
        const cartItems: CartItem[] = (cart.cartItems ?? []).map((item: any) => ({
            id: item.externalId,
            productVariantId: item.productVariantExternalId,
            productName: item.productName,
            variantAttribute: item.variantAttribute,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            available: item.available ?? true,
            availability: item.availability ?? 'AVAILABLE',
            availableStock: item.availableStock ?? 0
        }));

        return {
            id: cart.externalId,
            userId: cart.userExternalId,
            lastUpdated: cart.lastUpdated,
            totalAmount: cart.totalAmount,
            cartItems,
            purchasable: cart.purchasable ?? cartItems.length > 0
        };
    }

    getCart(): Observable<Cart> {
        return this.http.get<any>(this.url).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    /**
     * Recupera el carrito actual. Si el usuario todavía no tiene uno, retorna null.
     */
    getCartOrNull(): Observable<Cart | null> {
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
        const request: CartRequest = { items };

        return this.http.post<any>(this.url, request).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    /**
     * Agrega una variante al carrito, o suma unidades si ya estaba. El backend
     * valida solo esa variante: el resto del carrito no influye.
     */
    addItem(productVariantId: string, quantity: number): Observable<Cart> {
        const request: CartItemRequest = { productVariantId, quantity };

        return this.http.post<any>(`${this.url}/items`, request).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    updateItemQuantity(productVariantId: string, quantity: number): Observable<Cart> {
        return this.http.patch<any>(`${this.url}/items/${productVariantId}`, { quantity }).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    removeItem(productVariantId: string): Observable<Cart> {
        return this.http.delete<any>(`${this.url}/items/${productVariantId}`).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.setCart(cart))
        );
    }

    clearCart(): Observable<void> {
        return this.http.delete<void>(this.url).pipe(
            tap(() => this.setCart(null))
        );
    }

    /**
     * Relee el carrito de la cuenta para actualizar el contador (sin sesión o sin carrito, queda en cero).
     * Si el estado se limpia mientras la lectura está en camino (por ejemplo, se cierra la sesión), el
     * resultado tardío se descarta: nunca reaparece el carrito de la cuenta anterior.
     */
    refresh(): void {
        const generation = this.generation;

        this.http.get<any>(this.url).pipe(map(cart => this.mapCart(cart))).subscribe({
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
}
