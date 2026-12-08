import { CostService } from '../../../services/cost.service';
import { provideRouter } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ProductVariant } from '../../../models/product-variant';
import { AuthService } from '../../../services/auth.service';
import { BrandService } from '../../../services/brand.service';
import { CategoryService } from '../../../services/category.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { StockMovementService } from '../../../services/stock-movement.service';
import { SupplierService } from '../../../services/supplier.service';
import { StockMovementList } from './stock-movement-list';
import { pageOf } from '../../../testing/page-fixtures';
import { paginate } from '../../../shared/pagination/page-utils';

const variant: ProductVariant = {
  id: 'variant-1',
  attribute: '750 ml',
  price: 1500,
  stock: 10,
  active: true,
  wholesalePrice: null,
  wholesaleMinQty: null,
  productId: 'prod-1',
  productName: 'Malbec Reserva'
};

const stockPage = (variants: ProductVariant[], request: any = {}) => ({
  ...pageOf(variants.map(item => ({
    variant: item, productName: item.productName!, categoryId: 'c', categoryName: 'Tintos',
    brandId: 'b', brandName: 'Marca', supplierId: 's', supplierName: 'Bodega'
  })), request, 20),
  totalVariants: variants.length,
  lowStockCount: variants.filter(item => item.stock <= 10).length,
  lowStockThreshold: 10
});

const costService = {
    getVariantCosts: vi.fn(),
    registerReceipt: vi.fn()
};

