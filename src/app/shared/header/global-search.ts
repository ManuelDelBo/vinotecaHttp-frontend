import { afterNextRender, Component, DestroyRef, ElementRef, HostListener, Injector, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, map, of, Subject, switchMap } from 'rxjs';

import { CatalogOption } from '../../models/catalog';
import {
    CatalogSearchResults, CatalogSearchService, buildCatalogQueryParams, normalizeSearchText
} from '../../services/catalog-search.service';

export type SearchState = 'idle' | 'loading' | 'ready';

/**
 * Lupa del header y su panel de búsqueda global (invitados, clientes y personal). Busca categorías, productos y marcas con la
 * MISMA implementación que usa la página Productos (`CatalogSearchService`) y los muestra agrupados y diferenciados:
 * categorías primero, productos después y marcas al final. Cada resultado navega a Productos con el filtro correspondiente
 * (mismos parámetros que la propia página) o al detalle del producto.
 *
 * Una consulta por pausa al escribir (debounce) y la respuesta de una consulta vieja se descarta al llegar una nueva.
 * Se cierra con Escape, con un clic afuera, con el botón de cierre y al elegir un resultado.
 */
@Component({
    selector: 'app-global-search',
    imports: [RouterLink],
    templateUrl: './global-search.html',
    styleUrl: './global-search.css'
})
export class GlobalSearch {

    /** Espera tras la última tecla antes de consultar (ms). */
    static readonly DEBOUNCE_MS = 250;

    private readonly search = inject(CatalogSearchService);
    private readonly router = inject(Router);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly injector = inject(Injector);

    readonly minChars = CatalogSearchService.MIN_CHARS;

    readonly open = signal(false);
    readonly term = signal('');
    readonly state = signal<SearchState>('idle');
    readonly results = signal<CatalogSearchResults | null>(null);

    private readonly input = viewChild<ElementRef<HTMLInputElement>>('searchInput');
    private readonly toggle = viewChild<ElementRef<HTMLButtonElement>>('searchToggle');
    private readonly typed = new Subject<string>();

    constructor() {
        this.typed.pipe(
            debounceTime(GlobalSearch.DEBOUNCE_MS),
            map(value => value.trim()),
            distinctUntilChanged((a, b) => normalizeSearchText(a) === normalizeSearchText(b)),
            // switchMap: al llegar una consulta nueva la anterior se cancela y su respuesta nunca se muestra.
            switchMap(value => {
                if (normalizeSearchText(value).length < this.minChars) {
                    return of(null);
                }

                this.state.set('loading');

                return this.search.searchAll(value);
            }),
            takeUntilDestroyed(inject(DestroyRef))
        ).subscribe(results => {
            this.results.set(results);
            this.state.set(results ? 'ready' : 'idle');
        });
    }

    get hasMinChars(): boolean {
        return normalizeSearchText(this.term()).length >= this.minChars;
    }

    get isEmpty(): boolean {
        const results = this.results();

        return !!results && !results.failed
            && results.categories.length + results.products.length + results.brands.length === 0;
    }

    toggleSearch(): void {
        this.open() ? this.close(true) : this.openSearch();
    }

    openSearch(): void {
        this.open.set(true);
        afterNextRender(() => this.input()?.nativeElement.focus(), { injector: this.injector });
    }

    close(restoreFocus = false): void {
        if (!this.open()) {
            return;
        }

        this.open.set(false);
        this.term.set('');
        this.results.set(null);
        this.state.set('idle');
        this.typed.next('');

        if (restoreFocus) {
            this.toggle()?.nativeElement.focus();
        }
    }

    onInput(value: string): void {
        this.term.set(value);

        if (normalizeSearchText(value).length < this.minChars) {
            // Sin letras suficientes se limpia enseguida, sin esperar al debounce.
            this.results.set(null);
            this.state.set('idle');
        } else {
            this.state.set('loading');
        }

        this.typed.next(value);
    }

    /** Enter: lleva al listado de Productos filtrado por lo escrito (la «vista más completa»). */
    submit(event: Event): void {
        event.preventDefault();

        if (!this.hasMinChars) {
            return;
        }

        void this.router.navigate(['/products'], { queryParams: buildCatalogQueryParams({ name: this.term() }) });
        this.close();
    }

    categoryParams(category: CatalogOption): Record<string, string> {
        return buildCatalogQueryParams({ category: { id: category.id, name: category.name } });
    }

    brandParams(brand: CatalogOption): Record<string, string> {
        return buildCatalogQueryParams({ brand: { id: brand.id, name: brand.name } });
    }

    allProductsParams(): Record<string, string> {
        return buildCatalogQueryParams({ name: this.results()?.term ?? this.term() });
    }

    @HostListener('keydown.escape')
    onEscape(): void {
        this.close(true);
    }

    @HostListener('document:click', ['$event'])
    onDocumentClick(event: MouseEvent): void {
        if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
            this.close();
        }
    }
}
