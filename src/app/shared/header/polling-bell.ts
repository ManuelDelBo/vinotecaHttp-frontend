import { Directive, ElementRef, HostListener, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

export const BELL_POLL_MS = 30_000;

/**
 * Lo común de las campanitas del header. El header solo las crea con sesión: al cerrar sesión se destruyen y dejan de
 * consultar. Consultan cada 30 segundos, solo con la pestaña visible, y nunca dos veces a la vez.
 */
@Directive()
export abstract class PollingBell<T> implements OnInit, OnDestroy {

    private host = inject<ElementRef<HTMLElement>>(ElementRef);

    readonly data = signal<T | null>(null);
    readonly failed = signal(false);
    readonly open = signal(false);

    private timer: ReturnType<typeof setInterval> | null = null;
    private request: Subscription | null = null;
    private changes: Subscription | null = null;

    protected abstract fetch(): Observable<T>;

    /** Avisa que algo cambió desde esta pestaña: se actualiza sin esperar al próximo turno. */
    protected abstract changed(): Observable<void>;

    ngOnInit(): void {
        this.refresh();
        this.timer = setInterval(() => this.refresh(), BELL_POLL_MS);
        this.changes = this.changed().subscribe(() => this.refresh(true));
    }

    ngOnDestroy(): void {
        if (this.timer !== null) clearInterval(this.timer);
        this.request?.unsubscribe();
        this.changes?.unsubscribe();
    }

    @HostListener('document:visibilitychange')
    onVisibilityChange(): void {
        this.refresh();
    }

    /** {@code force}: descarta la consulta en curso, que puede traer datos anteriores al cambio. */
    refresh(force = false): void {
        if (document.visibilityState === 'hidden') return;
        if (this.request && !this.request.closed) {
            if (!force) return;
            this.request.unsubscribe();
        }

        this.request = this.fetch().subscribe({
            next: data => {
                this.data.set(data);
                this.failed.set(false);
            },
            error: () => this.failed.set(true)
        });
    }

    toggle(): void {
        this.open.update(open => !open);
        if (this.open()) this.refresh();
    }

    close(): void {
        this.open.set(false);
    }

    @HostListener('document:click', ['$event'])
    onDocumentClick(event: Event): void {
        if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
    }

    @HostListener('document:keydown.escape')
    onEscape(): void {
        this.close();
    }
}
