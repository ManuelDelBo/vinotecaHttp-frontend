import { Component, input } from '@angular/core';

import { ProductCard } from '../product-card/product-card';
import { OfferPricing } from './offer-pricing';
import { OfferProduct } from './offer-products';

/**
 * Tarjeta de un producto en oferta: la tarjeta común de la tienda (`ProductCard`) con el beneficio en la etiqueta sobre la imagen
 * y los precios de la oferta debajo. Toda la tarjeta lleva al detalle del producto.
 *
 * Si el producto tiene más de una variante en oferta, las muestra todas dentro de la misma tarjeta (presentación y precio de
 * cada una). Los importes son los del backend: el precio anterior solo se tacha si el backend informó un ahorro.
 */
@Component({
    selector: 'app-offer-product-card',
    imports: [ProductCard, OfferPricing],
    templateUrl: './offer-product-card.html',
    styleUrl: './offer-product-card.css'
})
export class OfferProductCard {

    readonly product = input.required<OfferProduct>();
}
