import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Cart } from '../models/cart';
import { AuthService } from './auth.service';
import { CartService } from './cart.service';

describe('CartService', () => {
    const url = 'http://localhost:8081/api/carts';

    let service: CartService;
    let http: HttpTestingController;

    const backendCart = {
        externalId: 'cart-1',
        userExternalId: 'user-1',
        lastUpdated: '2026-01-10T12:00:00Z',
        totalAmount: 100,
        purchasable: false,
        cartItems: [
            {
                externalId: 'item-1',
                productVariantExternalId: 'variant-1',
                productName: 'Malbec',
                variantAttribute: '750 ml',
                quantity: 1,
                unitPrice: 100,
                available: true,
                availability: 'AVAILABLE',
                availableStock: 8
            },
            {
                externalId: 'item-2',
                productVariantExternalId: 'variant-2',
                productName: 'Cabernet',
                variantAttribute: '750 ml',
                quantity: 2,
                unitPrice: 200,
                available: false,
                availability: 'VARIANT_INACTIVE',
                availableStock: 0
            }
        ]
    };

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                // Sesion de cliente: el carrito es el de la cuenta (el de invitado se prueba en cart.service.guest.spec.ts).
                {
                    provide: AuthService,
                    useValue: { isLoggedIn: () => true, hasRole: (role: string) => role === 'ROLE_CUSTOMER' }
                }
            ]
        });

        service = TestBed.inject(CartService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
        http.verify();
    });

    it('adds a single item through the items endpoint without resending the cart', () => {
        let result: Cart | undefined;

        service.addItem('variant-1', 2).subscribe(cart => result = cart);

        const request = http.expectOne(`${url}/items`);
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({ productVariantId: 'variant-1', quantity: 2 });

        request.flush(backendCart);

        expect(result?.cartItems.length).toBe(2);
    });

    it('maps the availability information of each item and of the cart', () => {
        let result: Cart | undefined;

        service.getCart().subscribe(cart => result = cart);
        http.expectOne(url).flush(backendCart);

        expect(result?.purchasable).toBe(false);
        expect(result?.cartItems[0]).toEqual(expect.objectContaining({
            productVariantId: 'variant-1',
            available: true,
            availability: 'AVAILABLE',
            availableStock: 8
        }));
        expect(result?.cartItems[1]).toEqual(expect.objectContaining({
            productVariantId: 'variant-2',
            available: false,
            availability: 'VARIANT_INACTIVE',
            availableStock: 0
        }));
    });

    it('publishes the updated cart to the subscribers', () => {
        const seen: (Cart | null)[] = [];
        service.cart$.subscribe(cart => seen.push(cart));

        service.addItem('variant-1', 1).subscribe();
        http.expectOne(`${url}/items`).flush(backendCart);

        expect(seen.at(-1)?.id).toBe('cart-1');
    });

    describe('unit counter (header)', () => {
        it('starts at zero', () => {
            expect(service.unitCount()).toBe(0);
        });

        it('counts the total units of ALL the items, available or not', () => {
            service.getCart().subscribe();
            http.expectOne(url).flush(backendCart);

            // 1 unidad disponible + 2 unidades de una variante inactiva = 3.
            expect(service.unitCount()).toBe(3);
        });

        it('follows every cart operation: add, change quantity, remove and clear', () => {
            service.addItem('variant-1', 1).subscribe();
            http.expectOne(`${url}/items`).flush(backendCart);
            expect(service.unitCount()).toBe(3);

            service.updateItemQuantity('variant-1', 5).subscribe();
            http.expectOne(`${url}/items/variant-1`).flush({
                ...backendCart,
                cartItems: [{ ...backendCart.cartItems[0], quantity: 5 }, backendCart.cartItems[1]]
            });
            expect(service.unitCount()).toBe(7);

            service.removeItem('variant-2').subscribe();
            http.expectOne(`${url}/items/variant-2`).flush({
                ...backendCart,
                cartItems: [{ ...backendCart.cartItems[0], quantity: 5 }]
            });
            expect(service.unitCount()).toBe(5);

            service.clearCart().subscribe();
            http.expectOne(url).flush(null);
            expect(service.unitCount()).toBe(0);
        });

        it('stays in sync with cart$ and the cart signal', () => {
            const seen: (Cart | null)[] = [];
            service.cart$.subscribe(cart => seen.push(cart));

            service.addItem('variant-1', 1).subscribe();
            http.expectOne(`${url}/items`).flush(backendCart);

            expect(service.cart()?.id).toBe('cart-1');
            expect(seen.at(-1)?.id).toBe('cart-1');
        });

        it('goes back to zero when the account has no cart yet (404)', () => {
            service.getCartOrNull().subscribe();
            http.expectOne(url).flush({}, { status: 404, statusText: 'Not Found' });

            expect(service.unitCount()).toBe(0);
            expect(service.cart()).toBeNull();
        });
    });

    describe('refresh and session cleanup', () => {
        it('refresh() reads the account cart and updates the counter', () => {
            service.refresh();
            http.expectOne(url).flush(backendCart);

            expect(service.unitCount()).toBe(3);
        });

        it('refresh() leaves the counter at zero when there is no cart (404)', () => {
            service.refresh();
            http.expectOne(url).flush({}, { status: 404, statusText: 'Not Found' });

            expect(service.unitCount()).toBe(0);
        });

        it('keeps what it had when the refresh fails for another reason', () => {
            service.addItem('variant-1', 1).subscribe();
            http.expectOne(`${url}/items`).flush(backendCart);

            service.refresh();
            http.expectOne(url).flush({}, { status: 500, statusText: 'Server Error' });

            expect(service.unitCount()).toBe(3);
        });

        it('clearLocalState() forgets the cart completely (logout)', () => {
            const seen: (Cart | null)[] = [];
            service.cart$.subscribe(cart => seen.push(cart));
            service.addItem('variant-1', 1).subscribe();
            http.expectOne(`${url}/items`).flush(backendCart);

            service.clearLocalState();

            expect(service.unitCount()).toBe(0);
            expect(service.cart()).toBeNull();
            expect(seen.at(-1)).toBeNull();
        });

        it('discards a late refresh that arrives after the session was cleared (never shows another account)', () => {
            service.refresh();
            const pending = http.expectOne(url);

            service.clearLocalState();      // cierre de sesion mientras la lectura estaba en camino
            pending.flush(backendCart);     // llega tarde: es el carrito de la cuenta anterior

            expect(service.unitCount()).toBe(0);
            expect(service.cart()).toBeNull();
        });
    });
    it('maps the price breakdown of each line and of the cart (what the backend calculated, nothing recalculated)', () => {
        let result: Cart | undefined;
        service.getCart().subscribe(cart => result = cart);

        http.expectOne(url).flush({
            ...backendCart,
            totalAmount: 20000,
            itemsOriginalTotal: 30000,
            promotionsDiscountTotal: 10000,
            cartItems: [{
                externalId: 'item-1', productVariantExternalId: 'variant-1', productName: 'Malbec', variantAttribute: '750 ml',
                quantity: 3, unitPrice: 6666.67, available: true, availability: 'AVAILABLE', availableStock: 8,
                originalUnitPrice: 10000, originalTotal: 30000, discountAmount: 10000, lineTotal: 20000,
                priceSource: 'PROMOTION', promotionName: 'Fin de semana', promotionDetail: '2x1'
            }]
        });

        expect(result?.itemsOriginalTotal).toBe(30000);
        expect(result?.promotionsDiscountTotal).toBe(10000);
        expect(result?.cartItems[0]).toMatchObject({
            originalUnitPrice: 10000, originalTotal: 30000, discountAmount: 10000, lineTotal: 20000,
            priceSource: 'PROMOTION', promotionName: 'Fin de semana', promotionDetail: '2x1'
        });
    });

    it('an item without breakdown (older response) maps the breakdown as null', () => {
        let result: Cart | undefined;
        service.getCart().subscribe(cart => result = cart);

        http.expectOne(url).flush(backendCart);

        expect(result?.itemsOriginalTotal).toBeNull();
        expect(result?.cartItems[0].originalUnitPrice).toBeNull();
        expect(result?.cartItems[0].lineTotal).toBeNull();
        expect(result?.cartItems[0].priceSource).toBeNull();
    });

});
