import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Cart } from '../models/cart';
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
            providers: [provideHttpClient(), provideHttpClientTesting()]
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
});
