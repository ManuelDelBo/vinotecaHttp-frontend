import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { CatalogOriginService, ORIGIN_STATE_KEY, parseCatalogOrigin } from './catalog-origin';

@Component({ template: '' })
class Blank {}

describe('parseCatalogOrigin', () => {
    let router: Router;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        router = TestBed.inject(Router);
    });

    it('accepts the three public listings, with their state in the query', () => {
        expect(parseCatalogOrigin('/products', router)).toEqual({ kind: 'catalog', url: '/products' });
        expect(parseCatalogOrigin('/products?name=malbec&sort=price-asc&page=2', router)?.kind).toBe('catalog');
        expect(parseCatalogOrigin('/offers?type=2x1', router)).toEqual({ kind: 'offers', url: '/offers?type=2x1' });
        expect(parseCatalogOrigin('/campaigns/black-friday?brandId=b1', router)).toEqual({
            kind: 'campaign', url: '/campaigns/black-friday?brandId=b1', slug: 'black-friday'
        });
    });

    it.each([
        null, undefined, 42, {}, '', 'products', '//evil.com/products', 'https://evil.com/products', 'javascript:alert(1)', '/\\evil.com',
        '/products/p1', '/products/new', '/management/products', '/campaigns', '/campaigns/a/b', '/campaigns/%20', '/login', '/cart',
        '/offers(aux:x)', '/products\n', `/products?${'a'.repeat(3000)}`
    ])('rejects %j', raw => {
        expect(parseCatalogOrigin(raw, router)).toBeNull();
    });
});

describe('CatalogOriginService', () => {
    let router: Router;
    let location: Location;
    let service: CatalogOriginService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideRouter([
                { path: 'products', component: Blank },
                { path: 'products/:id', component: Blank },
                { path: 'offers', component: Blank },
                { path: 'campaigns/:slug', component: Blank },
                { path: 'management/products', component: Blank },
                { path: 'management/products/:id', component: Blank },
                { path: '', component: Blank }
            ])]
        });
        router = TestBed.inject(Router);
        location = TestBed.inject(Location);
        service = TestBed.inject(CatalogOriginService);
        router.initialNavigation();
    });

    const go = async (url: string) => {
        await router.navigateByUrl(url);
    };

    it('remembers the products list, with its state, when the detail is opened from it', async () => {
        await go('/products?name=malbec&sort=price-asc&page=2');
        await go('/products/p1');

        expect(service.origin()).toEqual({ kind: 'catalog', url: '/products?name=malbec&sort=price-asc&page=2' });
        expect((location.getState() as Record<string, unknown>)[ORIGIN_STATE_KEY]).toBe('/products?name=malbec&sort=price-asc&page=2');
    });

    it('remembers the offers list with its filters', async () => {
        await go('/offers?type=2x1&brandId=b1');
        await go('/products/p1');

        expect(service.origin()).toEqual({ kind: 'offers', url: '/offers?type=2x1&brandId=b1' });
    });

    it('remembers the campaign with its filters and sort', async () => {
        await go('/campaigns/black-friday?sort=price-desc&categoryId=c1');
        await go('/products/p1');

        expect(service.origin()).toEqual({ kind: 'campaign', url: '/campaigns/black-friday?sort=price-desc&categoryId=c1', slug: 'black-friday' });
    });

    it('has no origin when the detail is entered directly', async () => {
        await go('/products/p1');

        expect(service.origin()).toBeNull();
    });

    it('has no origin when the detail is opened from the home or from another page that is not a listing', async () => {
        await go('/');
        await go('/products/p1');

        expect(service.origin()).toBeNull();
    });

    it('never takes the management as an origin', async () => {
        await go('/management/products?name=x');
        await go('/products/p1');

        expect(service.origin()).toBeNull();
    });

    it('keeps the origin when going from a product to another one', async () => {
        await go('/offers');
        await go('/products/p1');
        await go('/products/p2');

        expect(service.origin()).toEqual({ kind: 'offers', url: '/offers' });
    });

    it('forgets the origin when leaving the detail', async () => {
        await go('/offers');
        await go('/products/p1');
        await go('/cart-nowhere').catch(() => undefined);
        await go('/');
        await go('/products/p2');

        expect(service.origin()).toBeNull();
    });

    it('recovers the origin from the history entry on back and forward, and does not mix it with the previous page', async () => {
        await go('/offers?type=2x1');
        await go('/products/p1');
        await go('/products?name=otro');

        location.back();
        await new Promise(resolve => setTimeout(resolve, 30));
        expect(router.url).toBe('/products/p1');
        expect(service.origin()).toEqual({ kind: 'offers', url: '/offers?type=2x1' });

        location.forward();
        await new Promise(resolve => setTimeout(resolve, 30));
        expect(router.url).toBe('/products?name=otro');
        expect(service.origin()).toBeNull();

        location.back();
        await new Promise(resolve => setTimeout(resolve, 30));
        expect(service.origin()).toEqual({ kind: 'offers', url: '/offers?type=2x1' });
    });

    it('survives a reload: Angular restores the state of the entry in the first navigation, and a fresh service reads it', async () => {
        await go('/campaigns/black-friday?sort=price-asc');
        await go('/products/p1');
        const state = { ...(location.getState() as Record<string, unknown>) };

        expect(state[ORIGIN_STATE_KEY]).toBe('/campaigns/black-friday?sort=price-asc');

        // Recarga: otra instancia del servicio, sin memoria de la navegación anterior. El router de Angular repite la entrada con su
        // state propio (menos el id de navegación), que es de donde sale el origen.
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({ providers: [provideRouter([{ path: 'products/:id', component: Blank }])] });
        const reloaded = TestBed.inject(CatalogOriginService);
        const { navigationId, ...extra } = state;

        await TestBed.inject(Router).navigateByUrl('/products/p1', { replaceUrl: true, state: extra });

        expect(reloaded.origin()).toEqual({ kind: 'campaign', url: '/campaigns/black-friday?sort=price-asc', slug: 'black-friday' });
    });

    it('ignores a tampered state', async () => {
        await router.navigateByUrl('/products/p1', { state: { [ORIGIN_STATE_KEY]: 'https://evil.com' } });

        expect(service.origin()).toBeNull();

        await router.navigateByUrl('/products/p2', { state: { [ORIGIN_STATE_KEY]: '/products/p3' } });

        expect(service.origin()).toBeNull();
    });
});
