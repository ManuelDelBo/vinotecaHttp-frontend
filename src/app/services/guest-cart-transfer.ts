import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
    Cart, CartMergeResult, CartMergeStrategy, CartTransferProblem, GuestCartLine, UnavailablePolicy
} from '../models/cart';
import { ToastService } from '../shared/toast/toast.service';
import { CartService } from './cart.service';
import { GuestCartStore } from './guest-cart.store';

export const TRANSFER_STATE_KEY = 'vinoteca.guestCart.transfer.v1';
export const TRANSFER_LOCK_KEY = 'vinoteca.guestCart.transferLock.v1';
/** Un bloqueo de otra pestaña más viejo que esto se considera abandonado. */
export const TRANSFER_LOCK_TTL_MS = 60_000;

export type AccountCartChoice = 'COMBINE' | 'REPLACE' | 'KEEP' | 'LATER';

export type ProblemsDecision =
    | { kind: 'retry'; lines: GuestCartLine[] }
    | { kind: 'skip' }
    | { kind: 'later' };

/** Lo que el diálogo de transferencia tiene que mostrar. `resolve` devuelve la decisión de la persona. */
export type TransferDialogState =
    | {
        kind: 'choice';
        account: Cart;
        guest: Cart | null;
        guestLines: GuestCartLine[];
        resolve: (choice: AccountCartChoice) => void;
    }
    | {
        kind: 'problems';
        strategy: CartMergeStrategy;
        problems: CartTransferProblem[];
        lines: GuestCartLine[];
        resolve: (decision: ProblemsDecision) => void;
    };

const PROBLEMS_CODE = 'CART_TRANSFER_UNAVAILABLE_ITEMS';
/** Reintentos tras ajustar cantidades dentro de una misma sesión de transferencia (evita bucles). */
const MAX_ROUNDS = 6;

/**
 * Pasa el carrito de invitado al carrito de la cuenta cuando una persona inicia sesión como cliente (login,
 * confirmación de correo o restablecimiento de contraseña).
 *
 *  - Cuenta sin productos: se transfiere directo, con un aviso.
 *  - Cuenta con productos: la persona elige Combinar, Reemplazar o Conservar el carrito de su cuenta.
 *  - Si algún producto no se puede pasar (sin stock, deshabilitado, tope), NO se transfiere nada hasta que la
 *    persona ajuste las cantidades o autorice pasar solo los disponibles.
 *
 * El carrito de invitado se borra ÚNICAMENTE después de que el backend confirma la transferencia (o cuando la
 * persona elige conservar el de su cuenta). Reintentos, doble clic y otras pestañas no duplican nada: cada
 * intento lleva un `transferId` que el backend recuerda (idempotencia persistida) y que acá se conserva
 * mientras el contenido no cambie.
 */
@Injectable({ providedIn: 'root' })
export class GuestCartTransfer {

    private readonly store = inject(GuestCartStore);
    private readonly cart = inject(CartService);
    private readonly toast = inject(ToastService);

    readonly running = signal(false);

    /** Diálogo abierto (o null). Lo dibuja `<app-guest-cart-transfer-host>`. */
    readonly dialog = signal<TransferDialogState | null>(null);

    /** Hay productos de invitado esperando pasar a la cuenta (la persona difirió o falló un intento). */
    readonly pending = computed(() =>
        this.cart.mode() === 'account' && this.store.lines().length > 0 && !this.running());

    /** La persona eligió «decidir más tarde» (o falló un intento): no se vuelve a preguntar hasta recargar. */
    private deferred = false;

    /**
     * Llamado al haber sesión de cliente. Si hay carrito de invitado lo transfiere; si no, solo lee el de la
     * cuenta. Nunca lanza.
     */
    async onCustomerSession(): Promise<void> {
        if (this.running()) {
            return;
        }

        if (this.store.lines().length === 0 || this.deferred) {
            this.cart.refresh();
            return;
        }

        await this.track(this.run());
    }

    /** Intento manual (botón de la página del carrito): vuelve a preguntar aunque se haya diferido. */
    async retry(): Promise<void> {
        this.deferred = false;
        await this.track(this.run());
    }

