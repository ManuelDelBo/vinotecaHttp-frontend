import { Component, input, output } from '@angular/core';

import { SORT_OPTIONS, SortKey, parseSort } from './sort';

/** Selector «Ordenar por» de un listado público (Productos y Ofertas): mismo aspecto y mismas opciones en los dos. */
@Component({
    selector: 'app-listing-sort',
    template: `
        <label class="sort-field">
            <span>Ordenar por:</span>
            <select [value]="value()" (change)="sortChange.emit(parse($any($event.target).value))" data-testid="sort-select">
                @for (option of options; track option.value) {
                <option [value]="option.value" [selected]="option.value === value()">{{ option.label }}</option>
                }
            </select>
        </label>
    `,
    styles: `
        :host { display: inline-block; }
        .sort-field { display: flex; align-items: center; gap: 10px; }
        span { color: var(--wine-muted); font-size: 13px; font-weight: 500; white-space: nowrap; }
        select {
            min-width: 190px; height: 42px; padding: 0 12px; background: var(--wine-surface); color: var(--wine-text);
            border: 1px solid var(--wine-border); border-radius: 9px; font-family: inherit; font-size: 13px; cursor: pointer;
        }
        select:focus-visible { outline: 3px solid var(--wine-focus); outline-offset: 2px; }
        @media (max-width: 650px) { select { min-width: 160px; } }
    `
})
export class ListingSort {
    readonly value = input.required<SortKey>();
    readonly sortChange = output<SortKey>();

    readonly options = SORT_OPTIONS;

    parse(value: string): SortKey {
        return parseSort(value);
    }
}
