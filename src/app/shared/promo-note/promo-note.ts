import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { PriceSource } from '../../models/cart';
import { discountLabel } from '../offers/discount-label';
import { MoneyPipe } from '../money/money';

/**
 * Aviso del descuento de UNA línea (checkout y detalle del pedido). Todo lo que muestra viene del backend (detalle y descuento ya
 * calculado): acá no se calcula nada. Sin descuento (o sin desglose, como en pedidos históricos) no dibuja nada.
 *
 * - Para el cliente (por omisión): la etiqueta comercial de `discountLabel`, la misma del carrito: «Promoción 2x1», «Descuento
 *   aplicado» o «Precio mayorista». Nunca el nombre interno de la promoción.
 * - Para el personal de gestión (`showInternalName`): «Promo «Fin de semana» (2x1)», con el nombre interno, útil para administrar
 *   los pedidos.
 */
@Component({
  selector: 'app-promo-note',
  imports: [MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (label(); as text) {
      <span class="promo-note" data-testid="promo-note">
        <span class="promo-label">{{ text }}</span>
        <strong class="promo-discount">−{{ discount() | money }}</strong>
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
  /** Solo en la interfaz de gestión: muestra el nombre interno de la promoción. El cliente nunca lo ve. */
  readonly showInternalName = input(false);

  readonly discount = computed(() => this.discountAmount() ?? 0);

  /** Texto del origen del descuento, o null si no hay nada que mostrar. */
  readonly label = computed(() => {
    if (this.showInternalName() && this.source() === 'PROMOTION' && this.discount() > 0) {
      const name = this.name()?.trim();
      const detail = this.detail()?.trim();

      return `Promo${name ? ` «${name}»` : ''}${detail ? ` (${detail})` : ''}`;
    }

    // Solo una promoción o el precio mayorista explican un descuento de la línea; cualquier otro origen no dibuja nada.
    if (this.source() !== 'PROMOTION' && this.source() !== 'WHOLESALE') {
      return null;
    }

    return discountLabel({ priceSource: this.source(), promotionDetail: this.detail(), discountAmount: this.discount() });
  });
}
