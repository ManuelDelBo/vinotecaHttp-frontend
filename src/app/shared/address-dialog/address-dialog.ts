import { AfterViewInit, Component, ElementRef, OnDestroy, output, viewChild } from '@angular/core';

import { Address } from '../../models/address';
import { AddressForm } from '../address-form/address-form';

/**
 * Popup para agregar un domicilio sin salir de la pantalla (por ejemplo, durante el checkout).
 *
 * Usa el `<dialog>` nativo: va en la capa superior del navegador (no lo tapan ni lo recortan las tarjetas de la
 * página), bloquea lo de atrás, devuelve el foco a quien lo abrió y se cierra con Escape. Adentro va el mismo
 * formulario que usa Mi perfil. En celulares sube como un panel inferior.
 *
 *   @if (open) { <app-address-dialog (saved)="onSaved($event)" (closed)="open = false" /> }
 *
 * Emite `saved` con el domicilio creado (y quien lo usa lo cierra) o `closed` si se cancela.
 */
@Component({
  selector: 'app-address-dialog',
  imports: [AddressForm],
  templateUrl: './address-dialog.html',
  styleUrl: './address-dialog.css',
})
export class AddressDialog implements AfterViewInit, OnDestroy {

  readonly saved = output<Address>();
  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly form = viewChild.required(AddressForm);

  /** Quien tenía el foco al abrir: el botón que disparó el popup. */
  private readonly opener = typeof document !== 'undefined' ? document.activeElement as HTMLElement | null : null;
  private previousOverflow = '';

  ngAfterViewInit(): void {
    const dialog = this.dialog().nativeElement;

    this.previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');   // entornos sin <dialog> modal (pruebas)
    }

    dialog.querySelector<HTMLElement>('input')?.focus();
  }

  ngOnDestroy(): void {
    document.documentElement.style.overflow = this.previousOverflow;

    const dialog = this.dialog().nativeElement;
    if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }

    if (this.opener && document.contains(this.opener)) {
      this.opener.focus();
    }
  }

  /** Escape: lo cierra (sin guardar), en lugar de dejar al navegador cerrarlo por su cuenta. */
  onEscape(event: Event): void {
    event.preventDefault();
    this.close();
  }

  /** Clic sobre el fondo: cierra solo si no hay datos escritos (para no perderlos por un clic de más). */
  onBackdropClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement && !this.form().dirty) {
      this.close();
    }
  }

  close(): void {
    this.closed.emit();
  }
}
