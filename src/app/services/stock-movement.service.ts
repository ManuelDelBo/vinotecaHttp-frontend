import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { map } from 'rxjs';

import { StockMovement } from '../models/stock-movement';
import { API_URL } from '../config/api';
import { PageRequest } from '../models/page';
import { BackendPage, fromBackendPage, pageParams } from '../shared/pagination/page-utils';

@Service()
export class StockMovementService {

    private http: HttpClient = inject(HttpClient);
    private url = `${API_URL}/api/stock-movements`;

    private mapMovement(movement: any): StockMovement {
        return {
            id: movement.externalId,
            type: movement.type,
            quantity: movement.quantity,
            movementDate: movement.movementDate,
            reason: movement.reason ?? '',
            variantExternalId: movement.variantExternalId,
            signedQuantity: movement.signedQuantity ?? movement.quantity,
            resultingStock: movement.resultingStock ?? null,
            orderId: movement.orderExternalId ?? null
        };
    }

    /** Una página del historial; el backend la ordena del movimiento más reciente al más antiguo. */
    getByVariant(variantId: string, request: Partial<PageRequest> = {}) {
        return this.http.get<BackendPage<any>>(`${this.url}/variant/${variantId}`, { params: pageParams(request) }).pipe(
            map(body => fromBackendPage(body, movement => this.mapMovement(movement)))
        );
    }
}
