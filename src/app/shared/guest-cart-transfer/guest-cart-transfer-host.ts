import { Component, inject } from '@angular/core';

import { GuestCartTransfer } from '../../services/guest-cart-transfer';
import { GuestCartTransferDialog } from './guest-cart-transfer-dialog';

/** Dibuja el diálogo de la transferencia del carrito de invitado cuando hace falta. Va una vez, en `App`. */
@Component({
  selector: 'app-guest-cart-transfer-host',
  imports: [GuestCartTransferDialog],
  template: `
    @if (transfer.dialog(); as state) {
      <app-guest-cart-transfer-dialog [state]="state" />
    }
  `,
})
export class GuestCartTransferHost {
  readonly transfer = inject(GuestCartTransfer);
}
