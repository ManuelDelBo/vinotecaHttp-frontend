import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { PaymentManagementService } from '../../../services/payment-management.service';
import { refresh } from '../../../testing/live-regions';
import { PaymentManagementPage } from './payment-management';

describe('PaymentManagementPage', () => {
  it('shows an earlier rejection with who, why and the state the payment has today', () => {
    const empty = { content: [], page: 0, totalPages: 0, totalElements: 0 };
    const events = vi.fn(() => of({
      ...empty,
      content: [{
        id: 1, orderId: 'o1', orderNumber: '#O1', customer: 'Cliente', amount: 100, decision: 'REJECTED',
        reason: 'Importe incorrecto', reviewer: 'Revisora Prueba', reviewedAt: '2026-01-10T11:00:00', declaredAt: null,
        currentState: 'APPROVED'
      }]
    }));
    TestBed.configureTestingModule({
      imports: [PaymentManagementPage],
      providers: [provideRouter([]), { provide: PaymentManagementService, useValue: { pending: () => of(empty), events } }]
    });
    const fixture = TestBed.createComponent(PaymentManagementPage);
    refresh(fixture);

    fixture.componentInstance.showTab('events');
    fixture.componentInstance.showDecision('REJECTED');
    refresh(fixture);

    expect(events).toHaveBeenLastCalledWith('REJECTED', 0);
    const text = (fixture.nativeElement as HTMLElement).querySelector('ul')!.textContent;
    for (const expected of ['Transferencia rechazada', 'Revisora Prueba', 'Importe incorrecto', 'Hoy: Aprobado']) {
      expect(text).toContain(expected);
    }
  });
});
