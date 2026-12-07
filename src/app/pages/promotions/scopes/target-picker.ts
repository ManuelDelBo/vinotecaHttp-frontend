import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';

import { PromotionScopeType } from '../../../models/promotion';
import { BrandService } from '../../../services/brand.service';
import { CategoryService } from '../../../services/category.service';
import { ProductService } from '../../../services/product.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { SCOPE_KIND_LABELS, SEARCH_MIN_LENGTH, SEARCH_RESULT_LIMIT } from './scope-kinds';

/** Un producto, una categoría o una marca que se puede asociar. */
export interface ScopeTarget {
    id: string;
    name: string;
    /** Datos que ayudan a distinguirlo (de un producto: su categoría y su marca). */
    detail: string;
}

/**
 * Selector de productos, categorías o marcas completos (el `type` se fija al crearlo; para cambiar de tipo se usa otra
 * instancia).
 *
 *  - Categorías y marcas: se cargan todas las activas y se filtran escribiendo.
 *  - Productos: se buscan por nombre en el backend (pueden ser muchos).
 *
 * Lo ya asociado aparece como «Ya asociada» y no se puede agregar de nuevo. No guarda nada: avisa con `picked`.
 */
@Component({
    selector: 'app-target-picker',
    imports: [FormsModule],
    templateUrl: './target-picker.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', '../../../shared/promotion/scope-ui.css', './target-picker.css']
})
export class TargetPicker implements OnInit {

    private readonly categories = inject(CategoryService);
    private readonly brands = inject(BrandService);
    private readonly products = inject(ProductService);

    readonly type = input.required<PromotionScopeType>();
    readonly excludedIds = input<readonly string[]>([]);
    readonly disabled = input(false);

    readonly picked = output<ScopeTarget>();

    readonly kindLabels = SCOPE_KIND_LABELS;
    readonly minLength = SEARCH_MIN_LENGTH;

    readonly query = signal('');
    /** Categorías y marcas: todas las activas. Productos: lo que devolvió la última búsqueda. */
    readonly options = signal<ScopeTarget[] | null>(null);
    readonly searched = signal('');
    readonly loading = signal(false);
    readonly error = signal('');
    readonly tooShort = signal(false);
    /** Productos: cuántos coinciden en total (el servidor manda solo los que se muestran). */
    private readonly found = signal(0);

    readonly isProduct = computed(() => this.type() === 'PRODUCT');

    /** Lo que se ve: en productos, el resultado de la búsqueda; en categorías y marcas, la lista filtrada por lo escrito. */
    readonly visible = computed(() => {
        const options = this.options() ?? [];
        const text = normalize(this.query());
        const filtered = this.isProduct() || !text ? options : options.filter(option => normalize(option.name).includes(text));

        return filtered.slice(0, SEARCH_RESULT_LIMIT);
    });

    readonly hidden = computed(() => {
        const options = this.options() ?? [];
        const text = normalize(this.query());
        const total = this.isProduct() ? this.found() : !text ? options.length : options.filter(option => normalize(option.name).includes(text)).length;

        return Math.max(0, total - SEARCH_RESULT_LIMIT);
    });

    private requestId = 0;

    ngOnInit(): void {
        if (!this.isProduct()) {
            this.loadAll();
        }
    }

    /** Productos: busca por nombre en el backend. En categorías y marcas filtra al escribir, así que no hace falta. */
    search(): void {
        if (!this.isProduct()) {
            return;
        }

        const text = this.query().trim();

        this.tooShort.set(text.length < SEARCH_MIN_LENGTH);

        if (this.tooShort()) {
            return;
        }

        const requestId = ++this.requestId;

        this.loading.set(true);
        this.error.set('');

        this.products.getProducts({ name: text }, { page: 0, size: SEARCH_RESULT_LIMIT }).subscribe({
            next: page => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.found.set(page.totalElements);
                this.options.set(page.items.map(product => ({
                    id: product.id,
                    name: product.name,
                    detail: [product.categoryName, product.brandName].filter(Boolean).join(' · ')
                })));
                this.searched.set(text);
                this.loading.set(false);
            },
            error: error => this.fail(requestId, error)
        });
    }

    private loadAll(): void {
        const requestId = ++this.requestId;
        const source: Observable<{ id: string; name: string }[]> = this.type() === 'CATEGORY'
            ? this.categories.getCategories()
            : this.brands.getBrands();

        this.loading.set(true);
        this.error.set('');

        source.subscribe({
            next: found => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.options.set(found.map(item => ({ id: item.id, name: item.name, detail: '' })));
                this.loading.set(false);
            },
            error: error => this.fail(requestId, error)
        });
    }

    reload(): void {
        if (this.isProduct()) {
            this.search();
        } else {
            this.loadAll();
        }
    }

    isAdded(target: ScopeTarget): boolean {
        return this.excludedIds().includes(target.id);
    }

    pick(target: ScopeTarget): void {
        if (this.disabled() || this.isAdded(target)) {
            return;
        }

        this.picked.emit(target);
    }

    private fail(requestId: number, error: unknown): void {
        if (requestId !== this.requestId) {
            return;
        }

        this.loading.set(false);
        this.error.set(apiErrorMessage(error, 'No se pudo cargar la lista.'));
    }
}

/** Sin mayúsculas ni acentos, para filtrar «Merlot» escribiendo «merlót» o «MERLOT». */
function normalize(text: string): string {
    return text.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().trim();
}
