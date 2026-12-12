import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AuthService } from '../../services/auth.service';
import { OrderService } from '../../services/order.service';
import { PaymentManagementService } from '../../services/payment-management.service';
import { refresh } from '../../testing/live-regions';
import { ModalService } from '../modal/modal.service';
import { PaymentReviewPanel } from './payment-review';

const operation = {
  orderId: 'o1', orderNumber: '#O1', customer: 'Cliente Prueba', customerEmail: 'c@test.local', paymentMethod: 'TRANSFER',
  amount: 100, state: 'PENDING', createdAt: '2026-01-10T10:00:00', declaredAt: '2026-01-10T11:00:00',
  expiresAt: '2026-01-11T10:00:00', approvedAt: null, resolvable: true, reviews: []
};

describe('PaymentReviewPanel', () => {
  let fixture: ComponentFixture<PaymentReviewPanel>;
  let confirm: ReturnType<typeof vi.fn>;
  let reject: ReturnType<typeof vi.fn>;
  let modal: ReturnType<typeof vi.fn>;
  let cancel: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    confirm = vi.fn(() => of({ ...operation, state: 'APPROVED', resolvable: false }));
    reject = vi.fn(() => of({ ...operation, state: 'REJECTED', resolvable: false }));
    modal = vi.fn().mockResolvedValue(true);
    cancel = vi.fn(() => of(undefined));
    TestBed.configureTestingModule({
      imports: [PaymentReviewPanel],
      providers: [
        { provide: PaymentManagementService, useValue: { detail: () => of(operation), confirm, reject, changed: { next: () => undefined } } },
        { provide: ModalService, useValue: { confirm: modal } },
        { provide: OrderService, useValue: { cancelOrder: cancel } },
        { provide: AuthService, useValue: { hasPermission: () => true } }
      ]
    });
    fixture = TestBed.createComponent(PaymentReviewPanel);
    fixture.componentInstance.orderId = 'o1';
    refresh(fixture);
  });

  it('asks before confirming and confirms only once', async () => {
    await Promise.all([fixture.componentInstance.confirm(), fixture.componentInstance.confirm()]);
    expect(modal).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('does not confirm if the person goes back', async () => {
    modal.mockResolvedValue(false);
    await fixture.componentInstance.confirm();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('requires a reason to cancel a declared transfer and sends it once', () => {
    fixture.componentInstance.cancelOrder();
    expect(cancel).not.toHaveBeenCalled();

    fixture.componentInstance.reason = ' Sin fondos ';
    fixture.componentInstance.cancelOrder();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith('o1', 'Sin fondos');
  });

  it('requires a reason to reject', () => {
    fixture.componentInstance.reason = '   ';
    fixture.componentInstance.reject();
    expect(reject).not.toHaveBeenCalled();

    fixture.componentInstance.reason = ' No llegó ';
    fixture.componentInstance.reject();
    expect(reject).toHaveBeenCalledWith('o1', 'No llegó');
  });
});
