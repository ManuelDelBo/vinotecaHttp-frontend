import { AfterViewInit, Component, ElementRef, OnDestroy, computed, input, signal, viewChild } from '@angular/core';

import { CartItem, CartTransferProblem, GuestCartLine } from '../../models/cart';
import { GUEST_CART_MAX_QUANTITY } from '../../services/guest-cart.store';
import { TransferDialogState } from '../../services/guest-cart-transfer';

/**
 * Diálogo de la transferencia del carrito de invitado (`<dialog>` nativo: capa superior, foco atrapado, Escape).
 *
 *  - `choice`: la cuenta ya tenía productos → Combinar, Reemplazar o Conservar el carrito de la cuenta.
 *  - `problems`: algún producto no se puede pasar → no se transfirió nada; la persona ajusta o quita, o autoriza
 *    pasar solo los disponibles.
 *
 * Escape o «Decidir más tarde» no cambian nada: el carrito de invitado queda guardado.
 */
@Component({
  selector: 'app-guest-cart-transfer-dialog',
  templateUrl: './guest-cart-transfer-dialog.html',
  styleUrl: './guest-cart-transfer-dialog.css',
})
export class GuestCartTransferDialog implements AfterViewInit, OnDestroy {

  readonly state = input.required<TransferDialogState>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly opener = typeof document !== 'undefined' ? document.activeElement as HTMLElement | null : null;
  private previousOverflow = '';

  readonly choice = computed(() => {
    const state = this.state();
    return state.kind === 'choice' ? state : null;
  });

  readonly problemsState = computed(() => {
    const state = this.state();
    return state.kind === 'problems' ? state : null;
  });

  /** Líneas de trabajo del diálogo de problemas (la persona las va ajustando). */
  private readonly working = signal<GuestCartLine[] | null>(null);

  readonly lines = computed(() => this.working() ?? this.problemsState()?.lines ?? []);

  readonly problems = computed(() => this.problemsState()?.problems ?? []);

  /** Problemas todavía sin resolver: la línea sigue igual que cuando falló. */
  readonly unresolved = computed(() => this.problems().filter(problem => !this.isResolved(problem)));

  readonly canSkip = computed(() => this.lines().length > this.problems().length);

  readonly canRetry = computed(() => this.unresolved().length === 0 && this.lines().length > 0);

  ngAfterViewInit(): void {
    const dialog = this.dialog().nativeElement;

    this.previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');   // entornos sin <dialog> modal (pruebas)
    }

    dialog.querySelector<HTMLElement>('button')?.focus();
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

  /** Escape: «decidir más tarde», en lugar de dejar al navegador cerrarlo por su cuenta. */
  onEscape(event: Event): void {
    event.preventDefault();
    this.later();
  }

  // ---------------------------------------------------------------------------
  // Elección entre dos carritos
  // ---------------------------------------------------------------------------

  guestItems(): { label: string; quantity: number }[] {
    const choice = this.choice();

    if (!choice) {
      return [];
    }

    const known = new Map((choice.guest?.cartItems ?? []).map(item => [item.productVariantId, item]));

    return choice.guestLines.map(line => ({
      label: known.has(line.productVariantId) ? this.label(known.get(line.productVariantId)!) : 'Producto',
      quantity: line.quantity
    }));
  }

  accountItems(): { label: string; quantity: number }[] {
    return (this.choice()?.account.cartItems ?? []).map(item => ({ label: this.label(item), quantity: item.quantity }));
  }

  private label(item: CartItem): string {
    return item.variantAttribute ? `${item.productName} · ${item.variantAttribute}` : item.productName;
  }

  choose(option: 'COMBINE' | 'REPLACE' | 'KEEP'): void {
    this.choice()?.resolve(option);
  }

  later(): void {
    const state = this.state();

    if (state.kind === 'choice') {
      state.resolve('LATER');
    } else {
      state.resolve({ kind: 'later' });
    }
  }

  // ---------------------------------------------------------------------------
  // Productos que no se pueden pasar
  // ---------------------------------------------------------------------------

  private originalQuantity(problem: CartTransferProblem): number {
    return this.problemsState()?.lines.find(line => line.productVariantId === problem.productVariantId)?.quantity ?? 0;
  }

  private currentQuantity(problem: CartTransferProblem): number | null {
    return this.lines().find(line => line.productVariantId === problem.productVariantId)?.quantity ?? null;
  }

  isResolved(problem: CartTransferProblem): boolean {
    const current = this.currentQuantity(problem);

    return current === null || current !== this.originalQuantity(problem);
  }

  isRemoved(problem: CartTransferProblem): boolean {
    return this.currentQuantity(problem) === null;
  }

  /** Cuántas unidades del invitado entran: lo que tiene la cuenta ya ocupa parte del stock. */
  allowedQuantity(problem: CartTransferProblem): number {
    const alreadyInAccount = this.problemsState()?.strategy === 'COMBINE'
      ? Math.max(0, problem.requestedQuantity - this.originalQuantity(problem))
      : 0;

    const limit = problem.reason === 'QUANTITY_LIMIT' ? GUEST_CART_MAX_QUANTITY : problem.availableStock;

    return Math.max(0, limit - alreadyInAccount);
  }

  canAdjust(problem: CartTransferProblem): boolean {
    return (problem.reason === 'INSUFFICIENT_STOCK' || problem.reason === 'QUANTITY_LIMIT')
      && this.allowedQuantity(problem) >= 1
      && this.allowedQuantity(problem) < this.originalQuantity(problem);
  }

  adjust(problem: CartTransferProblem): void {
    const quantity = this.allowedQuantity(problem);

    this.working.set(this.lines().map(line =>
      line.productVariantId === problem.productVariantId ? { ...line, quantity } : line));
  }

  remove(problem: CartTransferProblem): void {
    this.working.set(this.lines().filter(line => line.productVariantId !== problem.productVariantId));
  }

  retry(): void {
    if (this.canRetry()) {
      this.problemsState()?.resolve({ kind: 'retry', lines: this.lines() });
    }
  }

  skip(): void {
    if (this.canSkip()) {
      this.problemsState()?.resolve({ kind: 'skip' });
    }
  }

  trackProblem(_index: number, problem: CartTransferProblem): string {
    return problem.productVariantId;
  }
}
