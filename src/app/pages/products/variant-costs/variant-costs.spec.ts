import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { CostService } from '../../../services/cost.service';
import { VariantCosts } from './variant-costs';

describe('VariantCosts history', () => {
    const cost = {
        variantId: 'v1', averageCost: 150, initialCost: 100, initialCostSource: 'ESTIMATED_INITIAL_COST', initializedAt: '2026-12-01T10:00:00'
    };
    const entry = (over: object) => ({
        kind: 'PURCHASE', date: '2026-12-02T10:00:00', receivedOn: '2026-12-02', quantity: 10, unitCost: 200,
        averageCostAfter: 150, supplierName: 'Bodega', userName: 'Ana Perez', note: null, ...over
    });

    it('tells purchases, adjustments and the initial cost apart, and loads only when asked', async () => {
        const costs = {
            getVariantCost: vi.fn().mockReturnValue(of(cost)),
            getHistory: vi.fn().mockReturnValue(of({
                cost, initialCostUserName: 'Luis Gomez',
                entries: [entry({ kind: 'ADJUSTMENT', quantity: -2, unitCost: null, supplierName: null }), entry({})]
            }))
        };
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                { provide: CostService, useValue: costs },
                { provide: AuthService, useValue: { hasPermission: () => true, hasRole: () => true } }
            ]
        });
        const fixture = TestBed.createComponent(VariantCosts);
        fixture.componentRef.setInput('variantId', 'v1');
        fixture.detectChanges();
        expect(costs.getHistory).not.toHaveBeenCalled();

        fixture.componentInstance.toggle();
        fixture.detectChanges();
        await fixture.whenStable();

        const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')]
            .map((row: Element) => row.textContent!.replace(/\s+/g, ' '));
        expect(rows).toHaveLength(3);
        expect(rows[0]).toContain('no es compra');
        expect(rows[1]).toContain('Compra');
        expect(rows[1]).toContain('$200');
        expect(rows[1]).toContain('Ana Perez');
        expect(rows[2]).toContain('Costo inicial estimado');
    });
});
