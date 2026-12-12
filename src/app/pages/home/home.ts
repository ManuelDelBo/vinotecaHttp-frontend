import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CatalogOption } from '../../models/catalog';
import { Product } from '../../models/product';
import { normalizeSearchText } from '../../services/catalog-search.service';
import { CatalogService } from '../../services/catalog.service';
import { OffersService } from '../../services/offers.service';
import { ProductService } from '../../services/product.service';
import { Carousel } from '../../shared/carousel/carousel';
import { MoneyPipe } from '../../shared/money/money';
import { FeaturedCampaign } from '../../shared/offers/featured-campaign';
import { OfferPricing } from '../../shared/offers/offer-pricing';
import { OfferProduct, buildOfferProducts, withCatalogData } from '../../shared/offers/offer-products';
import { ProductCard } from '../../shared/product-card/product-card';
import { Reveal } from '../../shared/reveal/reveal';

type LoadState = 'loading' | 'ready' | 'failed';

/** Los dos accesos destacados al catálogo. El identificador de la categoría lo da el backend. */
const HIGHLIGHTED = [
    { name: 'Malbec', image: 'images/home/malbec-cava.jpg', tagline: 'El tinto que nos representa' },
    { name: 'Cabernet Sauvignon', image: 'images/home/corchos.avif', tagline: 'Estructura y carácter' }
] as const;

@Component({
    selector: 'app-home',
    imports: [MoneyPipe, RouterLink, FeaturedCampaign, Carousel, ProductCard, OfferPricing, Reveal],
    templateUrl: './home.html',
    styleUrl: './home.css',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class Home implements OnInit {
    /** Cuántas tarjetas entran como máximo en cada carrusel. */
    static readonly CAROUSEL_LIMIT = 16;

    private readonly productService = inject(ProductService);
    private readonly catalog = inject(CatalogService);
    private readonly offers = inject(OffersService);

    readonly bestSellers = signal<Product[]>([]);
    readonly bestSellersState = signal<LoadState>('loading');

    private readonly categories = signal<CatalogOption[] | null>(null);
    private readonly catalogProducts = signal<ReadonlyMap<string, Product>>(new Map());

    private readonly offerByProduct = computed(() =>
        new Map(buildOfferProducts(this.offers.catalogPromotions()).map(offer => [offer.productId, {
            ...offer,
            // Primero la presentación del beneficio de la etiqueta: en celular es la única que se muestra.
            variants: [...offer.variants].sort((x, y) => Number(y.badge === offer.badge) - Number(x.badge === offer.badge))
        }])));

    /** Solo productos que el backend informa en promoción y que además están a la venta en el catálogo. */
    readonly offerProducts = computed(() => {
        const catalog = this.catalogProducts();
        const listed = Array.from(this.offerByProduct().values())
            .filter(offer => catalog.has(offer.productId))
            .slice(0, Home.CAROUSEL_LIMIT);

        return withCatalogData(listed, catalog);
    });

    readonly categoryTiles = computed(() => {
        const categories = this.categories();

        return HIGHLIGHTED.map(tile => {
            const found = categories?.find(item => normalizeSearchText(item.name) === normalizeSearchText(tile.name));

            return {
                ...tile,
                // Mientras no se conoce la categoría, el acceso lleva al catálogo completo.
                queryParams: found ? { categoryId: found.id, categoryName: found.name } : {},
                missing: categories !== null && !found
            };
        }).filter(tile => !tile.missing);
    });

    ngOnInit(): void {
        // Carga compartida de ofertas: no bloquea el Home y, si falla, esa parte simplemente no aparece.
        this.offers.load().subscribe({ error: () => undefined });
        this.offers.loadCatalogPromotions().subscribe({ next: () => this.loadOfferData(), error: () => undefined });
        this.loadBestSellers();
        this.catalog.getCategories().subscribe({
            next: categories => this.categories.set(categories),
            error: () => undefined
        });
    }

    offerOf(product: Product): OfferProduct | null {
        return this.offerByProduct().get(product.id) ?? null;
    }

    private loadBestSellers(): void {
        this.productService.getBestSellers(Home.CAROUSEL_LIMIT).subscribe({
            next: products => {
                this.bestSellers.set(products);
                this.bestSellersState.set('ready');
            },
            error: () => this.bestSellersState.set('failed')
        });
    }

    private loadOfferData(): void {
        const ids = Array.from(this.offerByProduct().keys());

        if (ids.length === 0) {
            return;
        }

        this.productService.getCatalogProductsByIds(ids).subscribe({
            next: products => this.catalogProducts.set(new Map(products.map(product => [product.id, product]))),
            error: () => undefined
        });
    }
}
