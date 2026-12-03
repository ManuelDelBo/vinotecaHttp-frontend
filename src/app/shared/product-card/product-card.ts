import { Component, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { OfferBadge } from '../offers/offer-badge';

/**
 * La tarjeta de producto de la tienda, la misma en Productos, Ofertas y el detalle de campaña: imagen (con «Sin imagen» si falta
 * o falla), etiqueta opcional sobre la imagen (el beneficio de una promoción), nombre en serif y, debajo, lo que cada pantalla
 * proyecte (precio habitual, precios de oferta, stock...). Es solo la forma: no calcula ni decide ningún precio.
 *
 * Toda la tarjeta es un único enlace al detalle del producto (el del nombre, estirado sobre la tarjeta): se usa con teclado, tiene
 * el foco visible y lo que se proyecte no debe llevar enlaces ni botones propios (la tarjeta pública no los tiene).
 */
@Component({
    selector: 'app-product-card',
    imports: [RouterLink, OfferBadge],
    templateUrl: './product-card.html',
    styleUrl: './product-card.css'
})
export class ProductCard {

    readonly productId = input.required<string>();
    readonly name = input.required<string>();
    readonly imageUrl = input<string | null>(null);
    /** Etiqueta sobre la imagen («20% OFF», «2x1»...). Sin ella, no hay etiqueta. */
    readonly badge = input<string | null>(null);
    /** Prefijo del identificador que nombra la tarjeta para tecnologías de apoyo. */
    readonly idPrefix = input('product-card-');

    /** La imagen no se pudo cargar: se usa el recuadro «Sin imagen». */
    readonly imageBroken = signal(false);
}
