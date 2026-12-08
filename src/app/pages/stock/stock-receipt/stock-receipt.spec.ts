import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { VariantCost } from '../../../models/cost';
import { AuthService } from '../../../services/auth.service';
import { CostService } from '../../../services/cost.service';
import { SupplierService } from '../../../services/supplier.service';
import { StockReceipt } from './stock-receipt';

const row = (over: Partial<VariantCost>): VariantCost => ({
    variantId: 'v1', productId: 'p1', productName: 'Malbec', attribute: '750 ml', active: true, stock: 10,
    listPrice: 10000, averageCost: 6500, costSource: 'ESTIMATED_INITIAL_COST', initialCost: 6500, initialCostSource: 'ESTIMATED_INITIAL_COST', initializedAt: null, supplierId: 's1',
    supplierName: 'Bodega', ...over
});

describe('StockReceipt', () => {
    let fixture: ComponentFixture<StockReceipt>;
    let component: StockReceipt;
    let costs: { getVariantCosts: ReturnType<typeof vi.fn>; registerReceipt: ReturnType<typeof vi.fn> };

    const text = () => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    const render = async () => {
        fixture.changeDetectorRef.markForCheck();
        fixture.detectChanges();
        await fixture.whenStable();
    };

    beforeEach(async () => {
        costs = {
            getVariantCosts: vi.fn().mockReturnValue(of([
                row({}),
                row({ variantId: 'v2', productId: 'p2', productName: 'Syrah', averageCost: null, costSource: null })
            ])),
            registerReceipt: vi.fn().mockReturnValue(of({
                variantId: 'v1', stock: 20, quantity: 10, unitCost: 8000, previousAverageCost: 6500, averageCost: 7250,
                costSource: 'MIXED'
            }))
        };

        await TestBed.configureTestingModule({
            imports: [StockReceipt],
            providers: [
                { provide: CostService, useValue: costs },
                { provide: AuthService, useValue: { hasPermission: () => true, hasRole: () => true } },
                {
                    provide: SupplierService,
                    useValue: { getSuppliers: () => of([{ id: 's1', name: 'Bodega', contact: '', active: true }]) }
                }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(StockReceipt);
        component = fixture.componentInstance;
        await render();
    });

    const fill = () => {
        component.selectVariant('v1');
        component.quantity = 10;
        component.unitCost = 8000;
    };

    it('registers the purchase with the product supplier and shows the new average', async () => {
        fill();
        await render();
        expect(text()).toMatch(/quedaría en ?\$7\.250/);

        const confirmations: string[] = [];
        component.registered.subscribe(message => confirmations.push(message));
        component.submit();
        await render();

        expect(costs.registerReceipt).toHaveBeenCalledWith(expect.objectContaining({
            variantId: 'v1', quantity: 10, unitCost: 8000, supplierId: 's1', note: null, receivedOn: component.maxDate
        }));
        expect(confirmations[0]).toContain('stock 20 unidad(es), costo promedio $6.500 → $7.250');
    });

    it('requires a cost greater than zero and a whole quantity', () => {
        fill();
        component.unitCost = null;
        component.submit();
        expect(component.error()).toContain('costo unitario');

        component.unitCost = 5;
        component.quantity = 1.5;
        component.submit();
        expect(component.error()).toContain('entero');

        expect(costs.registerReceipt).not.toHaveBeenCalled();
    });

    it('blocks a purchase over stock of unknown cost', async () => {
        component.selectVariant('v2');
        component.quantity = 1;
        component.unitCost = 10;
        await render();

        expect(text()).toContain('stock sin costo conocido');
        component.submit();
        expect(costs.registerReceipt).not.toHaveBeenCalled();
    });

    it('shows the backend error and lets retry', async () => {
        costs.registerReceipt.mockReturnValue(throwError(() => ({ status: 409, error: 'La fecha no puede ser futura.' })));
        fill();

        component.submit();
        await render();

        expect(text()).toContain('La fecha no puede ser futura.');
        expect(component.saving()).toBe(false);
    });

    it('searches by product name and by presentation, with or without spaces', async () => {
        for (const term of ['malb', '750ml', 'MALBEC 750 ml']) {
            component.onSearch(term);
            expect(component.results().map(item => item.variantId)).toContain('v1');
        }
        component.onSearch('syrah');
        expect(component.results().map(item => item.variantId)).toEqual(['v2']);

        component.onSearch('no existe');
        await render();
        expect(text()).toContain('No encontramos variantes activas');
    });

    it('selects with the keyboard and shows product and presentation', async () => {
        component.onSearch('malbec');
        component.onSearchKey(new KeyboardEvent('keydown', { key: 'Enter' }));
        await render();

        expect(component.variantId).toBe('v1');
        const chosen = fixture.nativeElement.querySelector('[data-testid="selected-variant"]').textContent;
        expect(chosen).toContain('Malbec');
        expect(chosen).toContain('750 ml');
    });

    it('never selects an unknown or inactive variant', () => {
        component.variants.set([]);
        component.selectVariant('v1');
        component.submit();

        expect(component.variantId).toBe('');
        expect(costs.registerReceipt).not.toHaveBeenCalled();
    });

    it('starts with the preselected variant', async () => {
        const other = TestBed.createComponent(StockReceipt);
        other.componentRef.setInput('preselectedVariantId', 'v2');
        other.detectChanges();
        await other.whenStable();

        expect(other.componentInstance.variantId).toBe('v2');
    });
});
