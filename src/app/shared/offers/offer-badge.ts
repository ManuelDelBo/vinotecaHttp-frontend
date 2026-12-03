import { Component, input } from '@angular/core';

/** Etiqueta pequeña del beneficio («20% OFF», «2x1», «Precio especial»), pensada para ir sobre la imagen del producto. */
@Component({
    selector: 'app-offer-badge',
    template: '<span class="badge" data-testid="badge">{{ text() }}</span>',
    styles: `
        .badge {
            position: absolute;
            top: 12px;
            left: 12px;
            z-index: 1;
            padding: 5px 11px;
            border-radius: 999px;
            background: var(--wine-primary-fill);
            color: #fff;
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.3px;
            line-height: 1.2;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
            pointer-events: none;
        }
    `
})
export class OfferBadge {
    readonly text = input.required<string>();
}
