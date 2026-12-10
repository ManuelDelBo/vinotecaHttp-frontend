import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Page } from '../../../models/page';
import { normalizeSearchText } from '../../../services/catalog-search.service';
import { Paginator } from '../../paginator/paginator';

export interface NameListItem {
    id: string;
    name: string;
    /** Solo proveedores. */
    contact?: string | null;
}

/** Los que tienen en el nombre lo buscado: coincidencia parcial, sin distinguir mayúsculas ni acentos. */
export function filterByName<T extends { name: string }>(items: T[], term: string): T[] {
    const wanted = normalizeSearchText(term);

    return wanted ? items.filter(item => normalizeSearchText(item.name).includes(wanted)) : items;
}

/**
 * Listado de gestión de marcas, proveedores y categorías: encabezado, buscador por nombre, alternancia entre activos e
 * inactivos, una fila por elemento y paginación. Solo presenta: las consultas y acciones son de cada pantalla.
 */
@Component({
    selector: 'app-name-list',
    imports: [RouterLink, Paginator],
    styleUrls: ['../admin-ui.css', './name-list.css'],
    templateUrl: './name-list.html'
})
export class NameList<T extends NameListItem> {
    readonly heading = input.required<string>();
    readonly description = input.required<string>();
    readonly addLabel = input.required<string>();
    /** «marcas», «proveedores», «categorías». */
    readonly plural = input.required<string>();
    readonly feminine = input(false);
    /** Ruta de gestión de la sección, para agregar y editar. */
    readonly basePath = input.required<string>();
    /** Prefijo de los filtros del listado de productos: `brand` → `brandId` y `brandName`. */
    readonly filterKey = input.required<'brand' | 'supplier' | 'category'>();

    readonly page = input.required<Page<T>>();
    readonly pageSize = input.required<number>();
    readonly search = input('');
    readonly inactive = input(false);
    readonly loading = input(false);
    readonly message = input('');
    readonly checking = input(false);

    readonly searchChange = output<string>();
    readonly toggleInactive = output<void>();
    readonly remove = output<T>();
    readonly activate = output<string>();
    readonly pageChange = output<number>();
    readonly sizeChange = output<number>();

    private readonly ending = computed(() => (this.feminine() ? 'as' : 'os'));
    readonly currentState = computed(() => (this.inactive() ? 'inactiv' : 'activ') + this.ending());
    readonly toggleLabel = computed(() => `Ver ${this.inactive() ? 'activ' : 'inactiv'}${this.ending()}`);
    readonly stateBadge = computed(() => (this.inactive() ? 'Inactiv' : 'Activ') + (this.feminine() ? 'a' : 'o'));

    productParams(item: T): Record<string, string> {
        return { [`${this.filterKey()}Id`]: item.id, [`${this.filterKey()}Name`]: item.name };
    }
}
