import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Cart } from '../models/cart';
import { AuthService } from './auth.service';
import { CartService } from './cart.service';
import { GUEST_CART_KEY, GuestCartStore } from './guest-cart.store';

describe('CartService as a guest (VHT-46)', () => {
    const previewUrl = 'http://localhost:8081/api/carts/guest/preview';

    let service: CartService;
    let store: GuestCartStore;
    let http: HttpTestingController;
    let session: { loggedIn: boolean; roles: string[] };

    const item = (id: string, quantity: number, extra: Record<string, unknown> = {}) => ({
        productVariantExternalId: id,
        productName: `Vino ${id}`,
        variantAttribute: '750 ml',
        quantity,
        unitPrice: 100,
        available: true,
        availability: 'AVAILABLE',
        availableStock: 10,
        ...extra
    });

    const preview = (items: any[], unknown: string[] = []) => ({
        cart: {
            cartItems: items,
            totalAmount: items.filter(i => i.available).reduce((sum, i) => sum + i.unitPrice * i.quantity, 0),
            purchasable: items.length > 0 && items.every(i => i.available)
        },
        unknownVariantIds: unknown
    });

    const setup = () => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                {
                    provide: AuthService,
                    useValue: {
                        isLoggedIn: () => session.loggedIn,
                        hasRole: (role: string) => session.roles.includes(role)
                    }
                }
            ]
        });

        service = TestBed.inject(CartService);
        store = TestBed.inject(GuestCartStore);
        http = TestBed.inject(HttpTestingController);
    };

    beforeEach(() => {
        localStorage.clear();
        session = { loggedIn: false, roles: [] };
        setup();
    });

    afterEach(() => {
        http.verify();
        localStorage.clear();
    });

    it('adds a product without a session: previews it with the backend, then saves only variant and quantity', () => {
        let result: Cart | undefined;
        service.addItem('v1', 2).subscribe(cart => result = cart);

        const request = http.expectOne(previewUrl);
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({ items: [{ productVariantId: 'v1', quantity: 2 }] });
        // Nada se guarda hasta que el backend confirma que se puede comprar.
        expect(store.lines()).toEqual([]);

        request.flush(preview([item('v1', 2)]));

        expect(store.lines()).toEqual([{ productVariantId: 'v1', quantity: 2 }]);
        expect(JSON.parse(localStorage.getItem(GUEST_CART_KEY)!)).toEqual([{ productVariantId: 'v1', quantity: 2 }]);
        expect(result?.cartItems[0].productName).toBe('Vino v1');
        expect(result?.totalAmount).toBe(200);
        expect(service.cart()).toEqual(result!);
    });

    it('never calls the account endpoints as a guest', () => {
        service.addItem('v1', 1).subscribe();
        http.expectOne(previewUrl).flush(preview([item('v1', 1)]));

        service.updateItemQuantity('v1', 3).subscribe();
        http.expectOne(previewUrl).flush(preview([item('v1', 3)]));

        service.removeItem('v1').subscribe();
        service.clearCart().subscribe();
        service.refresh();

        http.verify();   // ninguna llamada a /api/carts, /items, /merge
    });

    it('sums the quantity when the same variant is added again', () => {
        service.addItem('v1', 2).subscribe();
        http.expectOne(previewUrl).flush(preview([item('v1', 2)]));

        service.addItem('v1', 3).subscribe();
        const request = http.expectOne(previewUrl);
        expect(request.request.body.items).toEqual([{ productVariantId: 'v1', quantity: 5 }]);
        request.flush(preview([item('v1', 5)]));

        expect(store.lines()).toEqual([{ productVariantId: 'v1', quantity: 5 }]);
    });

    it('does not save a product that cannot be bought (no stock) and explains why', () => {
        let error: any;
        service.addItem('v1', 5).subscribe({ error: e => error = e });

        http.expectOne(previewUrl).flush(preview([
            item('v1', 5, { available: false, availability: 'INSUFFICIENT_STOCK', availableStock: 2 })
        ]));

        expect(store.lines()).toEqual([]);
        expect(error.status).toBe(409);
        expect(error.error).toContain('No hay stock suficiente');
        expect(error.error).toContain('quedan 2');
    });

    it('rejects quantities above the limit without calling the backend', () => {
        let error: any;
        service.addItem('v1', 1000).subscribe({ error: e => error = e });

        expect(error.error).toContain('999');
        http.expectNone(previewUrl);
    });

    it('changes a quantity, and removes a line', () => {
        store.replaceAll([{ productVariantId: 'v1', quantity: 1 }, { productVariantId: 'v2', quantity: 1 }]);

        service.updateItemQuantity('v1', 4).subscribe();
        http.expectOne(previewUrl).flush(preview([item('v1', 4), item('v2', 1)]));
        expect(store.quantityOf('v1')).toBe(4);

        service.removeItem('v2').subscribe();
        http.expectOne(previewUrl).flush(preview([item('v1', 4)]));
        expect(store.lines()).toEqual([{ productVariantId: 'v1', quantity: 4 }]);
    });

    it('lowering the quantity of a line that stopped being available is always allowed', () => {
        store.replaceAll([{ productVariantId: 'v1', quantity: 5 }]);

        service.updateItemQuantity('v1', 3).subscribe();
        http.expectOne(previewUrl).flush(preview([
            item('v1', 3, { available: false, availability: 'INSUFFICIENT_STOCK', availableStock: 2 })
        ]));

        expect(store.quantityOf('v1')).toBe(3);
    });

    it('empties the cart and goes back to nothing', () => {
        store.replaceAll([{ productVariantId: 'v1', quantity: 1 }]);

        service.clearCart().subscribe();

        expect(store.lines()).toEqual([]);
        expect(service.cart()).toBeNull();
    });

    it('removing the last line leaves an empty cart without calling the backend', () => {
        store.replaceAll([{ productVariantId: 'v1', quantity: 1 }]);

        let result: Cart | undefined;
        service.removeItem('v1').subscribe(cart => result = cart);

        http.expectNone(previewUrl);
        expect(result?.cartItems).toEqual([]);
        expect(service.unitCount()).toBe(0);
    });

    it('shows a product that no longer exists as unavailable, so it can be removed', () => {
        store.replaceAll([{ productVariantId: 'v1', quantity: 2 }, { productVariantId: 'ghost', quantity: 1 }]);

        let result: Cart | null = null;
        service.getCartOrNull().subscribe(cart => result = cart);
        http.expectOne(previewUrl).flush(preview([item('v1', 2)], ['ghost']));

        const items = (result as Cart | null)!.cartItems;
        expect(items.map(i => i.productVariantId)).toEqual(['v1', 'ghost']);
        expect(items[1].available).toBe(false);
        expect(items[1].quantity).toBe(1);
        expect((result as Cart | null)!.purchasable).toBe(false);
    });

    describe('header counter', () => {
        it('comes straight from what is saved, without waiting for the network (reload)', () => {
            store.replaceAll([{ productVariantId: 'v1', quantity: 2 }, { productVariantId: 'v2', quantity: 3 }]);

            expect(service.mode()).toBe('guest');
            expect(service.unitCount()).toBe(5);
        });

        it('counts the units of every line, available or not', () => {
            service.addItem('v1', 2).subscribe();
            http.expectOne(previewUrl).flush(preview([item('v1', 2)]));
            expect(service.unitCount()).toBe(2);

            service.addItem('v2', 1).subscribe();
            http.expectOne(previewUrl).flush(preview([item('v1', 2), item('v2', 1)]));
            expect(service.unitCount()).toBe(3);
        });

        it('follows a change made in another tab', () => {
            store.replaceAll([{ productVariantId: 'v1', quantity: 1 }]);
            localStorage.setItem(GUEST_CART_KEY, JSON.stringify([{ productVariantId: 'v1', quantity: 7 }]));

            window.dispatchEvent(new StorageEvent('storage', { key: GUEST_CART_KEY }));

            expect(service.unitCount()).toBe(7);
            http.expectOne(previewUrl).flush(preview([item('v1', 7)]));
        });

        it('is zero for staff (they have no cart) and uses the account cart for customers', () => {
            session = { loggedIn: true, roles: ['ROLE_ADMIN'] };
            service.syncMode();
            expect(service.mode()).toBe('none');
            expect(service.unitCount()).toBe(0);

            session = { loggedIn: true, roles: ['ROLE_CUSTOMER'] };
            service.syncMode();
            expect(service.mode()).toBe('account');
            expect(service.unitCount()).toBe(0);
        });
    });

    it('uses the account endpoints, not the guest ones, once a customer has a session', () => {
        store.replaceAll([{ productVariantId: 'v1', quantity: 1 }]);
        session = { loggedIn: true, roles: ['ROLE_CUSTOMER'] };

        service.addItem('v2', 1).subscribe();

        const request = http.expectOne('http://localhost:8081/api/carts/items');
        expect(request.request.body).toEqual({ productVariantId: 'v2', quantity: 1 });
        request.flush({ cartItems: [] });
    });

    it('merges through POST /api/carts/merge and publishes the account cart', () => {
        session = { loggedIn: true, roles: ['ROLE_CUSTOMER'] };
        service.syncMode();

        let result: any;
        service.mergeGuestCart('t-1', 'COMBINE', 'FAIL', [{ productVariantId: 'v1', quantity: 2 }])
            .subscribe(r => result = r);

        const request = http.expectOne('http://localhost:8081/api/carts/merge');
        expect(request.request.body).toEqual({
            transferId: 't-1', strategy: 'COMBINE', onUnavailable: 'FAIL', items: [{ productVariantId: 'v1', quantity: 2 }]
        });

        request.flush({
            cart: { externalId: 'c1', userExternalId: 'u1', totalAmount: 200, purchasable: true, cartItems: [item('v1', 2)] },
            transferredLines: 1, skippedLines: 0, skipped: [], replayed: false
        });

        expect(result.transferredLines).toBe(1);
        expect(service.unitCount()).toBe(2);
    });
    it('the guest cart shows the same breakdown as the account cart (list price, promotion, discount and totals)', () => {
        let result: Cart | undefined;
        service.addItem('v1', 3).subscribe(cart => result = cart);

        http.expectOne(previewUrl).flush({
            cart: {
                cartItems: [item('v1', 3, {
                    unitPrice: 6666.67, originalUnitPrice: 10000, originalTotal: 30000, discountAmount: 10000, lineTotal: 20000,
                    priceSource: 'PROMOTION', promotionName: 'Fin de semana', promotionDetail: '2x1'
                })],
                totalAmount: 20000, itemsOriginalTotal: 30000, promotionsDiscountTotal: 10000, purchasable: true
            },
            unknownVariantIds: []
        });

        expect(result?.totalAmount).toBe(20000);
        expect(result?.itemsOriginalTotal).toBe(30000);
        expect(result?.promotionsDiscountTotal).toBe(10000);
        expect(result?.cartItems[0].lineTotal).toBe(20000);
        expect(result?.cartItems[0].promotionDetail).toBe('2x1');
    });

});
