import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { PriceSource } from '../../models/cart';

/**
 * Aviso del descuento de UNA línea (carrito, checkout y detalle del pedido): «Promo "Fin de semana" (2x1) −$ 10.000,00»
 * o «Precio mayorista −$ 7.500,00». Todo lo que muestra viene del backend (nombre, detalle y descuento ya calculado): acá
 * no se calcula nada. Sin descuento (o sin desglose, como en pedidos históricos) no dibuja nada.
 */
@Component({
  selector: 'app-promo-note',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (label(); as text) {
      <span class="promo-note" data-testid="promo-note">
        <span class="promo-label">{{ text }}</span>
        <strong class="promo-discount">−$ {{ discount() | number:'1.2-2' }}</strong>
      </span>
    }
  `,
  styles: [`
    :host { display: block; }
    .promo-note {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px 10px;
      margin-top: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--wine-primary, #6b2d4a) 10%, transparent);
      color: var(--wine-primary, #6b2d4a);
      font-size: 12px;
      line-height: 1.5;
    }
    .promo-discount { font-weight: 700; white-space: nowrap; }
  `],
})
export class PromoNote {

  readonly source = input<PriceSource | null | undefined>(null);
  readonly name = input<string | null | undefined>(null);
  readonly detail = input<string | null | undefined>(null);
  readonly discountAmount = input<number | null | undefined>(null);

  readonly discount = computed(() => this.discountAmount() ?? 0);

  /** Texto del origen del descuento, o null si no hay nada que mostrar. */
  readonly label = computed(() => {
    if (this.discount() <= 0) {
      return null;
    }

    switch (this.source()) {
      case 'PROMOTION': {
        const name = this.name()?.trim();
        const detail = this.detail()?.trim();

        return `Promo${name ? ` «${name}»` : ''}${detail ? ` (${detail})` : ''}`;
      }
      case 'WHOLESALE':
        return 'Precio mayorista';
      default:
        return null;
    }
  });
}
