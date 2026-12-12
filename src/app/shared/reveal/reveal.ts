import { AfterViewInit, Directive, ElementRef, OnDestroy, inject } from '@angular/core';

/**
 * Aparición suave de una sección cuando entra en pantalla. Si no se puede observar (o se pidió menos movimiento), el
 * contenido queda visible desde el principio: nunca depende de la animación para verse.
 */
@Directive({ selector: '[appReveal]' })
export class Reveal implements AfterViewInit, OnDestroy {

    private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private observer?: IntersectionObserver;

    ngAfterViewInit(): void {
        if (typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            return;
        }

        this.element.classList.add('reveal');
        this.observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                this.element.classList.add('reveal-visible');
                this.observer?.disconnect();
            }
        }, { threshold: 0.08 });
        this.observer.observe(this.element);
    }

    ngOnDestroy(): void {
        this.observer?.disconnect();
    }
}
