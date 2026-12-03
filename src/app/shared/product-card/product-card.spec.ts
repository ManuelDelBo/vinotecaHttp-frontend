import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ProductCard } from './product-card';

@Component({
    imports: [ProductCard],
    template: `
        <app-product-card [productId]="id" [name]="name" [imageUrl]="image()" [badge]="badge()">
            <p class="projected">Desde $1.000</p>
        </app-product-card>`
})
class Host {
    id = 'p1';
    name = 'Malbec Reserva';
    image = signal<string | null>('http://localhost:8080/uploads/products/m.jpg');
    badge = signal<string | null>(null);
}

describe('ProductCard', () => {
    let fixture: ComponentFixture<Host>;
    let host: Host;

    const root = (): HTMLElement => fixture.nativeElement;
    const refresh = () => fixture.detectChanges();

    beforeEach(async () => {
        await TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([])] }).compileComponents();
        fixture = TestBed.createComponent(Host);
        host = fixture.componentInstance;
        refresh();
    });

    it('shows the image, the name and whatever the page projects below', () => {
        expect(root().querySelector('img')?.getAttribute('src')).toBe('http://localhost:8080/uploads/products/m.jpg');
        expect(root().querySelector('img')?.getAttribute('alt')).toBe('Malbec Reserva');
        expect(root().querySelector('h3')?.textContent).toContain('Malbec Reserva');
        expect(root().querySelector('.info .projected')?.textContent).toBe('Desde $1.000');
    });

    it('has no badge unless one is given, and shows it over the image when it is', () => {
        expect(root().querySelector('[data-testid="badge"]')).toBeNull();

        host.badge.set('2x1');
        refresh();

        expect(root().querySelector('.image [data-testid="badge"]')?.textContent).toBe('2x1');
    });

    it('uses «Sin imagen» when there is no image or it fails to load', () => {
        root().querySelector('img')!.dispatchEvent(new Event('error'));
        refresh();
        expect(root().querySelector('[data-testid="image-placeholder"]')).not.toBeNull();
    });

    it('uses «Sin imagen» when the product has none', () => {
        host.image.set(null);
        refresh();

        expect(root().querySelector('img')).toBeNull();
        expect(root().querySelector('[data-testid="image-placeholder"]')?.textContent).toContain('Sin imagen');
    });

    it('is one single link to the detail of the product, usable with the keyboard (a real link, in the tab order)', () => {
        const links = root().querySelectorAll('a');

        expect(links).toHaveLength(1);
        expect(links[0].getAttribute('href')).toBe('/products/p1');
        expect(links[0].getAttribute('tabindex')).toBeNull();
        expect(root().querySelector('button')).toBeNull();
    });

    it('names the card with its title for assistive technology', () => {
        const article = root().querySelector('article')!;

        expect(root().querySelector(`#${article.getAttribute('aria-labelledby')}`)?.textContent).toContain('Malbec Reserva');
    });
});
