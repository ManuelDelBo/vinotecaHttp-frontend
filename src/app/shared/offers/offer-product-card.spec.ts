import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { OfferProductCard } from './offer-product-card';
import { OfferProduct, OfferVariantView } from './offer-products';

const view = (overrides: Partial<OfferVariantView> = {}): OfferVariantView => ({
    variantId: 'v1', attribute: '750 ml', price: 10000, quantity: 1, originalTotal: 10000, finalTotal: 8000,
    hasSaving: true, percent: 20, badge: '20% OFF', kind: 'percent', campaignSlug: null, ...overrides
});

const product = (overrides: Partial<OfferProduct> = {}): OfferProduct => ({
    productId: 'p1', name: 'Malbec Reserva', variants: [view()], badge: '20% OFF', imageUrl: 'http://localhost:8080/uploads/products/m.jpg', ...overrides
});

describe('OfferProductCard', () => {
    let fixture: ComponentFixture<OfferProductCard>;

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');

    const create = async (value: OfferProduct) => {
        await TestBed.configureTestingModule({ imports: [OfferProductCard], providers: [provideRouter([])] }).compileComponents();

        fixture = TestBed.createComponent(OfferProductCard);
        fixture.componentRef.setInput('product', value);
        fixture.detectChanges();
    };

    it('shows image, name, presentation, original price crossed, promotional price and the benefit badge', async () => {
        await create(product());

        expect(root().querySelector('img')?.getAttribute('src')).toBe('http://localhost:8080/uploads/products/m.jpg');
        expect(root().querySelector('img')?.getAttribute('alt')).toBe('Malbec Reserva');
        expect(root().querySelector('h3')?.textContent).toContain('Malbec Reserva');
        expect(root().querySelector('.attribute')?.textContent).toBe('750 ml');
        expect(root().querySelector('del.before')?.textContent).toContain('$10.000');
        expect(root().querySelector('.now')?.textContent).toContain('$8.000');
        expect(root().querySelector('[data-testid="badge"]')?.textContent).toBe('20% OFF');
    });

    it('links to the detail of the product with a single link covering the card', async () => {
        await create(product());

        expect(root().querySelectorAll('a')).toHaveLength(1);
        expect(root().querySelector('a')?.getAttribute('href')).toBe('/products/p1');
    });

    it('uses a placeholder when there is no image or it fails to load', async () => {
        await create(product({ imageUrl: null }));
        expect(root().querySelector('[data-testid="image-placeholder"]')).not.toBeNull();
        expect(root().querySelector('img')).toBeNull();

        TestBed.resetTestingModule();
        await create(product());
        root().querySelector('img')!.dispatchEvent(new Event('error'));
        fixture.detectChanges();

        expect(root().querySelector('[data-testid="image-placeholder"]')).not.toBeNull();
        expect(root().querySelector('[data-testid="badge"]')?.textContent).toBe('20% OFF');
    });

    it('shows only the list price, without strike-through, when the backend informs no saving', async () => {
        await create(product({ variants: [view({ hasSaving: false, finalTotal: 10000, percent: null })] }));

        expect(root().querySelector('del')).toBeNull();
        expect(text()).toContain('$10.000');
    });

    it('shows the quantity of the preview for a pack promotion', async () => {
        await create(product({ badge: '2x1', variants: [view({ quantity: 2, originalTotal: 20000, finalTotal: 10000, badge: '2x1', percent: 50 })] }));

        expect(text()).toContain('Llevando 2');
        expect(text()).toContain('$20.000');
        expect(text()).toContain('$10.000');
    });

    it('lists every promoted presentation when there are several, each with its prices', async () => {
        await create(product({ variants: [view(), view({ variantId: 'v2', attribute: '1 L', originalTotal: 15000, finalTotal: 12000 })] }));

        const rows = Array.from(root().querySelectorAll('.presentations li')).map(row => (row.textContent ?? '').replace(/\s+/g, ' '));

        expect(rows).toHaveLength(2);
        expect(rows[0]).toContain('750 ml');
        expect(rows[1]).toContain('1 L');
        expect(rows[1]).toContain('$12.000');
        expect(root().querySelector('.presentations')?.getAttribute('aria-label')).toBe('Presentaciones en oferta de Malbec Reserva');
    });

    it('marks a presentation whose benefit differs from the one on the card', async () => {
        await create(product({ badge: '40% OFF', variants: [view({ badge: '20% OFF' }), view({ variantId: 'v2', attribute: '1 L', badge: '40% OFF' })] }));

        const marks = Array.from(root().querySelectorAll('.mini-badge')).map(mark => mark.textContent?.trim());

        expect(marks).toEqual(['20% OFF']);
    });

    it('names the card and every amount for assistive technology', async () => {
        await create(product());

        expect(root().querySelector(`#${root().querySelector('article')?.getAttribute('aria-labelledby')}`)?.textContent).toContain('Malbec Reserva');
        expect(Array.from(root().querySelectorAll('.sr-only')).map(item => item.textContent?.trim())).toEqual(['Precio anterior:', 'Precio en oferta:']);
    });
});
