import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';

import { AuthService } from '../../services/auth.service';
import { OrderService } from '../../services/order.service';

const FALLBACK = 'No se pudo descargar el comprobante. Probá de nuevo.';

/** `comprobante-compra-A1B2C3D4.pdf`: el mismo número corto que muestran las pantallas. */
export function receiptFileName(orderId: string): string {
  return `comprobante-compra-${orderId.slice(0, 8).toUpperCase()}.pdf`;
}

/**
 * Botón «Descargar comprobante» de una compra confirmada. Quién lo muestra decide el estado (PAID y, si lo conoce, pago
 * APPROVED); acá se mira solo el permiso. El backend vuelve a validar todo. Descargar no modifica el pedido.
 */
@Component({
  selector: 'app-receipt-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (allowed) {
      <button type="button" data-testid="receipt-button" [class.compact]="compact()" [disabled]="downloading()"
        [attr.aria-label]="'Descargar comprobante del pedido #' + number()" (click)="download()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
          stroke-linejoin="round" aria-hidden="true" focusable="false">
          <path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" />
        </svg>
        {{ downloading() ? 'Descargando...' : 'Descargar comprobante' }}
      </button>
      @if (error(); as message) {
        <p class="receipt-error" role="alert">{{ message }}</p>
      }
    }
  `,
  styles: [`
    :host { display: block; }
    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 10px 16px;
      border: 1px solid var(--wine-border);
      border-radius: 8px;
      background: var(--wine-surface);
      color: var(--wine-primary);
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color .2s ease, color .2s ease, border-color .2s ease;
    }
    svg { width: 16px; height: 16px; flex-shrink: 0; }
    button.compact { padding: 8px 12px; border-radius: 6px; font-size: 12px; white-space: nowrap; }
    button:hover:not(:disabled) { background: var(--wine-primary-fill); border-color: var(--wine-primary); color: #ffffff; }
    button:disabled { cursor: progress; opacity: .7; }
    .receipt-error { margin: 6px 0 0; color: var(--wine-danger, #a23f3f); font-size: 12px; line-height: 1.4; }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
  `],
})
export class ReceiptButton {

  private orders = inject(OrderService);
  private auth = inject(AuthService);

  readonly orderId = input.required<string>();
  /** Tamaño chico, para las filas de los listados. */
  readonly compact = input(false);

  readonly number = computed(() => this.orderId().slice(0, 8).toUpperCase());
  // Si la pantalla cambia de pedido, no arrastra el estado del anterior.
  readonly downloading = linkedSignal({ source: this.orderId, computation: () => false });
  readonly error = linkedSignal({ source: this.orderId, computation: () => '' });

  get allowed(): boolean {
    return this.auth.hasAnyPermission(['ORDER_READ', 'ORDER_READ_ALL']);
  }

  download(): void {
    if (this.downloading()) {
      return;
    }

    const orderId = this.orderId();
    this.downloading.set(true);
    this.error.set('');

    this.orders.downloadReceipt(orderId).subscribe({
      next: file => {
        this.save(file, receiptFileName(orderId));
        this.downloading.set(false);
      },
      error: async (error: HttpErrorResponse) => {
        const message = await this.describe(error);

        if (this.orderId() === orderId) {
          this.error.set(message);
          this.downloading.set(false);
        }
      }
    });
  }

  private save(file: Blob, name: string): void {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // En el turno siguiente: algunos navegadores todavía están leyendo la dirección al volver del clic.
    setTimeout(() => URL.revokeObjectURL(url));
  }

  /** Con `responseType: 'blob'` el cuerpo del error también llega como Blob: hay que leerlo. */
  private async describe(error: HttpErrorResponse): Promise<string> {
    if (error.status === 0) {
      return 'No hay conexión con el servidor. Revisá tu red y probá de nuevo.';
    }

    if (error.status === 403) {
      return 'No tenés permisos para descargar este comprobante.';
    }

    if (error.status === 404) {
      return 'No encontramos ese pedido.';
    }

    // Solo el 409 trae un mensaje pensado para el usuario; de un error del servidor no se muestra su texto.
    if (error.status !== 409 || !(error.error instanceof Blob)) {
      return FALLBACK;
    }

    try {
      const body = (await error.error.text()).trim();

      if (!body.startsWith('{')) {
        return body || FALLBACK;
      }

      return JSON.parse(body).message || FALLBACK;
    } catch {
      return FALLBACK;
    }
  }
}
