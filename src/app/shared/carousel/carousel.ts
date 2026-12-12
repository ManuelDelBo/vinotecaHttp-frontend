import { AfterContentChecked, Component, ElementRef, HostListener, input, signal, viewChild } from '@angular/core';

/**
 * Fila de tarjetas con desplazamiento horizontal: con el dedo (nativo, con ajuste a cada tarjeta) o con las flechas. Las
 * tarjetas se proyectan; este componente no sabe nada de productos.
 */
@Component({
    selector: 'app-carousel',
    templateUrl: './carousel.html',
    styleUrl: './carousel.css'
})
export class Carousel implements AfterContentChecked {

    /** Nombre de la lista, para tecnologías de apoyo. */
    readonly label = input.required<string>();

    readonly canPrevious = signal(false);
    readonly canNext = signal(false);

    private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');
    private measured = -1;

    ngAfterContentChecked(): void {
        const count = this.track?.()?.nativeElement.childElementCount ?? 0;

        if (count !== this.measured) {
            this.measured = count;
            queueMicrotask(() => this.update());
        }
    }

    @HostListener('window:resize')
    update(): void {
        const element = this.track().nativeElement;

        this.canPrevious.set(element.scrollLeft > 1);
        this.canNext.set(element.scrollLeft + element.clientWidth < element.scrollWidth - 1);
    }

    /** Avanza o retrocede casi un «pantallazo», respetando a quien pidió menos movimiento. */
    move(direction: -1 | 1): void {
        const element = this.track().nativeElement;
        const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        element.scrollBy?.({ left: direction * element.clientWidth * 0.9, behavior: calm ? 'auto' : 'smooth' });
    }
}
