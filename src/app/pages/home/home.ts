import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Product } from '../../models/product';
import { OffersService } from '../../services/offers.service';
import { ProductService } from '../../services/product.service';
import { FeaturedCampaign } from '../../shared/offers/featured-campaign';
import { MoneyPipe } from '../../shared/money/money';

interface FeaturedProduct {
    product: Product;
    minPrice: number | null;
}

@Component({
    selector: 'app-home',
    imports: [MoneyPipe, RouterLink, FeaturedCampaign],
    templateUrl: './home.html',
    styleUrl: './home.css',
})
export class Home implements OnInit {
    private productService = inject(ProductService);
    private cdr = inject(ChangeDetectorRef);
    private offers = inject(OffersService);

    featuredProducts: FeaturedProduct[] = [];
    loadingProducts = true;
    productsError = false;

    ngOnInit(): void {
        // Carga compartida de ofertas: no bloquea el Home y, si falla, el banner simplemente no aparece.
        this.offers.load().subscribe({ error: () => undefined });
        this.loadFeaturedProducts();
    }

    private loadFeaturedProducts(): void {
        this.loadingProducts = true;
        this.productsError = false;
        this.cdr.markForCheck();

        // Catalogo publico: sin productos sin variantes activas y con los
        // que tienen stock primero.
        this.productService.getCatalogProducts({}, { page: 0, size: 4 }).subscribe({
            next: page => {
                this.featuredProducts = page.items
                    .filter(product => product.active)
                    .slice(0, 4)
                    .map(product => ({
                        product,
                        minPrice: product.minPrice
                    }));

                this.loadingProducts = false;
                this.cdr.markForCheck();
            },
            error: error => {
                console.error('Error cargando productos destacados:', error);
                this.featuredProducts = [];
                this.productsError = true;
                this.loadingProducts = false;
                this.cdr.markForCheck();
            }
        });
    }
}
