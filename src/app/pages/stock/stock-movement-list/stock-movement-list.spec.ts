import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ProductVariant } from '../../../models/product-variant';
import { AuthService } from '../../../services/auth.service';
import { BrandService } from '../../../services/brand.service';
import { CategoryService } from '../../../services/category.service';
import { ProductService } from '../../../services/product.service';
import { ProductVariantService } from '../../../services/product-variant.service';
import { StockMovementService } from '../../../services/stock-movement.service';
import { SupplierService } from '../../../services/supplier.service';
import { StockMovementList } from './stock-movement-list';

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

describe('StockMovementList', () => {
  let fixture: ComponentFixture<StockMovementList>;
  let component: StockMovementList;
  let variantService: {
    searchVariants: ReturnType<typeof vi.fn>;
    adjustStock: ReturnType<typeof vi.fn>;
    getVariantById: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    variantService = {
      searchVariants: vi.fn().mockReturnValue(of([{ ...variant }])),
      adjustStock: vi.fn().mockReturnValue(of({ ...variant, stock: 7 })),
      getVariantById: vi.fn().mockReturnValue(of({ ...variant, stock: 8 }))
    };

    await TestBed.configureTestingModule({
      imports: [StockMovementList],
      providers: [
        { provide: ProductVariantService, useValue: variantService },
        { provide: ProductService, useValue: { getProducts: () => of([]) } },
        { provide: CategoryService, useValue: { getCategories: () => of([]) } },
        { provide: BrandService, useValue: { getBrands: () => of([]) } },
        { provide: SupplierService, useValue: { getSuppliers: () => of([]) } },
        { provide: StockMovementService, useValue: { getByVariant: () => of([]) } },
        { provide: AuthService, useValue: { hasPermission: () => true } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(StockMovementList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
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

  it('does not repeat the global permission notice inline on a 403', () => {
    const extractError = (component as any).extractError.bind(component);

    expect(extractError({ status: 403 }, 'No se pudo cargar el stock.')).toBe('');
    expect(extractError({ status: 500 }, 'No se pudo cargar el stock.')).toBe('No se pudo cargar el stock.');
  });
});
