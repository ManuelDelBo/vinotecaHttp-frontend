import { Service } from '@angular/core';

export type Leaflet = typeof import('leaflet');

/** Leaflet se descarga recién cuando aparece un mapa: no engorda la carga inicial de la tienda. */
@Service()
export class LeafletLoader {

    load(): Promise<Leaflet> {
        return import('leaflet').then(module => (module as unknown as { default?: Leaflet }).default ?? module);
    }
}
