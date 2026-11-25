import {
  AfterContentInit,
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  input,
  signal
} from '@angular/core';

/**
 * Agrega el ícono del ojo (mostrar / ocultar) a un campo de contraseña.
 *
 *   <app-password-toggle label="contraseña nueva">
 *     <input id="newPassword" type="password" formControlName="newPassword" />
 *   </app-password-toggle>
 *
 * Envuelve el `<input>` que ya existe en lugar de reemplazarlo: solo cambia su atributo `type` entre
 * `password` y `text`. Por eso el valor escrito, las validaciones, los formularios reactivos y los de
 * plantilla (`ngModel`) siguen funcionando igual. Cada instancia es independiente de las demás: si un
 * formulario tiene dos campos de contraseña, cada uno se muestra u oculta por separado.
 */
@Component({
  selector: 'app-password-toggle',
  templateUrl: './password-toggle.html',
  styleUrl: './password-toggle.css',
})
export class PasswordToggle implements AfterContentInit, AfterViewInit, OnDestroy {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Nombre del campo para el lector de pantalla: «Mostrar contraseña nueva». */
  readonly label = input('contraseña');

  readonly visible = signal(false);

  readonly accessibleLabel = computed(() => `${this.visible() ? 'Ocultar' : 'Mostrar'} ${this.label()}`);

  private field: HTMLInputElement | null = null;
  private observer: ResizeObserver | null = null;

  ngAfterContentInit(): void {
    this.field = this.host.nativeElement.querySelector('input');

    if (this.field) {
      // Lugar para el ícono dentro del campo, sin tocar el resto de su estilo.
      this.field.style.paddingRight = '48px';
      this.apply();
    }
  }

  ngAfterViewInit(): void {
    this.layout();

    if (this.field && typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.layout());
      this.observer.observe(this.field);
    }
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  toggle(): void {
    this.visible.update(value => !value);
    this.apply();
  }

  /** Cambia el tipo del campo. El valor escrito no se toca. */
  private apply(): void {
    if (this.field) {
      this.field.type = this.visible() ? 'text' : 'password';
    }
  }

  /** Alinea el botón con el campo (cada formulario le da su propia altura y márgenes). */
  private layout(): void {
    const element = this.host.nativeElement;

    if (this.field && this.field.offsetHeight > 0) {
      element.style.setProperty('--password-toggle-top', `${this.field.offsetTop}px`);
      element.style.setProperty('--password-toggle-height', `${this.field.offsetHeight}px`);
    }
  }
}
