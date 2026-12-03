import { Component, input } from '@angular/core';

import { formatOfferPrice, OfferProduct } from './offer-products';

/**
 * Presentaciones en oferta de un producto con sus precios: una sola (presentación + precio) o una lista cuando hay varias, cada
 * una con su beneficio si difiere del principal. Los importes son los del backend: el precio anterior solo se tacha si el
 * backend informó un ahorro. No dice nada de las presentaciones sin oferta.
 */
@Component({
    selector: 'app-offer-pricing',
    templateUrl: './offer-pricing.html',
    styleUrl: './offer-pricing.css'
})
export class OfferPricing {

    readonly product = input.required<OfferProduct>();

    readonly price = formatOfferPrice;
}