    private inFlight: Promise<void> | null = null;

    private track(work: Promise<void>): Promise<void> {
        const tracked: Promise<void> = work.finally(() => {
            if (this.inFlight === tracked) {
                this.inFlight = null;
            }
        });

        this.inFlight = tracked;

        return tracked;
    }

    /**
     * Se resuelve cuando no hay una transferencia en curso. El checkout la espera antes de leer el carrito, para
     * no mostrar el de la cuenta a medio completar.
     */
    whenIdle(): Promise<void> {
        return this.inFlight ?? Promise.resolve();
    }

    private async run(): Promise<void> {
        if (this.running() || !this.acquireLock()) {
            return;
        }

        this.running.set(true);

        try {
            const lines = this.store.lines();
            let strategy: CartMergeStrategy = 'COMBINE';

            const account = await firstValueFrom(this.cart.fetchAccountCart());

            if (account && account.cartItems.length > 0) {
                const guest = await firstValueFrom(this.cart.previewGuest(lines)).catch(() => null);
                const choice = await this.ask<AccountCartChoice>(resolve =>
                    ({ kind: 'choice', account, guest, guestLines: lines, resolve }));

                if (choice === 'LATER') {
                    this.deferred = true;
                    return;
                }

                if (choice === 'KEEP') {
                    this.store.clear();
                    this.clearPersistedTransfer();
                    this.cart.refresh();
                    this.toast.show({
                        key: 'cart-transfer',
                        message: 'Conservaste el carrito de tu cuenta',
                        detail: 'Los productos que tenías como invitado se descartaron.',
                        variant: 'info'
                    });
                    return;
                }

                strategy = choice;
            }

            await this.transfer(strategy, 'FAIL');
        } catch {
            this.fail();
        } finally {
            this.running.set(false);
            this.releaseLock();
        }
    }

    /** Intenta la transferencia; ante productos no transferibles pregunta qué hacer y repite. */
    private async transfer(strategy: CartMergeStrategy, initialPolicy: UnavailablePolicy): Promise<void> {
        let policy = initialPolicy;

        for (let round = 0; round < MAX_ROUNDS; round++) {
            const lines = this.store.lines();

            if (lines.length === 0) {
                this.cart.refresh();
                return;
            }

            const transferId = this.transferIdFor(strategy, policy, lines);

            let result: CartMergeResult;

            try {
                result = await firstValueFrom(this.cart.mergeGuestCart(transferId, strategy, policy, lines));
            } catch (error: any) {
                if (error?.status === 409 && error?.error?.code === PROBLEMS_CODE) {
                    const decision = await this.ask<ProblemsDecision>(resolve => ({
                        kind: 'problems',
                        strategy,
                        problems: error.error.problems ?? [],
                        lines,
                        resolve
                    }));

                    if (decision.kind === 'later') {
                        this.deferred = true;
                        return;
                    }

                    if (decision.kind === 'skip') {
                        policy = 'SKIP';
                    } else {
                        // Cambió el contenido: el siguiente intento lleva otro transferId (ver transferIdFor).
                        this.store.replaceAll(decision.lines);
                    }

                    continue;
                }

                this.fail();
                return;
            }

            // Confirmado por el backend: recién ahora se borra el carrito de invitado.
            this.store.clear();
            this.clearPersistedTransfer();
            this.announce(result);
            return;
        }

        this.deferred = true;
    }

    private announce(result: CartMergeResult): void {
        const count = result.transferredLines;
        const products = count === 1 ? '1 producto' : `${count} productos`;

        if (result.skippedLines > 0) {
            const left = result.skippedLines === 1 ? '1 no estaba disponible' : `${result.skippedLines} no estaban disponibles`;

            this.toast.show({
                key: 'cart-transfer',
                message: `Pasamos ${products} a tu carrito`,
                detail: `${left} y quedó afuera.`,
                variant: 'info',
                action: { label: 'Ir al carrito', routerLink: '/cart' }
            });
            return;
        }

        this.toast.show({
            key: 'cart-transfer',
            message: result.replayed ? 'Tu carrito ya estaba en tu cuenta' : `Pasamos ${products} a tu carrito`,
            detail: 'Los productos que agregaste como invitado ahora están en tu cuenta.',
            action: { label: 'Ir al carrito', routerLink: '/cart' }
        });
    }

