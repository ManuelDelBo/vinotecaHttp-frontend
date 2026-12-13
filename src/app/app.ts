import { Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Header } from './shared/header/header';
import { Footer } from './shared/footer/footer';
import { ModalHost } from './shared/modal/modal-host';
import { ToastHost } from './shared/toast/toast-host';
import { GuestCartTransferHost } from './shared/guest-cart-transfer/guest-cart-transfer-host';
import { CartSessionSync } from './services/cart-session-sync';
import { CatalogOriginService } from './shared/navigation/catalog-origin';

@Component({
  imports: [RouterOutlet, Header, Footer, ModalHost, ToastHost, GuestCartTransferHost],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('vinoteca-frontend');

  // Mantiene el carrito (y el contador del header) alineado con la sesión: se crea una sola vez.
  private readonly cartSessionSync = inject(CartSessionSync);

  // Recuerda desde qué listado (Productos, Ofertas o una campaña) se entra al detalle de un producto, para poder volver a él.
  private readonly catalogOrigin = inject(CatalogOriginService);
}
