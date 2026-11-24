import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  Output,
  ViewChild
} from '@angular/core';

export type DialogVariant =
  | 'confirm'
  | 'danger'
  | 'success'
  | 'error'
  | 'warning'
  | 'info';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [],
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.css',
})
export class ConfirmDialog implements AfterViewInit, OnDestroy {

  private static nextId = 0;
  private readonly instanceId = ConfirmDialog.nextId++;

  readonly dialogTitleId = `wine-dialog-title-${this.instanceId}`;
  readonly dialogMessageId = `wine-dialog-message-${this.instanceId}`;

  @Input({ required: true }) title = '';
  @Input() message = '';
  @Input() detail = '';
  @Input() warning = '';
  @Input() confirmLabel = 'Confirmar';
  @Input() cancelLabel = 'Cancelar';
  @Input() busy = false;
  @Input() showCancel = true;
  @Input() variant: DialogVariant = 'confirm';

  /**
   * Si se define, el botón de confirmar queda deshabilitado hasta que se escriba ese texto
   * (sin distinguir mayúsculas ni espacios alrededor). Evita confirmar sobre el elemento equivocado.
   */
  @Input() requiredText = '';
  @Input() requiredTextLabel = '';

  typedText = '';

  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  @ViewChild('dialogCard') private dialogCard?: ElementRef<HTMLElement>;
  @ViewChild('confirmButton') private confirmButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('cancelButton') private cancelButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('requiredInput') private requiredInput?: ElementRef<HTMLInputElement>;

  private previousOverflow = '';

  readonly inputId = `wine-dialog-input-${this.instanceId}`;

  /** true cuando no se exige texto o el escrito coincide. */
  get textMatches(): boolean {
    return !this.requiredText
      || this.typedText.trim().toLowerCase() === this.requiredText.trim().toLowerCase();
  }

  onTyped(event: Event): void {
    this.typedText = (event.target as HTMLInputElement).value;
  }

  get icon(): string {
    switch (this.variant) {
      case 'success': return '✓';
      case 'error': return '✕';
      case 'danger':
      case 'warning': return '!';
      case 'info': return 'i';
      default: return '?';
    }
  }

  ngAfterViewInit(): void {
    this.previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const target = this.requiredText
      ? this.requiredInput?.nativeElement
      : this.variant === 'danger'
        ? this.cancelButton?.nativeElement
        : this.confirmButton?.nativeElement;

    target?.focus();
  }

  ngOnDestroy(): void {
    document.body.style.overflow = this.previousOverflow;
  }

  onCancel(): void {
    if (this.busy) return;
    this.cancelled.emit();
  }

  onConfirm(): void {
    if (this.busy || !this.textMatches) return;
    this.confirmed.emit();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.onCancel();
  }

  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;

    const card = this.dialogCard?.nativeElement;
    if (!card) return;

    const focusable = Array.from(
      card.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(element => element.offsetParent !== null);

    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey && (active === first || !card.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !card.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }
}