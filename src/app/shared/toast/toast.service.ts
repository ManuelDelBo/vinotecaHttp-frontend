import { Injectable, signal } from '@angular/core';

export type ToastVariant = 'success' | 'info' | 'error';

export interface ToastAction {
  label: string;
  /** Ruta a la que lleva el botón (no redirige sola: solo al presionarlo). */
  routerLink: string;
}

export interface ToastOptions {
  message: string;
  /** Segunda línea, más discreta. */
  detail?: string;
  variant?: ToastVariant;
  action?: ToastAction;
  /** Milisegundos hasta que se cierra sola. 0 = no se cierra sola. */
  duration?: number;
  /** Un aviso con la misma clave reemplaza al anterior en lugar de apilarse (por ejemplo, agregar varias veces). */
  key?: string;
}

export interface Toast extends Required<Pick<ToastOptions, 'message' | 'variant' | 'duration'>> {
  id: number;
  detail: string;
  action: ToastAction | null;
  key: string | null;
}

/** Cuántos avisos se muestran a la vez; al pasarse, se descarta el más antiguo. */
export const MAX_TOASTS = 3;
export const DEFAULT_TOAST_DURATION = 6000;

interface Timer {
  handle: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
}

/**
 * Avisos breves y no bloqueantes (toasts). No interrumpen ni redirigen: la persona sigue navegando y el
 * aviso se cierra solo. Se dibujan con `<app-toast-host>`. Mientras el puntero o el foco están sobre un
 * aviso, su cuenta regresiva se pausa.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {

  private nextId = 1;
  private readonly list = signal<Toast[]>([]);
  private readonly timers = new Map<number, Timer>();

  readonly toasts = this.list.asReadonly();

  show(options: ToastOptions): number {
    const key = options.key ?? null;

    if (key) {
      // Reemplaza al aviso anterior con la misma clave.
      this.list().filter(toast => toast.key === key).forEach(toast => this.dismiss(toast.id));
    }

    const toast: Toast = {
      id: this.nextId++,
      message: options.message,
      detail: options.detail ?? '',
      variant: options.variant ?? 'success',
      action: options.action ?? null,
      duration: options.duration ?? DEFAULT_TOAST_DURATION,
      key
    };

    const next = [...this.list(), toast];

    while (next.length > MAX_TOASTS) {
      const dropped = next.shift()!;
      this.clearTimer(dropped.id);
    }

    this.list.set(next);
    this.startTimer(toast.id, toast.duration);

    return toast.id;
  }

  dismiss(id: number): void {
    this.clearTimer(id);
    this.timers.delete(id);
    this.list.update(toasts => toasts.filter(toast => toast.id !== id));
  }

  /** Detiene la cuenta regresiva (puntero o foco sobre el aviso). */
  pause(id: number): void {
    const timer = this.timers.get(id);

    if (!timer || timer.handle === null) {
      return;
    }

    clearTimeout(timer.handle);
    timer.handle = null;
    timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt));
  }

  /** Retoma la cuenta regresiva con el tiempo que quedaba. */
  resume(id: number): void {
    const timer = this.timers.get(id);

    if (timer && timer.handle === null && timer.remaining > 0) {
      this.startTimer(id, timer.remaining);
    }
  }

  private startTimer(id: number, duration: number): void {
    if (duration <= 0) {
      return;
    }

    const handle = setTimeout(() => this.dismiss(id), duration);
    this.timers.set(id, { handle, remaining: duration, startedAt: Date.now() });
  }

  private clearTimer(id: number): void {
    const timer = this.timers.get(id);

    if (timer?.handle) {
      clearTimeout(timer.handle);
    }

    this.timers.delete(id);
  }
}
