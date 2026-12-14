import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { OrderService } from '../../../services/order.service';
import { PaymentService } from '../../../services/payment.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { refresh } from '../../../testing/live-regions';
import { TransferPayment } from './transfer-payment';

const order = {
  id: 'abcdef12-0000-0000-0000-000000000000', total: 3000.5, status: 'PENDING_PAYMENT', deliveryType: 'DELIVERY',
  itemsOriginalTotal: 4000.5, promotionsDiscountTotal: 1000,
  delivery: { street: 'Calle de Prueba', streetNumber: '1', floor: null, apartmentNumber: null, city: 'Ciudad', zipCode: '1000' },
  items: [{ id: 'i-1', productName: 'Malbec', variantAttribute: '750 ml', quantity: 2, unitPrice: 1500.25, subtotal: 3000.5 }]
};
const transfer = {
  orderNumber: '#ABCDEF12', amount: 3000.5, holder: 'Titular de Prueba', bank: 'Banco de Prueba',
  cbu: '0000000000000000000000', alias: 'prueba.alias', expiresAt: '2026-01-11T12:00:00',
  whatsappUrl: 'https://wa.me/5492235580912?text=prueba'
};

describe('TransferPayment', () => {
  let fixture: ComponentFixture<TransferPayment>;
  let confirm: ReturnType<typeof vi.fn>;
  let declareTransfer: ReturnType<typeof vi.fn>;
  let cancelTransfer: ReturnType<typeof vi.fn>;

  const configure = async (instructions = of(transfer)) => {
    confirm = vi.fn().mockResolvedValue(true);
    declareTransfer = vi.fn(() => of({ transferDeclaredAt: '2026-01-10T12:30:00' }));
    cancelTransfer = vi.fn(() => of({}));

    await TestBed.configureTestingModule({
      imports: [TransferPayment],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: order.id }) } } },
        { provide: OrderService, useValue: { getOrderById: () => of(order) } },
        { provide: PaymentService, useValue: { getTransferInstructions: () => instructions, declareTransfer, cancelTransfer } },
        { provide: ModalService, useValue: { confirm } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(TransferPayment);
    refresh(fixture);
  };

  const root = () => fixture.nativeElement as HTMLElement;

  it('shows the order, the account, the exact amount, the deadline and the summary', async () => {
    await configure();

    for (const expected of ['#ABCDEF12', 'Pendiente de pago', 'En espera de pago', '$3.000,50', 'Banco de Prueba',
      'Titular de Prueba', '0000000000000000000000', 'prueba.alias', '11/01/2026 12:00', 'Malbec', '−$1.000',
      'Entrega a domicilio', 'Calle de Prueba 1, Ciudad · CP 1000']) {
      expect(root().textContent).toContain(expected);
    }
  });

  it('keeps the WhatsApp link exactly as the backend sends it', async () => {
    await configure();
    const link = root().querySelector('a.whatsapp')!;

    expect(link.getAttribute('href')).toBe(transfer.whatsappUrl);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.querySelector('svg')).not.toBeNull();
  });

  it('asks before recording the declaration, reminds about the receipt and records it once', async () => {
    await configure();

    const first = fixture.componentInstance.declare();
    const second = fixture.componentInstance.declare();
    await Promise.all([first, second]);
    refresh(fixture);

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toMatchObject({
      title: '¿Confirmás que realizaste la transferencia?', confirmLabel: 'Confirmar', cancelLabel: 'Cancelar'
    });
    expect(confirm.mock.calls[0][0].warning).toContain('Si todavía no enviaste el comprobante');
    expect(declareTransfer).toHaveBeenCalledTimes(1);
    expect(root().textContent).toContain('¡Perfecto! Tu pago quedó a la espera de aprobación.');
    expect(root().querySelector('.declare')).toBeNull();
    expect(root().querySelector('.change-method')).toBeNull();
    expect(root().querySelector('a.whatsapp')!.getAttribute('href')).toBe(transfer.whatsappUrl);
  });

  it('records nothing if the customer cancels either question', async () => {
    await configure();
    confirm.mockResolvedValue(false);

    await fixture.componentInstance.declare();
    await fixture.componentInstance.changeMethod();

    expect(declareTransfer).not.toHaveBeenCalled();
    expect(cancelTransfer).not.toHaveBeenCalled();
    expect(confirm.mock.calls[1][0]).toMatchObject({
      confirmLabel: 'Cambiar medio de pago', cancelLabel: 'Seguir transfiriendo'
    });
  });

  it('cancels the transfer and returns to the method selection', async () => {
    await configure();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await fixture.componentInstance.changeMethod();

    expect(cancelTransfer).toHaveBeenCalledWith(order.id);
    expect(navigate).toHaveBeenCalledWith(['/orders', order.id]);
  });

  it('replaces the instructions with the confirmation when the order is already paid', async () => {
    const paidOrder = { ...order, status: 'PAID' };
    await TestBed.configureTestingModule({
      imports: [TransferPayment],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: order.id }) } } },
        { provide: OrderService, useValue: { getOrderById: () => of(paidOrder) } },
        {
          provide: PaymentService, useValue: {
            getTransferInstructions: () => throwError(() => ({ status: 409 })),
            getByOrder: () => of({ paymentMethod: 'TRANSFER', status: 'APPROVED', amount: 3000.5 })
          }
        },
        { provide: ModalService, useValue: { confirm: vi.fn() } },
        { provide: AuthService, useValue: { hasAnyPermission: () => true } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TransferPayment);
    refresh(fixture);

    for (const expected of ['¡Tu pago fue confirmado!', 'Transferencia', '$3.000,50', 'Malbec', 'Volver a la tienda']) {
      expect(root().textContent).toContain(expected);
    }
    expect(root().querySelector('a.whatsapp')).toBeNull();
  });

  it('shows no account data when there is no pending transfer', async () => {
    await configure(throwError(() => ({ status: 409 })));

    expect(root().querySelector('[role="alert"]')?.textContent).toContain('no tiene una transferencia pendiente');
    expect(root().querySelector('a.whatsapp')).toBeNull();
  });
});
