import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture } from '@angular/core/testing';

/** Ayudas de prueba para los avisos accesibles (regiones «en vivo»). Solo se usa en los tests. */

const LIVE = '[role="alert"], [role="status"], [aria-live]';

/** Todas las regiones que un lector de pantalla anuncia (alert, status o aria-live). */
export function liveRegions(root: Element): Element[] {
    return Array.from(root.querySelectorAll(LIVE));
}

/** Regiones en vivo dentro de otra región en vivo: el lector puede anunciar el mismo mensaje dos veces. */
export function nestedLiveRegions(root: Element): Element[] {
    return liveRegions(root).filter(region => {
        const parent = region.parentElement?.closest(LIVE);

        return !!parent && root.contains(parent);
    });
}

/** El texto de los avisos, para detectar el mismo mensaje anunciado dos veces. */
export function liveTexts(root: Element): string[] {
    return liveRegions(root).map(region => (region.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

export function hasDuplicates(values: string[]): boolean {
    return new Set(values).size !== values.length;
}

/** Repinta un componente OnPush después de cambiar sus propiedades desde la prueba. */
export function refresh(fixture: ComponentFixture<unknown>): void {
    fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
}
