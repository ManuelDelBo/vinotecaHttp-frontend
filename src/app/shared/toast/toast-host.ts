import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ToastService } from './toast.service';

/** Dibuja los avisos de `ToastService`. Va una sola vez, en `app.html`. */
@Component({
  selector: 'app-toast-host',
  imports: [RouterLink],
  templateUrl: './toast-host.html',
  styleUrl: './toast-host.css',
})
export class ToastHost {
  readonly toasts = inject(ToastService);
}