describe('StockMovementList', () => {
  let fixture: ComponentFixture<StockMovementList>;
  let component: StockMovementList;
  let variantService: {
    getStock: ReturnType<typeof vi.fn>;
    adjustStock: ReturnType<typeof vi.fn>;
    getVariantById: ReturnType<typeof vi.fn>;
    updateStockMinimum: ReturnType<typeof vi.fn>;
  };

  let movementService: { getByVariant: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    costService.getVariantCosts = vi.fn().mockReturnValue(of([]));
    movementService = { getByVariant: vi.fn().mockReturnValue(of(paginate([]))) };
    variantService = {
      getStock: vi.fn().mockImplementation((_query: unknown, request: any) => of(stockPage([{ ...variant }], request))),
      adjustStock: vi.fn().mockReturnValue(of({ ...variant, stock: 7 })),
      getVariantById: vi.fn().mockReturnValue(of({ ...variant, stock: 8 })),
      updateStockMinimum: vi.fn().mockReturnValue(of({ lowStockThreshold: 15 }))
    };

    await TestBed.configureTestingModule({
      imports: [StockMovementList],
      providers: [
        provideRouter([]),
        { provide: ProductVariantService, useValue: variantService },
        { provide: CategoryService, useValue: { getCategories: () => of([]) } },
        { provide: BrandService, useValue: { getBrands: () => of([]) } },
        { provide: SupplierService, useValue: { getSuppliers: () => of([]) } },
        { provide: StockMovementService, useValue: movementService },
        { provide: CostService, useValue: costService },
        { provide: AuthService, useValue: { hasPermission: () => true, hasRole: () => true } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(StockMovementList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('offers the merchandise entry only to the staff', () => {
    const link = () => Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
            .find(button => button.textContent?.trim() === 'Ingreso de mercadería') ?? null;
    expect(link()).not.toBeNull();

    TestBed.inject(AuthService).hasPermission = () => false;
    TestBed.inject(AuthService).hasRole = () => false;
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();

    expect(link()).toBeNull();
  });

  /** Deja el ajuste listo para ejecutarse: de 10 unidades a 7. */
  const prepareAdjustment = () => {
    component.adjustTarget = component.rows[0];
    component.adjustForm = { desiredStock: 7, reason: 'Rotura en depósito' };
  };

  it('sends the stock the user was looking at together with the adjustment (STK-03)', () => {
    prepareAdjustment();

    component.executeAdjustment();

    expect(variantService.adjustStock).toHaveBeenCalledWith({
      quantity: -3,
      reason: 'Rotura en depósito',
      variantId: 'variant-1',
      expectedStock: 10
    });
    expect(component.successMessage).toContain('actualizado a 7');
  });

  it('shows the current stock and asks to confirm again when it changed meanwhile', () => {
    prepareAdjustment();
    variantService.adjustStock.mockReturnValue(throwError(() => ({
      status: 409,
      error: 'El stock cambió mientras preparabas el ajuste: ahora es 8. Revisá el valor y confirmá de nuevo.'
    })));

    component.executeAdjustment();

    expect(component.adjustError).toContain('ahora es 8');
    // El ajuste queda abierto, con el stock actual, y la diferencia se recalcula.
    expect(component.adjustTarget).not.toBeNull();
    expect(variantService.getVariantById).toHaveBeenCalledWith('variant-1');
    expect(component.adjustTarget!.variant.stock).toBe(8);
    expect(component.adjustDelta).toBe(-1);
    expect(component.pendingAdjustment).toBe(false);
  });

  it('uses the effect on the stock reported by the backend for each movement (STK-05)', () => {
    const movement = (type: any, quantity: number, signedQuantity: number) => ({
      id: 'm', type, quantity, signedQuantity, movementDate: '', reason: '',
      variantExternalId: 'variant-1', resultingStock: 5, orderId: null
    });

    expect(component.movementSignedQuantity(movement('SALE', 3, -3))).toBe(-3);
    expect(component.movementSignedQuantity(movement('ADJUSTMENT', -2, -2))).toBe(-2);
    expect(component.movementSignedQuantity(movement('CANCELLATION', 3, 3))).toBe(3);
  });

  const many = Array.from({ length: 45 }, (_, i) => ({ ...variant, id: `v-${i}`, stock: i }));
  const serveMany = () => {
    variantService.getStock.mockImplementation((_query: unknown, request: any) => of(stockPage(many, request)));
    component.loadData();
  };

  it('asks the server for each page and shows its totals', () => {
    serveMany();
    component.goToRowsPage(2);

    expect(variantService.getStock).toHaveBeenLastCalledWith({ sort: 'asc' }, { page: 2, size: 20 });
    expect(component.rows).toHaveLength(5);
    expect(component.rowsTotal).toBe(45);
    expect(component.rowsTotalPages).toBe(3);
    expect(component.lowStockCount).toBe(11);

    component.changeRowsSize(50);

    expect(variantService.getStock).toHaveBeenLastCalledWith({ sort: 'asc' }, { page: 0, size: 50 });
  });

  it('sends every filter, goes back to the first page and keeps them across pages', () => {
    serveMany();
    component.goToRowsPage(2);
    component.searchName = ' malbec ';
    component.searchUuid = 'v-1';
    component.selectedCategory = 'c';
    component.selectedBrand = 'b';
    component.selectedSupplier = 's';
    component.sortOrder = 'desc';

    component.applyFilters();

    const query = { search: 'malbec', id: 'v-1', categoryId: 'c', brandId: 'b', supplierId: 's', sort: 'desc' };
    expect(variantService.getStock).toHaveBeenLastCalledWith(query, { page: 0, size: 20 });

    // Lo escrito sin buscar no cambia la página siguiente.
    component.searchName = 'otro';
    component.goToRowsPage(1);
    expect(variantService.getStock).toHaveBeenLastCalledWith(query, { page: 1, size: 20 });

    component.clearFilters();
    expect(variantService.getStock).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: undefined, categoryId: undefined, sort: 'asc' }), { page: 0, size: 20 });
  });

  it('stays on the same page after an adjustment', () => {
    serveMany();
    component.goToRowsPage(1);
    component.adjustTarget = component.rows[0];
    component.adjustForm = { desiredStock: 3, reason: 'Rotura en depósito' };

    component.executeAdjustment();

    expect(variantService.getStock).toHaveBeenLastCalledWith({ sort: 'asc' }, { page: 1, size: 20 });
  });

  it('moves to the last page when the requested one no longer exists, and shows the empty state', () => {
    serveMany();
    component.goToRowsPage(9);

    expect(component.rowsPage).toBe(2);
    expect(component.rows).toHaveLength(5);

    variantService.getStock.mockImplementation(() => of(stockPage([])));
    component.applyFilters();

    expect(component.rows).toEqual([]);
    expect(component.rowsTotal).toBe(0);
  });

  it('asks for the history one page at a time', () => {
    component.openHistory(component.rows[0]);
    expect(movementService.getByVariant).toHaveBeenLastCalledWith('variant-1', { page: 0, size: 20 });

    component.goToHistoryPage(2);
    expect(movementService.getByVariant).toHaveBeenLastCalledWith('variant-1', { page: 2, size: 20 });

    component.changeHistorySize(10);
    expect(movementService.getByVariant).toHaveBeenLastCalledWith('variant-1', { page: 0, size: 10 });
  });

  it('does not repeat the global permission notice inline on a 403', () => {
    const extractError = (component as any).extractError.bind(component);

    expect(extractError({ status: 403 }, 'No se pudo cargar el stock.')).toBe('');
    expect(extractError({ status: 500 }, 'No se pudo cargar el stock.')).toBe('No se pudo cargar el stock.');
  });

    it('opens the receipt with the variant of the card already chosen', () => {
        const button = Array.from(fixture.nativeElement.querySelectorAll('.stock-actions button') as NodeListOf<HTMLButtonElement>)
            .find(item => item.textContent?.trim() === 'Ingresar mercadería')!;

        button.click();
        fixture.detectChanges();

        expect(component.receiptOpen).toBe(true);
        expect(component.receiptVariantId).toBe(component.rows[0].variant.id);
        expect(fixture.nativeElement.querySelector('app-stock-receipt')).not.toBeNull();
    });

    it('confirms the receipt and refreshes stock and average cost, without using the adjustment', () => {
        const id = component.rows[0].variant.id;
        costService.getVariantCosts.mockReturnValue(of([{ variantId: id, averageCost: 7250 }]));
        component.openReceipt(id);

        component.onReceiptRegistered('Ingreso registrado');
        fixture.changeDetectorRef.markForCheck();
        fixture.detectChanges();

        expect(component.receiptOpen).toBe(false);
        expect(fixture.nativeElement.textContent).toContain('Ingreso registrado');
        expect(fixture.nativeElement.querySelector('[data-testid="row-average-cost"]').textContent).toContain('$7.250');
        expect(variantService.adjustStock).not.toHaveBeenCalled();
    });

  const refresh = () => {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  };
  const minimum = () => fixture.nativeElement.querySelector('[data-testid="stock-minimum"]') as HTMLElement | null;
  const serve = (stocks: number[], lowStockThreshold: number) => {
    const items = stocks.map((stock, i) => ({ ...variant, id: `v-${i}`, stock }));
    variantService.getStock.mockImplementation((_query: unknown, request: any) => of({
      ...stockPage(items, request),
      lowStockCount: stocks.filter(s => s <= lowStockThreshold).length,
      lowStockThreshold
    }));
    component.loadData();
    refresh();
  };
  const lowCards = () => fixture.nativeElement.querySelectorAll('.badge.low').length;
  const okCards = () => fixture.nativeElement.querySelectorAll('.badge.ok').length;

  it.each([[10, 4], [6, 2], [0, 1]])('with minimum %s marks exactly the %s variants counted', (min, low) => {
    serve([0, 6, 9, 10, 11], min);

    expect(minimum()!.textContent).toContain(`Stock mínimo: ${min}`);
    expect(minimum()!.querySelector('button')!.disabled).toBe(false);
    expect(component.lowStockCount).toBe(low);
    expect(lowCards()).toBe(low);
    expect(okCards()).toBe(5 - low);
  });

  it('lets an administrator change the minimum and reloads the alerts', () => {
    component.startMinimumEdit();
    component.minimumDraft = 15;
    const calls = variantService.getStock.mock.calls.length;

    component.saveMinimum();

    expect(variantService.updateStockMinimum).toHaveBeenCalledWith(15);
    expect(variantService.getStock.mock.calls.length).toBe(calls + 1);
    expect(component.successMessage).toContain('15');
    expect(component.editingMinimum).toBe(false);
  });

  it.each([null, -1, 2.5])('rejects the invalid minimum %s without calling the backend', value => {
    component.startMinimumEdit();
    component.minimumDraft = value;

    component.saveMinimum();

    expect(variantService.updateStockMinimum).not.toHaveBeenCalled();
    expect(component.minimumError).not.toBe('');
  });

  it('shows the minimum to an employee without letting them change it', () => {
    TestBed.inject(AuthService).hasRole = () => false;
    refresh();

    expect(minimum()!.textContent).toContain('Stock mínimo: 10');
    expect(minimum()!.querySelector('button')).toBeNull();

    component.minimumDraft = 1;
    component.saveMinimum();

    expect(variantService.updateStockMinimum).not.toHaveBeenCalled();
  });
});
