import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';

import { API_URL } from '../config/api';
import { CostHistory, StockReceiptRequest, StockReceiptResult, VariantCost } from '../models/cost';

/** Costos de compra: endpoints del personal interno (COST_READ; el ingreso, STOCK_ENTRY). */
@Service()
export class CostService {

    private http = inject(HttpClient);

    getVariantCosts() {
        return this.http.get<VariantCost[]>(`${API_URL}/api/costs/variants`);
    }

    getVariantCost(variantId: string) {
        return this.http.get<VariantCost>(`${API_URL}/api/costs/variants/${variantId}`);
    }

    getHistory(variantId: string) {
        return this.http.get<CostHistory>(`${API_URL}/api/costs/variants/${variantId}/history`);
    }

    registerReceipt(request: StockReceiptRequest) {
        return this.http.post<StockReceiptResult>(`${API_URL}/api/product-variants/stock/entry`, request);
    }
}
