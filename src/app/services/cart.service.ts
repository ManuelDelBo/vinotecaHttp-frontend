import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { BehaviorSubject, catchError, map, Observable, of, tap, throwError } from 'rxjs';

import { Cart, CartItem, CartItemRequest, CartRequest } from '../models/cart';
import { API_URL } from '../config/api';

@Service()
export class CartService {

    private http: HttpClient = inject(HttpClient);
    private url = `${API_URL}/api/carts`;

    private cartSubject = new BehaviorSubject<Cart | null>(null);
    cart$ = this.cartSubject.asObservable();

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
            tap(cart => this.cartSubject.next(cart))
        );
    }

    /**
     * Recupera el carrito actual. Si el usuario todavía no tiene uno, retorna null.
     */
    getCartOrNull(): Observable<Cart | null> {
        return this.getCart().pipe(
            catchError(error => {
                if (error?.status === 404) {
                    this.cartSubject.next(null);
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
            tap(cart => this.cartSubject.next(cart))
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
            tap(cart => this.cartSubject.next(cart))
        );
    }

    updateItemQuantity(productVariantId: string, quantity: number): Observable<Cart> {
        return this.http.patch<any>(`${this.url}/items/${productVariantId}`, { quantity }).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.cartSubject.next(cart))
        );
    }

    removeItem(productVariantId: string): Observable<Cart> {
        return this.http.delete<any>(`${this.url}/items/${productVariantId}`).pipe(
            map(cart => this.mapCart(cart)),
            tap(cart => this.cartSubject.next(cart))
        );
    }

    clearCart(): Observable<void> {
        return this.http.delete<void>(this.url).pipe(
            tap(() => this.cartSubject.next(null))
        );
    }

    clearLocalState(): void {
        this.cartSubject.next(null);
    }
}
