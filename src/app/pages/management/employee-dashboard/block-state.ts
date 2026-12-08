import { Component, input, output } from '@angular/core';

/** Carga y error de un bloque del panel. Con datos no muestra nada. */
@Component({
  selector: 'app-block-state',
  styleUrl: './dashboard.css',
  template: `
    @if (loading()) {
      <p class="state" role="status">Cargando…</p>
    } @else if (failed()) {
      <div class="state state-error" role="alert">
        <p>No se pudieron cargar estos datos.</p>
        <button type="button" class="dash-btn" (click)="retry.emit()">Reintentar</button>
      </div>
    }
  `
})
export class BlockState {
  readonly loading = input(false);
  readonly failed = input(false);
  readonly retry = output<void>();
}