    /** Falla de red o del servidor: el carrito de invitado queda intacto y se puede reintentar desde el carrito. */
    private fail(): void {
        this.deferred = true;
        this.cart.refresh();
        this.toast.show({
            key: 'cart-transfer',
            message: 'No pudimos pasar tu carrito de invitado a tu cuenta',
            detail: 'Sigue guardado. Podés reintentarlo desde el carrito.',
            variant: 'error',
            action: { label: 'Ir al carrito', routerLink: '/cart' }
        });
    }

    private ask<T>(build: (resolve: (value: T) => void) => TransferDialogState): Promise<T> {
        return new Promise<T>(resolve => {
            const state = build(value => {
                this.dialog.set(null);
                resolve(value);
            });

            this.dialog.set(state);
        });
    }

    // ---------------------------------------------------------------------------
    // Idempotencia en el cliente: el mismo contenido reutiliza el mismo transferId
    // ---------------------------------------------------------------------------

    private signature(strategy: CartMergeStrategy, policy: UnavailablePolicy, lines: GuestCartLine[]): string {
        const sorted = [...lines].sort((a, b) => a.productVariantId.localeCompare(b.productVariantId));

        return `${strategy}|${policy}|${sorted.map(line => `${line.productVariantId}:${line.quantity}`).join(',')}`;
    }

    private transferIdFor(strategy: CartMergeStrategy, policy: UnavailablePolicy, lines: GuestCartLine[]): string {
        const signature = this.signature(strategy, policy, lines);

        try {
            const saved = JSON.parse(localStorage.getItem(TRANSFER_STATE_KEY) ?? 'null');

            if (saved?.signature === signature && typeof saved.transferId === 'string') {
                return saved.transferId;
            }
        } catch {
            // Se genera uno nuevo.
        }

        const transferId = newUuid();

        try {
            localStorage.setItem(TRANSFER_STATE_KEY, JSON.stringify({ transferId, signature }));
        } catch {
            // Sin almacenamiento: el id solo vale para este intento.
        }

        return transferId;
    }

    private clearPersistedTransfer(): void {
        try {
            localStorage.removeItem(TRANSFER_STATE_KEY);
        } catch {
            // Nada que limpiar.
        }
    }

    // ---------------------------------------------------------------------------
    // Una sola pestaña a la vez (la garantía real es la idempotencia del backend)
    // ---------------------------------------------------------------------------

    private readonly lockOwner = newUuid();

    constructor() {
        // Al recargar o cerrar la pestaña con la transferencia en curso (por ejemplo, con el diálogo abierto),
        // se libera el bloqueo: si no, la página nueva esperaría a que venza.
        if (typeof window !== 'undefined') {
            window.addEventListener('pagehide', () => this.releaseLock());
        }
    }

    private acquireLock(): boolean {
        try {
            const current = JSON.parse(localStorage.getItem(TRANSFER_LOCK_KEY) ?? 'null');

            if (current && current.owner !== this.lockOwner && Date.now() - current.at < TRANSFER_LOCK_TTL_MS) {
                return false;
            }

            localStorage.setItem(TRANSFER_LOCK_KEY, JSON.stringify({ owner: this.lockOwner, at: Date.now() }));
        } catch {
            // Sin almacenamiento no hay otras pestañas con las que coordinarse.
        }

        return true;
    }

    private releaseLock(): void {
        try {
            const current = JSON.parse(localStorage.getItem(TRANSFER_LOCK_KEY) ?? 'null');

            if (current?.owner === this.lockOwner) {
                localStorage.removeItem(TRANSFER_LOCK_KEY);
            }
        } catch {
            // Nada que liberar.
        }
    }
}

export function newUuid(): string {
    const cryptoApi = typeof crypto !== 'undefined' ? crypto : undefined;

    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
        return cryptoApi.randomUUID();
    }

    // Entornos sin crypto.randomUUID (pruebas antiguas): formato v4 con getRandomValues o Math.random.
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
        const random = (Math.random() * 16) | 0;
        return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16);
    });
}
